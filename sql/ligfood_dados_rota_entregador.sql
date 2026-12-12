-- LIGFOOD — DADOS DO RESTAURANTE PARA O MAPA DA OFERTA
-- Função segura: o entregador autenticado só recebe o restaurante
-- de um pedido que está atribuído a ele e ainda está pendente.
-- Executar uma vez em Supabase > SQL Editor.

create or replace function public.ligfood_dados_rota_oferta_entregador(
  p_pedido_id bigint
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_entregador_id bigint;
  v_dados jsonb;
begin
  if auth.uid() is null then
    return null;
  end if;

  select e.id
    into v_entregador_id
  from public.entregadores e
  where e.auth_user_id = auth.uid()
    and e.ativo = true
  limit 1;

  if v_entregador_id is null then
    return null;
  end if;

  select jsonb_build_object(
    'pedido_id', p.id,
    'restaurante_id', r.id,
    'restaurante', r.nome,
    'endereco_restaurante', r.endereco,
    'endereco_cliente', p.endereco_entrega
  )
    into v_dados
  from public.pedidos p
  join public.restaurantes r on r.id = p.restaurante_id
  where p.id = p_pedido_id
    and p.entregador_id = v_entregador_id
    and coalesce(p.status_aceite_entregador, 'pending') = 'pending'
    and lower(coalesce(p.status, '')) not in ('cancelled', 'delivered')
  limit 1;

  return v_dados;
end;
$$;

revoke all on function public.ligfood_dados_rota_oferta_entregador(bigint) from public;
revoke all on function public.ligfood_dados_rota_oferta_entregador(bigint) from anon;
grant execute on function public.ligfood_dados_rota_oferta_entregador(bigint) to authenticated;

comment on function public.ligfood_dados_rota_oferta_entregador(bigint) is
  'Retorna os endereços do restaurante e do cliente somente para oferta pendente atribuída ao entregador autenticado.';
