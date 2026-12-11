-- =========================================================
-- LIGFOOD — BLOQUEIO DE ATRIBUIÇÃO E ACEITE OFFLINE
-- Executar UMA VEZ no Supabase > SQL Editor > New query.
--
-- Regras:
-- 1) Master só atribui novos pedidos a entregadores ativos e ONLINE.
-- 2) Entregador OFFLINE não consegue aceitar uma oferta.
-- 3) Entregador com entrega aceita em andamento não consegue ficar OFFLINE.
-- 4) A validação é feita no banco, não depende apenas da tela.
-- =========================================================

-- INÍCIO — VALIDAR ATRIBUIÇÃO E ACEITE
create or replace function public.ligfood_validar_entregador_online_no_pedido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ativo boolean;
  v_disponivel boolean;
  v_precisa_validar boolean := false;
begin
  if new.entregador_id is null then
    return new;
  end if;

  -- Validar quando o Master atribui/troca o entregador
  -- ou quando o entregador tenta aceitar a oferta.
  if tg_op = 'INSERT' then
    v_precisa_validar := true;
  elsif old.entregador_id is distinct from new.entregador_id then
    v_precisa_validar := true;
  elsif new.status_aceite_entregador = 'accepted'
        and old.status_aceite_entregador is distinct from new.status_aceite_entregador then
    v_precisa_validar := true;
  end if;

  if not v_precisa_validar then
    return new;
  end if;

  -- O bloqueio da linha evita corrida entre atribuição/aceite e mudança para OFFLINE.
  select e.ativo, e.disponivel
    into v_ativo, v_disponivel
  from public.entregadores e
  where e.id = new.entregador_id
  for update;

  if not found or v_ativo is distinct from true then
    raise exception 'Atribuição bloqueada: entregador não encontrado ou inativo.';
  end if;

  if v_disponivel is distinct from true then
    raise exception 'Ação bloqueada: o entregador está OFFLINE. Fique ONLINE para receber ou aceitar entregas.';
  end if;

  return new;
end;
$$;

drop trigger if exists ligfood_validar_entregador_online_pedido on public.pedidos;
create trigger ligfood_validar_entregador_online_pedido
before insert or update of entregador_id, status_aceite_entregador
on public.pedidos
for each row
execute function public.ligfood_validar_entregador_online_no_pedido();
-- FIM — VALIDAR ATRIBUIÇÃO E ACEITE


-- INÍCIO — IMPEDIR OFFLINE COM ENTREGA ACEITA EM ANDAMENTO
create or replace function public.ligfood_impedir_offline_com_entrega_ativa()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.disponivel is distinct from new.disponivel
     and new.disponivel = false
     and exists (
       select 1
       from public.pedidos p
       where p.entregador_id = new.id
         and p.status_aceite_entregador = 'accepted'
         and lower(coalesce(p.status, '')) not in ('delivered', 'cancelled')
     ) then
    raise exception 'Você tem uma entrega aceita em andamento. Conclua essa entrega antes de ficar OFFLINE.';
  end if;

  return new;
end;
$$;

drop trigger if exists ligfood_impedir_offline_com_entrega_ativa on public.entregadores;
create trigger ligfood_impedir_offline_com_entrega_ativa
before update of disponivel
on public.entregadores
for each row
execute function public.ligfood_impedir_offline_com_entrega_ativa();
-- FIM — IMPEDIR OFFLINE COM ENTREGA ATIVA

-- =========================================================
-- FIM — PROTEÇÕES DE DISPONIBILIDADE LIGFOOD
-- =========================================================
