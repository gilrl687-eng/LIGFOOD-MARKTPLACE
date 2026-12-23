-- LIGFOOD | Base isolada para aprovação Master e remuneração da segunda entrega agrupada.
-- Esta migration fica na branch de desenvolvimento. Não aplicar em produção antes da integração
-- completa de detecção, oferta especial, aceite do entregador, agrupamento e testes.

begin;

alter table private.ligfood_avaliacoes_agrupamento
  add column if not exists valor_adicional_entregador numeric(10,2),
  add column if not exists oferta_entregador_id bigint,
  add column if not exists oferta_expira_em timestamptz,
  add column if not exists resposta_entregador_em timestamptz;

alter table private.ligfood_avaliacoes_agrupamento
  drop constraint if exists ligfood_agrupamento_valor_adicional_check;

alter table private.ligfood_avaliacoes_agrupamento
  add constraint ligfood_agrupamento_valor_adicional_check
  check (
    valor_adicional_entregador is null
    or valor_adicional_entregador in (3.00, 4.00, 5.00)
  );

comment on column private.ligfood_avaliacoes_agrupamento.valor_adicional_entregador is
  'Valor adicional pago ao entregador pela segunda entrega agrupada, escolhido pelo Master (R$ 3, R$ 4 ou R$ 5). Não é taxa do cliente.';
comment on column private.ligfood_avaliacoes_agrupamento.oferta_entregador_id is
  'Identificador da oferta especial enviada ao entregador que já aceitou a primeira entrega.';
comment on column private.ligfood_avaliacoes_agrupamento.oferta_expira_em is
  'Prazo de resposta da oferta especial de agrupamento.';
comment on column private.ligfood_avaliacoes_agrupamento.resposta_entregador_em is
  'Data/hora da resposta do entregador à oferta especial.';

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
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'Acesso negado: somente o Master pode decidir o agrupamento.';
  end if;

  if p_aprovar is true and (p_valor_adicional_entregador is null or p_valor_adicional_entregador not in (3.00, 4.00, 5.00)) then
    raise exception 'Escolha o adicional da segunda entrega: R$ 3,00, R$ 4,00 ou R$ 5,00.';
  end if;

  select * into v_avaliacao
    from private.ligfood_avaliacoes_agrupamento
   where id = p_avaliacao_id
   for update;

  if not found then
    raise exception 'Sugestão de agrupamento não encontrada.';
  end if;

  if v_avaliacao.status <> 'aguardando_master' or v_avaliacao.expira_em <= now() then
    raise exception 'Esta sugestão já foi decidida ou expirou.';
  end if;

  if p_aprovar is true and v_avaliacao.apto_tecnico is distinct from true then
    raise exception 'Agrupamento não passou na validação técnica.';
  end if;

  update private.ligfood_avaliacoes_agrupamento
     set status = case when p_aprovar then 'aprovado_master' else 'rejeitado_master' end,
         valor_adicional_entregador = case when p_aprovar then p_valor_adicional_entregador else null end,
         motivo_decisao = nullif(btrim(coalesce(p_motivo,'')), ''),
         decidido_em = now(),
         decidido_por = auth.uid()
   where id = p_avaliacao_id;

  return jsonb_build_object(
    'avaliacao_id', p_avaliacao_id,
    'status', case when p_aprovar then 'aprovado_master' else 'rejeitado_master' end,
    'valor_adicional_entregador', case when p_aprovar then p_valor_adicional_entregador else null end,
    'proxima_etapa', case when p_aprovar
      then 'enviar_oferta_especial_ao_entregador'
      else 'retornar_segundo_pedido_a_distribuicao_normal'
    end
  );
end;
$function$;

revoke all on function public.ligfood_master_decidir_agrupamento(bigint, boolean, numeric, text) from public, anon;
grant execute on function public.ligfood_master_decidir_agrupamento(bigint, boolean, numeric, text) to authenticated;

commit;
