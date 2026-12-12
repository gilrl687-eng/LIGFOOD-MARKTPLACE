-- LIGFOOD — CONSULTA SEGURA DO ENDEREÇO DO RESTAURANTE PARA O ENTREGADOR
-- Preparação para o mapa de rota. Executar no Supabase SQL Editor somente
-- quando a integração do mapa for aprovada para instalação.
-- O entregador só recebe o restaurante dos pedidos atribuídos à própria conta.

create or replace function public.ligfood_dados_restaurante_dos_meus_pedidos()
returns table (
  pedido_id bigint,
  restaurante_nome text,
  restaurante_endereco text
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    p.id as pedido_id,
    r.nome::text as restaurante_nome,
    r.endereco::text as restaurante_endereco
  from public.pedidos p
  join public.entregadores e
    on e.id = p.entregador_id
   and e.auth_user_id = auth.uid()
   and e.ativo = true
  join public.restaurantes r
    on r.id = p.restaurante_id
  where auth.uid() is not null
    and p.status_aceite_entregador in ('pending', 'accepted')
    and p.status not in ('delivered', 'cancelled');
$$;

revoke all on function public.ligfood_dados_restaurante_dos_meus_pedidos() from public;
revoke all on function public.ligfood_dados_restaurante_dos_meus_pedidos() from anon;
grant execute on function public.ligfood_dados_restaurante_dos_meus_pedidos() to authenticated;

comment on function public.ligfood_dados_restaurante_dos_meus_pedidos() is
  'Retorna somente nome e endereço dos restaurantes dos pedidos atribuídos ao entregador autenticado.';
