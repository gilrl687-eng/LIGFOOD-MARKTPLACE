-- Sincroniza a atribuição do pedido com o registro operacional/financeiro da entrega.
-- Sem este gatilho, uma oferta pode ser enviada sem existir a entrega que o
-- entregador precisa aceitar e que o percurso GPS precisa acompanhar.

drop trigger if exists trg_ligfood_criar_lancamento_entregador_automatico
  on public.pedidos;

create trigger trg_ligfood_criar_lancamento_entregador_automatico
after insert or update of entregador_id
on public.pedidos
for each row
execute function public.ligfood_criar_lancamento_entregador_automatico();
