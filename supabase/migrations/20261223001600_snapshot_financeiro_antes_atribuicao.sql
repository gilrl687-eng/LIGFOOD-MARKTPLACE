-- LIGFOOD | Congela remuneração antes de qualquer atribuição e preserva o snapshot no agrupamento.
-- O trigger BEFORE garante que a remuneração do pedido esteja calculada antes
-- do trigger AFTER que cria/sincroniza a linha em public.entregas.

begin;

do $patch$
declare
  v_def text;
  v_old text := $old$
  select * into v_bonus
  from public.ligfood_calcular_bonus_entregador(now());

  new.bonus_promocao_entregador := coalesce(v_bonus.bonus_promocao, 0);
  new.bonus_sob_demanda_entregador := coalesce(v_bonus.bonus_sob_demanda, 0);
  new.bonus_sob_demanda_inicio_snapshot := v_bonus.sob_demanda_inicio;
  new.bonus_sob_demanda_fim_snapshot := v_bonus.sob_demanda_fim;
  new.bonus_entregador_snapshot_em := now();
$old$;
  v_new text := $new$
  if v_oferta_agrupamento then
    select a.* into v_snapshot
    from private.ligfood_ofertas_agrupamento o
    join private.ligfood_avaliacoes_agrupamento a on a.id = o.avaliacao_id
    where o.id = nullif(current_setting('ligfood.oferta_agrupamento_id', true), '')::bigint
      and a.pedido_b_id = new.id
      and a.status = 'aprovado_master';

    if not found then
      raise exception 'Snapshot financeiro da oferta agrupada não encontrado.';
    end if;

    new.valor_entregador_base := coalesce(
      v_snapshot.valor_entregador_base_original,
      v_snapshot.valor_entregador_original,
      v_base
    );
    v_base := coalesce(new.valor_entregador_base, 0);
    new.bonus_promocao_entregador := coalesce(v_snapshot.bonus_promocao_original, 0);
    new.bonus_sob_demanda_entregador := coalesce(v_snapshot.bonus_sob_demanda_original, 0);
    new.bonus_sob_demanda_inicio_snapshot := v_snapshot.bonus_sob_demanda_inicio_original;
    new.bonus_sob_demanda_fim_snapshot := v_snapshot.bonus_sob_demanda_fim_original;
    new.bonus_entregador_snapshot_em := v_snapshot.bonus_entregador_snapshot_original_em;
  else
    select * into v_bonus
    from public.ligfood_calcular_bonus_entregador(now());

    new.bonus_promocao_entregador := coalesce(v_bonus.bonus_promocao, 0);
    new.bonus_sob_demanda_entregador := coalesce(v_bonus.bonus_sob_demanda, 0);
    new.bonus_sob_demanda_inicio_snapshot := v_bonus.sob_demanda_inicio;
    new.bonus_sob_demanda_fim_snapshot := v_bonus.sob_demanda_fim;
    new.bonus_entregador_snapshot_em := now();
  end if;
$new$;
begin
  v_def := pg_get_functiondef('public.ligfood_preparar_bonus_entregador_pedido()'::regprocedure);
  if position(v_old in v_def) = 0 then
    raise exception 'Trecho esperado da função de bônus não foi encontrado; migration cancelada.';
  end if;
  v_def := replace(v_def, v_old, v_new);
  execute v_def;
end
$patch$;

drop trigger if exists trg_ligfood_preparar_bonus_entregador_pedido on public.pedidos;
create trigger trg_ligfood_preparar_bonus_entregador_pedido
before insert or update of entregador_id
on public.pedidos
for each row
execute function public.ligfood_preparar_bonus_entregador_pedido();

commit;
