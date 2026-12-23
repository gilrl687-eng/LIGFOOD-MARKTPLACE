-- LIGFOOD | Consulta segura das sugestões de agrupamento para o painel Master.
-- A função apenas lista avaliações já gravadas; não ativa nem cria agrupamentos.

begin;

create or replace function public.ligfood_master_listar_agrupamentos_pendentes()
returns table (
  avaliacao_id bigint,
  pedido_a_id bigint,
  pedido_b_id bigint,
  restaurante_id bigint,
  restaurante_nome text,
  entregador_id bigint,
  entregador_nome text,
  distancia_clientes_km numeric,
  desvio_a_depois_b_km numeric,
  tempo_extra_a_depois_b_min numeric,
  desvio_b_depois_a_km numeric,
  tempo_extra_b_depois_a_min numeric,
  ordem_sugerida text,
  apto_tecnico boolean,
  criado_em timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $function$
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Acesso negado: somente o Master pode consultar sugestões de agrupamento.';
  end if;

  return query
  select
    a.id,
    a.pedido_a_id,
    a.pedido_b_id,
    a.restaurante_id,
    r.nome::text,
    a.entregador_id,
    e.nome::text,
    a.distancia_clientes_km,
    a.desvio_a_depois_b_km,
    a.tempo_extra_a_depois_b_min,
    a.desvio_b_depois_a_km,
    a.tempo_extra_b_depois_a_min,
    a.ordem_sugerida,
    a.apto_tecnico,
    a.criado_em
  from private.ligfood_avaliacoes_agrupamento a
  left join public.restaurantes r on r.id = a.restaurante_id
  left join public.entregadores e on e.id = a.entregador_id
  where a.status = 'aguardando_master'
    and a.apto_tecnico is true
    and a.expira_em > now()
  order by a.criado_em asc, a.id asc;
end;
$function$;

revoke all on function public.ligfood_master_listar_agrupamentos_pendentes() from public, anon;
grant execute on function public.ligfood_master_listar_agrupamentos_pendentes() to authenticated;

commit;
