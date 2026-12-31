create or replace function public.ligfood_master_salvar_area_entrega(
  p_taxa_id bigint,
  p_nome_area text,
  p_geojson jsonb,
  p_id bigint default null,
  p_ativo boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_geom extensions.geometry;
  v_id bigint;
  v_taxa_antiga_id bigint;
  v_restaurante_id bigint;
  v_taxa_ativa boolean;
  v_restaurante_ativo boolean;
  v_area_restaurante_id bigint;
begin
  if p_geojson is null then
    raise exception 'Informe o desenho da área.';
  end if;

  if not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Acesso restrito ao Master.';
  end if;

  if p_nome_area is null or length(btrim(p_nome_area)) not between 2 and 120 then
    raise exception 'Informe o nome da área.';
  end if;

  -- UPDATE: área primeiro, depois tarifas em ordem crescente.
  -- INSERT: tarifa primeiro. Em ambos os casos, o restaurante é bloqueado
  -- após a tarifa, antes de validar seu estado, serializando a ativação
  -- com alterações de tarifa/restaurante.
  if p_id is not null then
    select a.taxa_id
      into v_taxa_antiga_id
      from public.ligfood_areas_entrega a
     where a.id = p_id
     for update;

    if not found then
      raise exception 'Área não encontrada.';
    end if;

    perform 1
      from public.ligfood_taxas_entrega_bairro t
     where t.id in (v_taxa_antiga_id, p_taxa_id)
     order by t.id
     for update;
  else
    perform 1
      from public.ligfood_taxas_entrega_bairro t
     where t.id = p_taxa_id
     for update;
  end if;

  select t.restaurante_id, t.ativo
    into v_restaurante_id, v_taxa_ativa
    from public.ligfood_taxas_entrega_bairro t
   where t.id = p_taxa_id;
  if not found then
    raise exception 'A taxa selecionada não existe.';
  end if;

  select r.ativo
    into v_restaurante_ativo
    from public.restaurantes r
   where r.id = v_restaurante_id
   for share;

  if not found then
    raise exception 'O restaurante vinculado não existe.';
  end if;

  if p_id is not null then
    select t.restaurante_id
      into v_area_restaurante_id
      from public.ligfood_taxas_entrega_bairro t
     where t.id = v_taxa_antiga_id;

    if v_area_restaurante_id is distinct from v_restaurante_id then
      raise exception 'Esta área pertence permanentemente ao restaurante original. Não é permitido transferi-la para outro restaurante.';
    end if;
  end if;

  if coalesce(p_ativo, false) then
    if v_taxa_ativa is not true then
      raise exception 'A área só pode ser ativada quando a tarifa vinculada estiver ativa.';
    end if;

    if v_restaurante_ativo is not true then
      raise exception 'A área só pode ser ativada quando o restaurante vinculado estiver ativo.';
    end if;
  end if;

  v_geom := extensions.st_setsrid(
    extensions.st_geomfromgeojson(p_geojson::text),
    4326
  );

  if v_geom is null
     or extensions.geometrytype(v_geom) <> 'POLYGON'
     or not extensions.st_isvalid(v_geom)
     or extensions.st_isempty(v_geom) then
    raise exception 'Desenhe uma área fechada e válida no mapa.';
  end if;

  if p_id is null then
    insert into public.ligfood_areas_entrega(
      taxa_id, nome_area, geom, ativo, criado_por
    )
    values (
      p_taxa_id, btrim(p_nome_area), v_geom::extensions.geometry(Polygon,4326),
      coalesce(p_ativo,false), auth.uid()
    )
    returning id into v_id;
  else
    update public.ligfood_areas_entrega
       set taxa_id = p_taxa_id,
           nome_area = btrim(p_nome_area),
           geom = v_geom::extensions.geometry(Polygon,4326),
           ativo = coalesce(p_ativo,false),
           atualizado_em = now()
     where id = p_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Área não encontrada.';
    end if;
  end if;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$function$;

-- A função é SECURITY DEFINER: somente usuários autenticados podem chamá-la.
-- A checagem de admin_users continua sendo obrigatória dentro da própria função.
revoke all on function public.ligfood_master_salvar_area_entrega(bigint, text, jsonb, bigint, boolean) from public, anon;
grant execute on function public.ligfood_master_salvar_area_entrega(bigint, text, jsonb, bigint, boolean) to authenticated, service_role;


-- Impede que uma tarifa já utilizada por uma área mude de restaurante.
-- A função de salvamento bloqueia a linha da tarifa com FOR UPDATE antes
-- de validar/criar a área, serializando a operação com esta proteção.
create or replace function public.ligfood_impedir_transferencia_restaurante_tarifa()
returns trigger
language plpgsql
security definer
set search_path to ''
as $trigger$
begin
  if new.restaurante_id is distinct from old.restaurante_id
     and exists (
       select 1
         from public.ligfood_areas_entrega a
        where a.taxa_id = old.id
     ) then
    raise exception 'Esta tarifa está vinculada a uma área de entrega e não pode ser transferida para outro restaurante.';
  end if;

  return new;
end;
$trigger$;

drop trigger if exists trg_impedir_transferencia_restaurante_tarifa
  on public.ligfood_taxas_entrega_bairro;

create trigger trg_impedir_transferencia_restaurante_tarifa
before update of restaurante_id
on public.ligfood_taxas_entrega_bairro
for each row
execute function public.ligfood_impedir_transferencia_restaurante_tarifa();


-- Protege também alterações diretas na tabela de áreas (fora da RPC).
-- Uma área pode trocar de tarifa somente quando a nova tarifa pertence
-- ao mesmo restaurante original.
create or replace function public.ligfood_impedir_transferencia_restaurante_area()
returns trigger
language plpgsql
security definer
set search_path to ''
as $trigger$
declare
  v_restaurante_antigo bigint;
  v_restaurante_novo bigint;
  v_taxa_ativa boolean;
  v_restaurante_ativo boolean;
begin
  -- Valida também alterações diretas de geometria feitas fora da RPC.
  if new.geom is null
     or extensions.geometrytype(new.geom) <> 'POLYGON'
     or not extensions.st_isvalid(new.geom)
     or extensions.st_isempty(new.geom) then
    raise exception 'Desenhe uma área fechada e válida no mapa.';
  end if;

  if tg_op = 'UPDATE'
     and new.taxa_id is not distinct from old.taxa_id
     and new.ativo is not distinct from old.ativo then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- INSERT direto também bloqueia a tarifa antes de criar o vínculo.
    perform 1
      from public.ligfood_taxas_entrega_bairro t
     where t.id = new.taxa_id
     for update;
  else
    -- UPDATE bloqueia tarifas em ordem crescente e estável.
    perform 1
      from public.ligfood_taxas_entrega_bairro t
     where t.id in (old.taxa_id, new.taxa_id)
     order by t.id
     for update;

    select t.restaurante_id
      into v_restaurante_antigo
      from public.ligfood_taxas_entrega_bairro t
     where t.id = old.taxa_id;
  end if;

  select t.restaurante_id, t.ativo
    into v_restaurante_novo, v_taxa_ativa
    from public.ligfood_taxas_entrega_bairro t
   where t.id = new.taxa_id;

  if not found
     or v_restaurante_novo is null
     or (tg_op = 'UPDATE' and v_restaurante_antigo is null) then
    raise exception 'Não foi possível validar o restaurante e a tarifa da área.';
  end if;

  if tg_op = 'UPDATE'
     and v_restaurante_antigo is distinct from v_restaurante_novo then
    raise exception 'Esta área pertence permanentemente ao restaurante original. Não é permitido transferi-la para outro restaurante.';
  end if;

  -- A proteção também vale para INSERT/UPDATE direto na tabela,
  -- sem depender exclusivamente da RPC usada pelo painel.
  if new.ativo is true then
    if v_taxa_ativa is not true then
      raise exception 'A área só pode ser ativada quando a tarifa vinculada estiver ativa.';
    end if;

    select r.ativo
      into v_restaurante_ativo
      from public.restaurantes r
     where r.id = v_restaurante_novo
     for share;

    if not found or v_restaurante_ativo is not true then
      raise exception 'A área só pode ser ativada quando o restaurante vinculado estiver ativo.';
    end if;
  end if;

  return new;
end;
$trigger$;

drop trigger if exists trg_impedir_transferencia_restaurante_area
  on public.ligfood_areas_entrega;

create trigger trg_impedir_transferencia_restaurante_area
before insert or update of geom, taxa_id, ativo
on public.ligfood_areas_entrega
for each row
execute function public.ligfood_impedir_transferencia_restaurante_area();


-- Impede desativar uma tarifa enquanto houver áreas ativas vinculadas.
-- A própria atualização da tarifa bloqueia sua linha; a RPC de ativação
-- também bloqueia a tarifa antes de ativar uma área, serializando as operações.
create or replace function public.ligfood_impedir_desativar_tarifa_com_area_ativa()
returns trigger
language plpgsql
security definer
set search_path to ''
as $trigger$
begin
  if old.ativo is true
     and new.ativo is false
     and exists (
       select 1
         from public.ligfood_areas_entrega a
        where a.taxa_id = old.id
          and a.ativo is true
     ) then
    raise exception 'Desative primeiro as áreas de entrega ativas vinculadas a esta tarifa.';
  end if;

  return new;
end;
$trigger$;

drop trigger if exists trg_impedir_desativar_tarifa_com_area_ativa
  on public.ligfood_taxas_entrega_bairro;

create trigger trg_impedir_desativar_tarifa_com_area_ativa
before update of ativo
on public.ligfood_taxas_entrega_bairro
for each row
execute function public.ligfood_impedir_desativar_tarifa_com_area_ativa();


-- Impede desativar um restaurante enquanto houver áreas ativas ligadas
-- a tarifas desse restaurante.
-- A RPC de ativação bloqueia a linha do restaurante com FOR SHARE,
-- serializando a ativação da área com a desativação do restaurante.
create or replace function public.ligfood_impedir_desativar_restaurante_com_area_ativa()
returns trigger
language plpgsql
security definer
set search_path to ''
as $trigger$
begin
  if old.ativo is true
     and new.ativo is false
     and exists (
       select 1
         from public.ligfood_areas_entrega a
         join public.ligfood_taxas_entrega_bairro t
           on t.id = a.taxa_id
        where t.restaurante_id = old.id
          and a.ativo is true
     ) then
    raise exception 'Desative primeiro as áreas de entrega ativas vinculadas a este restaurante.';
  end if;

  return new;
end;
$trigger$;

drop trigger if exists trg_impedir_desativar_restaurante_com_area_ativa
  on public.restaurantes;

create trigger trg_impedir_desativar_restaurante_com_area_ativa
before update of ativo
on public.restaurantes
for each row
execute function public.ligfood_impedir_desativar_restaurante_com_area_ativa();


-- Estas funções só devem ser executadas pelos triggers associados.
-- Revogar EXECUTE de clientes impede chamadas diretas desnecessárias;
-- os triggers existentes continuam associados às funções.
revoke all on function public.ligfood_impedir_transferencia_restaurante_tarifa() from public, anon, authenticated;
revoke all on function public.ligfood_impedir_transferencia_restaurante_area() from public, anon, authenticated;
revoke all on function public.ligfood_impedir_desativar_tarifa_com_area_ativa() from public, anon, authenticated;
revoke all on function public.ligfood_impedir_desativar_restaurante_com_area_ativa() from public, anon, authenticated;
