-- =========================================================
-- LIGFOOD — TABELA DE DISPOSITIVOS PARA NOTIFICAÇÕES PUSH
-- Execute este SQL uma única vez no Supabase SQL Editor.
-- =========================================================

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop policy if exists "Master pode consultar seus dispositivos push" on public.push_subscriptions;
create policy "Master pode consultar seus dispositivos push"
on public.push_subscriptions
for select
to authenticated
using (
  user_id = auth.uid()
  and exists (
    select 1
    from public.admin_users
    where admin_users.user_id = auth.uid()
  )
);

drop policy if exists "Master pode cadastrar seus dispositivos push" on public.push_subscriptions;
create policy "Master pode cadastrar seus dispositivos push"
on public.push_subscriptions
for insert
to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.admin_users
    where admin_users.user_id = auth.uid()
  )
);

drop policy if exists "Master pode atualizar seus dispositivos push" on public.push_subscriptions;
create policy "Master pode atualizar seus dispositivos push"
on public.push_subscriptions
for update
to authenticated
using (
  user_id = auth.uid()
  and exists (
    select 1
    from public.admin_users
    where admin_users.user_id = auth.uid()
  )
)
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.admin_users
    where admin_users.user_id = auth.uid()
  )
);

drop policy if exists "Master pode remover seus dispositivos push" on public.push_subscriptions;
create policy "Master pode remover seus dispositivos push"
on public.push_subscriptions
for delete
to authenticated
using (
  user_id = auth.uid()
  and exists (
    select 1
    from public.admin_users
    where admin_users.user_id = auth.uid()
  )
);

-- =========================================================
-- FIM — TABELA DE NOTIFICAÇÕES PUSH LIGFOOD
-- =========================================================
