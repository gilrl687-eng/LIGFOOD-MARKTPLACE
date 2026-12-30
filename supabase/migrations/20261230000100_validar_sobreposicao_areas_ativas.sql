-- Impede que uma área ATIVA seja salva sobre outra área ativa do mesmo restaurante.
-- Áreas inativas continuam podendo ser desenhadas e ajustadas como rascunhos.
-- A validação é feita no banco, para não depender apenas do navegador.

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
  v_restaurante_id bigint;
  v_area_conflitante_id bigint;
  v_area_conflitante_nome text;
begin
  if not exists (
    select 1
    from public.admin_users a
    where a.user_id = auth.uid()
  ) then
    raise exception 'Acesso restrito ao Master.';
  end if;

  if p_nome_area is null or length(btrim(p_nome_area)) not between 2 and 120 then
    raise exception 'Informe o nome da área.';
  end if;

  select t.restaurante_id
    into v_restaurante_id
  from public.ligfood_taxas_entrega_bairro t
  where t.id = p_taxa_id;

  if v_restaurante_id is null then
    raise exception 'A taxa selecionada não existe.';
  end if;

  v_geom := extensions.st_setsrid(
    extensions.st_geomfromgeojson(p_geojson::text),
    4326
  );

  if extensions.geometrytype(v_geom) <> 'POLYGON'
     or not extensions.st_isvalid(v_geom)
     or extensions.st_isempty(v_geom) then
    raise exception 'Desenhe uma área fechada e válida no mapa.';
  end if;


  if p_id is null then
    insert into public.ligfood_areas_entrega (
      taxa_id, nome_area, geom, ativo, criado_por
    )
    values (
      p_taxa_id,
      btrim(p_nome_area),
      v_geom::extensions.geometry(Polygon, 4326),
      coalesce(p_ativo, false),
      auth.uid()
    )
    returning id into v_id;
  else
    update public.ligfood_areas_entrega
       set taxa_id = p_taxa_id,
           nome_area = btrim(p_nome_area),
           geom = v_geom::extensions.geometry(Polygon, 4326),
           ativo = coalesce(p_ativo, false),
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


-- Proteção central: também cobre alterações feitas fora da RPC do painel.
create or replace function public.ligfood_validar_sobreposicao_area_entrega()
returns trigger
language plpgsql
security definer
set search_path to ''
as $trigger$
declare
  v_restaurante_id bigint;
  v_area_conflitante_id bigint;
  v_area_conflitante_nome text;
begin
  if not coalesce(new.ativo, false) then
    return new;
  end if;

  select t.restaurante_id
    into v_restaurante_id
  from public.ligfood_taxas_entrega_bairro t
  where t.id = new.taxa_id;

  if v_restaurante_id is null then
    raise exception 'A taxa selecionada não existe.';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('ligfood_area_entrega:' || v_restaurante_id::text, 0)
  );

  select a.id, a.nome_area
    into v_area_conflitante_id, v_area_conflitante_nome
  from public.ligfood_areas_entrega a
  join public.ligfood_taxas_entrega_bairro t
    on t.id = a.taxa_id
  where a.ativo = true
    and t.restaurante_id = v_restaurante_id
    and a.id <> coalesce(new.id, -1)
    and extensions.st_relate(a.geom, new.geom, '2********')
  order by a.id
  limit 1;

  if v_area_conflitante_id is not null then
    raise exception
      'Conflito: esta área se sobrepõe à área ativa "%" (ID %). Ajuste os limites antes de ativar.',
      v_area_conflitante_nome,
      v_area_conflitante_id
      using errcode = '23514';
  end if;

  return new;
end;
$trigger$;

drop trigger if exists trg_ligfood_validar_sobreposicao_area
  on public.ligfood_areas_entrega;

create trigger trg_ligfood_validar_sobreposicao_area
before insert or update of taxa_id, geom, ativo
on public.ligfood_areas_entrega
for each row
execute function public.ligfood_validar_sobreposicao_area();


-- A consulta de cobertura deve contar polígonos, não apenas tarifas.
-- Assim, dois setores da mesma tarifa também são tratados como ambiguidade.
create or replace function public.ligfood_consultar_area_entrega(
  p_restaurante_id bigint,
  p_latitude double precision,
  p_longitude double precision
)
returns table(
  ok boolean,
  bairro text,
  taxa numeric,
  valor_entregador numeric,
  mensagem text
)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_ponto extensions.geometry;
  v_qtd integer;
  v_bairro text;
  v_taxa numeric;
  v_entregador numeric;
begin
  if p_restaurante_id is null
     or p_latitude is null or p_longitude is null
     or p_latitude not between -90 and 90
     or p_longitude not between -180 and 180 then
    return query select false,null::text,null::numeric,null::numeric,'Localização inválida.'::text;
    return;
  end if;

  v_ponto := extensions.st_setsrid(
    extensions.st_makepoint(p_longitude,p_latitude),4326
  );

  select count(distinct a.id), min(t.bairro), min(t.taxa), min(t.valor_entregador)
    into v_qtd,v_bairro,v_taxa,v_entregador
  from public.ligfood_areas_entrega a
  join public.ligfood_taxas_entrega_bairro t on t.id=a.taxa_id
  where a.ativo=true and t.ativo=true and t.restaurante_id=p_restaurante_id
    and extensions.st_covers(a.geom,v_ponto);

  if v_qtd=0 then
    return query select false,null::text,null::numeric,null::numeric,'Entrega indisponível para este endereço.'::text;
  elsif v_qtd>1 then
    return query select false,null::text,null::numeric,null::numeric,'Localização em áreas sobrepostas. O Master precisa ajustar os limites.'::text;
  elsif v_entregador is null then
    return query select false,v_bairro,v_taxa,null::numeric,'A entrega desta área ainda está sendo configurada.'::text;
  else
    return query select true,v_bairro,v_taxa,v_entregador,'Área de entrega identificada.'::text;
  end if;
end;
$function$;
