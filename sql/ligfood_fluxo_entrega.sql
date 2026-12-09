-- =========================================================
-- LIGFOOD — ETAPAS DO ENTREGADOR E CONFIRMAÇÃO DA ENTREGA
-- Executar UMA VEZ no Supabase > SQL Editor > New query.
-- O telefone completo nunca é enviado ao painel do entregador.
-- =========================================================

-- INÍCIO — COLUNAS DE ACOMPANHAMENTO
alter table public.pedidos
  add column if not exists etapa_entrega text not null default 'aguardando_entregador',
  add column if not exists chegou_restaurante_em timestamptz,
  add column if not exists saiu_para_entrega_em timestamptz,
  add column if not exists chegou_cliente_em timestamptz,
  add column if not exists entregue_em timestamptz;

-- Corrigir a etapa dos pedidos que já estavam em andamento.
update public.pedidos
set etapa_entrega = case
  when status = 'delivered' then 'entregue'
  when status = 'out_for_delivery' then 'saiu_para_entrega'
  when status in ('pending','received','preparing') then 'aguardando_entregador'
  else etapa_entrega
end
where etapa_entrega = 'aguardando_entregador';
-- FIM — COLUNAS DE ACOMPANHAMENTO


-- INÍCIO — REGISTRAR SAÍDA E CONCLUSÃO AUTOMATICAMENTE
create or replace function public.ligfood_marcar_etapa_por_status()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'out_for_delivery' and old.status is distinct from new.status then
    new.etapa_entrega := 'saiu_para_entrega';
    new.saiu_para_entrega_em := coalesce(new.saiu_para_entrega_em, now());
  elsif new.status = 'delivered' and old.status is distinct from new.status then
    new.etapa_entrega := 'entregue';
    new.entregue_em := coalesce(new.entregue_em, now());
  end if;
  return new;
end;
$$;

drop trigger if exists ligfood_etapa_entrega_por_status on public.pedidos;
create trigger ligfood_etapa_entrega_por_status
before update of status on public.pedidos
for each row execute function public.ligfood_marcar_etapa_por_status();
-- FIM — REGISTRAR SAÍDA E CONCLUSÃO AUTOMATICAMENTE


-- INÍCIO — REGISTRAR CHEGADA AO RESTAURANTE OU AO CLIENTE
create or replace function public.ligfood_registrar_etapa_entrega(
  p_pedido_id bigint,
  p_etapa text
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_entregador_id bigint;
  v_status text;
  v_etapa_atual text;
begin
  if auth.uid() is null then
    return false;
  end if;

  select e.id into v_entregador_id
  from public.entregadores e
  where e.auth_user_id = auth.uid()
    and e.ativo = true
  limit 1;

  if v_entregador_id is null then
    return false;
  end if;

  select p.status, p.etapa_entrega
    into v_status, v_etapa_atual
  from public.pedidos p
  where p.id = p_pedido_id
    and p.entregador_id = v_entregador_id
    and p.status_aceite_entregador = 'accepted'
  for update;

  if not found then
    return false;
  end if;

  if p_etapa = 'chegou_restaurante' then
    if v_status not in ('pending','received','preparing') then
      return false;
    end if;

    update public.pedidos
    set etapa_entrega = 'chegou_restaurante',
        chegou_restaurante_em = coalesce(chegou_restaurante_em, now())
    where id = p_pedido_id;
    return true;
  end if;

  if p_etapa = 'chegou_cliente' then
    if v_status <> 'out_for_delivery'
       or v_etapa_atual <> 'saiu_para_entrega' then
      return false;
    end if;

    update public.pedidos
    set etapa_entrega = 'chegou_cliente',
        chegou_cliente_em = coalesce(chegou_cliente_em, now())
    where id = p_pedido_id;
    return true;
  end if;

  return false;
end;
$$;

revoke all on function public.ligfood_registrar_etapa_entrega(bigint,text) from public;
revoke all on function public.ligfood_registrar_etapa_entrega(bigint,text) from anon;
grant execute on function public.ligfood_registrar_etapa_entrega(bigint,text) to authenticated;
-- FIM — REGISTRAR CHEGADAS


-- INÍCIO — CONFIRMAR SAÍDA DO ENTREGADOR SEM DEPENDER DO STATUS DE PREPARAÇÃO
-- A atribuição do Master e o aceite do entregador liberam o fluxo.
-- O entregador só confirma a saída depois de registrar a chegada ao restaurante.
create or replace function public.ligfood_confirmar_saida_entrega(
  p_pedido_id bigint
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_entregador_id bigint;
  v_status text;
  v_etapa text;
begin
  if auth.uid() is null then
    return false;
  end if;

  select e.id into v_entregador_id
  from public.entregadores e
  where e.auth_user_id = auth.uid()
    and e.ativo = true
  limit 1;

  if v_entregador_id is null then
    return false;
  end if;

  select p.status, p.etapa_entrega
    into v_status, v_etapa
  from public.pedidos p
  where p.id = p_pedido_id
    and p.entregador_id = v_entregador_id
    and p.status_aceite_entregador = 'accepted'
  for update;

  if not found
     or v_status not in ('pending','received','preparing')
     or v_etapa <> 'chegou_restaurante' then
    return false;
  end if;

  update public.pedidos
  set status = 'out_for_delivery'
  where id = p_pedido_id
    and entregador_id = v_entregador_id
    and status in ('pending','received','preparing');

  return found;
end;
$$;

revoke all on function public.ligfood_confirmar_saida_entrega(bigint) from public;
revoke all on function public.ligfood_confirmar_saida_entrega(bigint) from anon;
grant execute on function public.ligfood_confirmar_saida_entrega(bigint) to authenticated;
-- FIM — CONFIRMAR SAÍDA INDEPENDENTE DO PREPARO

-- INÍCIO — VALIDAR OS QUATRO ÚLTIMOS DÍGITOS DO TELEFONE
-- A comparação acontece no banco. O entregador nunca recebe o telefone.
create or replace function public.ligfood_confirmar_entrega_por_telefone(
  p_pedido_id bigint,
  p_ultimos_digitos text
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_entregador_id bigint;
  v_telefone text;
begin
  if auth.uid() is null
     or p_ultimos_digitos is null
     or p_ultimos_digitos !~ '^[0-9]{4}$' then
    return false;
  end if;

  select e.id into v_entregador_id
  from public.entregadores e
  where e.auth_user_id = auth.uid()
    and e.ativo = true
  limit 1;

  if v_entregador_id is null then
    return false;
  end if;

  select c.telefone into v_telefone
  from public.pedidos p
  join public.clientes c on c.id = p.cliente_id
  where p.id = p_pedido_id
    and p.entregador_id = v_entregador_id
    and p.status = 'out_for_delivery'
    and p.etapa_entrega = 'chegou_cliente'
  for update of p;

  if not found or v_telefone is null then
    return false;
  end if;

  if right(regexp_replace(v_telefone, '[^0-9]', '', 'g'), 4) <> p_ultimos_digitos then
    return false;
  end if;

  update public.pedidos
  set status = 'delivered'
  where id = p_pedido_id
    and entregador_id = v_entregador_id
    and status = 'out_for_delivery';

  return found;
end;
$$;

revoke all on function public.ligfood_confirmar_entrega_por_telefone(bigint,text) from public;
revoke all on function public.ligfood_confirmar_entrega_por_telefone(bigint,text) from anon;
grant execute on function public.ligfood_confirmar_entrega_por_telefone(bigint,text) to authenticated;
-- FIM — VALIDAR CÓDIGO


-- INÍCIO — DISPONIBILIZAR ETAPA AO CLIENTE NA CONSULTA DOS PEDIDOS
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
        'etapa_entrega', p.etapa_entrega,
        'criado_em', p.criado_em,
        'total', p.total,
        'restaurante', r.nome,
        'nome_cliente', p.nome_cliente,
        'telefone_cliente', p.telefone_cliente,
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
-- FIM — CONSULTA DO CLIENTE

-- =========================================================
-- FIM — FLUXO DE ENTREGA LIGFOOD
-- =========================================================


-- =========================================================
-- INÍCIO — CÓDIGO ALEATÓRIO DE RETIRADA (4 DÍGITOS)
-- O mesmo código fica visível no Master e no painel do entregador.
-- É apenas para conferência presencial; não substitui o código
-- final do telefone usado para confirmar a entrega ao cliente.
-- =========================================================
alter table public.pedidos
  add column if not exists codigo_retirada text;

create or replace function public.ligfood_gerar_codigo_retirada()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.codigo_retirada is null or new.codigo_retirada !~ '^[0-9]{4}$' then
    new.codigo_retirada := lpad((floor(random() * 9000)::integer + 1000)::text, 4, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists ligfood_codigo_retirada_antes_insert on public.pedidos;
create trigger ligfood_codigo_retirada_antes_insert
before insert on public.pedidos
for each row
execute function public.ligfood_gerar_codigo_retirada();

-- Pedidos antigos também recebem um código, uma única vez.
update public.pedidos
set codigo_retirada = lpad((floor(random() * 9000)::integer + 1000)::text, 4, '0')
where codigo_retirada is null or codigo_retirada !~ '^[0-9]{4}$';

comment on column public.pedidos.codigo_retirada is
  'Código aleatório de quatro dígitos para conferência presencial entre restaurante e entregador.';
-- FIM — CÓDIGO ALEATÓRIO DE RETIRADA
