-- Impede sobreposição entre áreas de entrega ativas do mesmo restaurante.
-- Áreas que apenas compartilham bordas ou vértices continuam permitidas.
-- O advisory lock por restaurante evita duas ativações simultâneas conflitantes.

create or replace function public.ligfood_impedir_sobreposicao_areas_entrega()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_restaurante_id bigint;
  v_area_conflitante_id bigint;
  v_nome_area text;
begin
  -- Áreas inativas não participam da cobertura e podem ser preparadas.
  if coalesce(new.ativo, false) is not true then
    return new;
  end if;

  select t.restaurante_id
    into v_restaurante_id
    from public.ligfood_taxas_entrega_bairro t
   where t.id = new.taxa_id;

  if v_restaurante_id is null then
    raise exception 'Não foi possível identificar o restaurante da área.';
  end if;

  -- Serializa gravações/ativações de áreas do mesmo restaurante.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'ligfood_areas_entrega_restaurante:' || v_restaurante_id::text,
      0
    )
  );

  -- T******** indica interseção entre os interiores dos polígonos.
  -- Assim, contenção e cruzamento são bloqueados, mas divisas compartilhadas não.
  select a.id, a.nome_area
    into v_area_conflitante_id, v_nome_area
    from public.ligfood_areas_entrega a
    join public.ligfood_taxas_entrega_bairro t
      on t.id = a.taxa_id
   where a.ativo is true
     and t.restaurante_id = v_restaurante_id
     and a.id is distinct from new.id
     and extensions.st_relate(a.geom, new.geom, 'T********')
   order by a.id
   limit 1;

  if v_area_conflitante_id is not null then
    raise exception
      'Esta área se sobrepõe à área ativa "%" (ID %). Ajuste o desenho antes de salvar ou ativar.',
      v_nome_area,
      v_area_conflitante_id;
  end if;

  return new;
end;
$function$;

revoke all on function public.ligfood_impedir_sobreposicao_areas_entrega() from public;
revoke all on function public.ligfood_impedir_sobreposicao_areas_entrega() from anon;
revoke all on function public.ligfood_impedir_sobreposicao_areas_entrega() from authenticated;

drop trigger if exists trg_impedir_sobreposicao_areas_entrega
  on public.ligfood_areas_entrega;

create trigger trg_impedir_sobreposicao_areas_entrega
before insert or update of geom, taxa_id, ativo
on public.ligfood_areas_entrega
for each row
execute function public.ligfood_impedir_sobreposicao_areas_entrega();
