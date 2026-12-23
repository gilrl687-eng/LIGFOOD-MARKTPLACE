-- LIGFOOD | Consulta privada das ofertas especiais pelo próprio entregador.
-- Não expõe nome, telefone ou endereço do cliente antes do aceite.
-- Não atribui pedido nem altera disponibilidade.

begin;

create or replace function public.ligfood_entregador_listar_ofertas_agrupamento()
returns table (
  oferta_id bigint,
  avaliacao_id bigint,
  pedido_id bigint,
  restaurante_nome text,
  valor_adicional_entregador numeric,
  distancia_clientes_km numeric,
  desvio_rota_km numeric,
  tempo_extra_min numeric,
  expira_em timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  v_entregador_id bigint;
begin
  select e.id into v_entregador_id
  from public.entregadores e
  where e.auth_user_id = auth.uid()
    and e.ativo is true
  for update;

  if not found then
    raise exception 'Entregador não encontrado ou inativo.';
  end if;

  return query
  select
    o.id,
    o.avaliacao_id,
    o.pedido_id,
    r.nome::text,
    o.valor_adicional_entregador,
    a.distancia_clientes_km,
    case
      when a.ordem_sugerida = 'A_DEPOIS_B' then a.desvio_a_depois_b_km
      else a.desvio_b_depois_a_km
    end,
    case
      when a.ordem_sugerida = 'A_DEPOIS_B' then a.tempo_extra_a_depois_b_min
      else a.tempo_extra_b_depois_a_min
    end,
    o.expira_em
  from private.ligfood_ofertas_agrupamento o
  join private.ligfood_avaliacoes_agrupamento a on a.id = o.avaliacao_id
  join public.pedidos p on p.id = o.pedido_id
  join public.pedidos pa on pa.id = a.pedido_a_id
  join public.entregas ea on ea.id = a.entrega_a_id
  join public.restaurantes r on r.id = p.restaurante_id
  where o.entregador_id = v_entregador_id
    and o.status = 'pendente'
    and o.expira_em > now()
    and a.status = 'aprovado_master'
    and p.entregador_id is null
    and p.status not in ('cancelled','delivered')
    and pa.entregador_id = v_entregador_id
    and pa.status_aceite_entregador = 'accepted'
    and pa.status not in ('cancelled','delivered')
    and ea.entregador_id = v_entregador_id
    and ea.status = 'accepted'
    and ea.aceito_em is not null
    and ea.retirado_em is null
    and ea.retirada_confirmada_em is null
    and ea.entregue_em is null
  order by o.expira_em asc, o.id asc;
end;
$function$;

revoke all on function public.ligfood_entregador_listar_ofertas_agrupamento() from public, anon;
grant execute on function public.ligfood_entregador_listar_ofertas_agrupamento() to authenticated;

commit;
