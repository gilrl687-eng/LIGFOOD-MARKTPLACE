-- LIGFOOD | Aprovação Master cria oferta especial sem atribuir o segundo pedido.
-- A oferta é dirigida ao entregador da primeira entrega já aceita.
-- O segundo pedido permanece sem entregador até o aceite explícito.

begin;

create or replace function public.ligfood_master_decidir_agrupamento(
  p_avaliacao_id bigint,
  p_aprovar boolean,
  p_valor_adicional_entregador numeric default null,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  v_avaliacao private.ligfood_avaliacoes_agrupamento%rowtype;
  v_pedido_a public.pedidos%rowtype;
  v_pedido_b public.pedidos%rowtype;
  v_entrega_a public.entregas%rowtype;
  v_oferta_id bigint;
  v_expira_em timestamptz;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Acesso negado: somente o Master pode decidir o agrupamento.';
  end if;

  if p_aprovar is null then
    raise exception 'Informe se a sugestão será aprovada ou rejeitada.';
  end if;

  if p_aprovar is true and (
    p_valor_adicional_entregador is null
    or p_valor_adicional_entregador not in (3.00, 4.00, 5.00)
  ) then
    raise exception 'Escolha o adicional da segunda entrega: R$ 3,00, R$ 4,00 ou R$ 5,00.';
  end if;

  select * into v_avaliacao
  from private.ligfood_avaliacoes_agrupamento
  where id = p_avaliacao_id
  for update;

  if not found then
    raise exception 'Sugestão de agrupamento não encontrada.';
  end if;

  if v_avaliacao.status <> 'aguardando_master'
     or v_avaliacao.expira_em is null
     or v_avaliacao.expira_em <= now() then
    raise exception 'Esta sugestão já foi decidida ou expirou.';
  end if;

  if p_aprovar and v_avaliacao.apto_tecnico is distinct from true then
    raise exception 'Agrupamento não passou na validação técnica.';
  end if;

  if p_aprovar then
    select * into v_pedido_a
    from public.pedidos
    where id = v_avaliacao.pedido_a_id
    for update;

    select * into v_pedido_b
    from public.pedidos
    where id = v_avaliacao.pedido_b_id
    for update;

    select * into v_entrega_a
    from public.entregas
    where id = v_avaliacao.entrega_a_id
    for update;

    if v_pedido_a.id is null or v_pedido_b.id is null
       or v_pedido_a.restaurante_id is distinct from v_pedido_b.restaurante_id
       or v_pedido_a.restaurante_id is distinct from v_avaliacao.restaurante_id
       or v_pedido_a.entregador_id is distinct from v_avaliacao.entregador_id
       or v_pedido_a.status_aceite_entregador is distinct from 'accepted'
       or v_pedido_a.status in ('out_for_delivery','delivered','cancelled')
       or v_pedido_a.saiu_para_entrega_em is not null
       or v_pedido_a.chegou_cliente_em is not null
       or v_pedido_a.entregue_em is not null
       or lower(coalesce(v_pedido_a.etapa_entrega,'')) in ('saiu_para_entrega','chegou_cliente','entregue')
       or v_pedido_b.status is distinct from 'received'
       or v_pedido_b.saiu_para_entrega_em is not null
       or v_pedido_b.chegou_cliente_em is not null
       or v_pedido_b.entregue_em is not null
       or v_pedido_b.entregador_id is not null
       or coalesce(v_pedido_b.status_aceite_entregador,'pending') not in ('pending','') then
      raise exception 'Os pedidos mudaram de estado ou não pertencem ao mesmo restaurante. A sugestão não pode mais ser aprovada.';
    end if;

    if v_entrega_a.id is null
       or v_entrega_a.entregador_id is distinct from v_avaliacao.entregador_id
       or v_entrega_a.status is distinct from 'accepted'
       or v_entrega_a.aceito_em is null
       or v_entrega_a.retirado_em is not null
       or v_entrega_a.retirada_confirmada_em is not null
       or v_entrega_a.entregue_em is not null then
      raise exception 'A primeira entrega não está mais em condição segura para agrupamento.';
    end if;

    if exists (
      select 1
      from private.ligfood_ofertas_agrupamento o
      where o.avaliacao_id = p_avaliacao_id
        and o.status = 'pendente'
        and o.expira_em > now()
    ) then
      raise exception 'Já existe uma oferta especial pendente para esta sugestão.';
    end if;

    -- Defesa adicional contra corrida: o Master não pode enviar a oferta
    -- especial enquanto uma oferta comum do segundo pedido ainda estiver válida.
    if exists (
      select 1
      from public.ligfood_ofertas_entrega comum
      where comum.pedido_id = v_pedido_b.id
        and comum.resultado = 'pendente'
        and comum.expira_em > now()
    ) then
      raise exception 'O segundo pedido ainda possui uma oferta comum aguardando resposta. Aguarde a resposta ou expiração antes de aprovar o agrupamento.';
    end if;

    v_expira_em := now() + interval '30 seconds';

    insert into private.ligfood_ofertas_agrupamento (
      avaliacao_id, pedido_id, entregador_id,
      valor_adicional_entregador, status, enviada_em, expira_em
    ) values (
      p_avaliacao_id, v_pedido_b.id, v_avaliacao.entregador_id,
      p_valor_adicional_entregador, 'pendente', now(), v_expira_em
    ) returning id into v_oferta_id;

    update private.ligfood_avaliacoes_agrupamento
    set status = 'aprovado_master',
        valor_adicional_entregador = p_valor_adicional_entregador,
        oferta_entregador_id = v_oferta_id,
        oferta_expira_em = v_expira_em,
        motivo_decisao = nullif(btrim(coalesce(p_motivo,'')), ''),
        decidido_em = now(),
        decidido_por = auth.uid()
    where id = p_avaliacao_id;

    return jsonb_build_object(
      'avaliacao_id', p_avaliacao_id,
      'status', 'aprovado_master',
      'oferta_id', v_oferta_id,
      'expira_em', v_expira_em,
      'valor_adicional_entregador', p_valor_adicional_entregador,
      'proxima_etapa', 'aguardar_resposta_entregador'
    );
  end if;

  update private.ligfood_avaliacoes_agrupamento
  set status = 'rejeitado_master',
      valor_adicional_entregador = null,
      motivo_decisao = nullif(btrim(coalesce(p_motivo,'')), ''),
      decidido_em = now(),
      decidido_por = auth.uid()
  where id = p_avaliacao_id;

  return jsonb_build_object(
    'avaliacao_id', p_avaliacao_id,
    'status', 'rejeitado_master',
    'proxima_etapa', 'retornar_segundo_pedido_a_distribuicao_normal'
  );
end;
$function$;

revoke all on function public.ligfood_master_decidir_agrupamento(bigint, boolean, numeric, text)
from public, anon;
grant execute on function public.ligfood_master_decidir_agrupamento(bigint, boolean, numeric, text)
to authenticated;

commit;
