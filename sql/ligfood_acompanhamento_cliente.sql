-- =========================================================
-- LIGFOOD — CONSULTA SEGURA DOS PEDIDOS DO CLIENTE
-- Executar UMA VEZ no Supabase > SQL Editor > New query.
-- Cada cliente só recebe pedidos ligados ao seu próprio auth.uid().
-- =========================================================

create or replace function public.ligfood_listar_meus_pedidos()
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'status', p.status,
        'criado_em', p.criado_em,
        'total', p.total,
        'restaurante', r.nome,
        'nome_cliente', p.nome_cliente,
        'telefone_cliente', p.telefone_cliente,
        'etapa_entrega', p.etapa_entrega,
        'endereco_entrega', p.endereco_entrega,
        'itens', p.itens,
        'subtotal', p.subtotal,
        'taxa_entrega', p.taxa_entrega,
        'desconto', p.desconto,
        'forma_pagamento', p.forma_pagamento,
        'observacoes', p.observacoes
      )
      order by p.criado_em desc
    ),
    '[]'::jsonb
  )
  from public.pedidos p
  inner join public.clientes c on c.id = p.cliente_id
  left join public.restaurantes r on r.id = p.restaurante_id
  where c.auth_user_id = auth.uid();
$$;

revoke all on function public.ligfood_listar_meus_pedidos() from public;
revoke all on function public.ligfood_listar_meus_pedidos() from anon;
grant execute on function public.ligfood_listar_meus_pedidos() to authenticated;

-- =========================================================
-- FIM — CONFIGURAÇÃO DA PÁGINA DE ACOMPANHAMENTO
-- =========================================================