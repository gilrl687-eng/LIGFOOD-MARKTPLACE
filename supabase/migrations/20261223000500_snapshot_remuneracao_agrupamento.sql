-- LIGFOOD | Snapshot da remuneração original do segundo pedido.
-- Permite restaurar os valores originais se o Master rejeitar ou o entregador recusar/expirar.
-- Não altera valores de pedidos existentes nem a rotina atual de bônus.

begin;

alter table private.ligfood_avaliacoes_agrupamento
  add column if not exists valor_entregador_original numeric(10,2),
  add column if not exists valor_entregador_base_original numeric(10,2),
  add column if not exists bonus_promocao_original numeric(10,2),
  add column if not exists bonus_sob_demanda_original numeric(10,2),
  add column if not exists bonus_sob_demanda_inicio_original time,
  add column if not exists bonus_sob_demanda_fim_original time,
  add column if not exists bonus_entregador_snapshot_original_em timestamptz,
  add column if not exists snapshot_remuneracao_em timestamptz;

comment on column private.ligfood_avaliacoes_agrupamento.valor_entregador_original is
  'Snapshot do valor total original do segundo pedido antes de qualquer oferta agrupada.';
comment on column private.ligfood_avaliacoes_agrupamento.valor_entregador_base_original is
  'Snapshot da base original do entregador no segundo pedido.';
comment on column private.ligfood_avaliacoes_agrupamento.bonus_promocao_original is
  'Snapshot do bônus promocional original do segundo pedido.';
comment on column private.ligfood_avaliacoes_agrupamento.bonus_sob_demanda_original is
  'Snapshot do bônus de demanda original do segundo pedido.';
comment on column private.ligfood_avaliacoes_agrupamento.bonus_sob_demanda_inicio_original is
  'Início original da janela de bônus por demanda do segundo pedido.';
comment on column private.ligfood_avaliacoes_agrupamento.bonus_sob_demanda_fim_original is
  'Fim original da janela de bônus por demanda do segundo pedido.';
comment on column private.ligfood_avaliacoes_agrupamento.bonus_entregador_snapshot_original_em is
  'Momento original de cálculo dos bônus do segundo pedido.';
comment on column private.ligfood_avaliacoes_agrupamento.snapshot_remuneracao_em is
  'Momento em que a remuneração original foi preservada para possível restauração.';

commit;
