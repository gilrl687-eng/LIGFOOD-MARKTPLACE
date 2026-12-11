-- LIGFOOD — notificações push exclusivas dos entregadores
-- Execute este arquivo no SQL Editor do Supabase do projeto GFOOD-DELIVERY.

create table if not exists public.push_subscriptions_entregadores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entregador_id bigint not null references public.entregadores(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subs_entregadores_user
  on public.push_subscriptions_entregadores(user_id);
create index if not exists idx_push_subs_entregadores_entregador
  on public.push_subscriptions_entregadores(entregador_id);

alter table public.push_subscriptions_entregadores enable row level security;

drop policy if exists "Entregador gerencia seus próprios dispositivos push"
  on public.push_subscriptions_entregadores;

create policy "Entregador gerencia seus próprios dispositivos push"
on public.push_subscriptions_entregadores
for all
to authenticated
using (
  user_id = auth.uid()
  and exists (
    select 1
    from public.entregadores e
    where e.id = push_subscriptions_entregadores.entregador_id
      and e.auth_user_id = auth.uid()
      and e.ativo = true
  )
)
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.entregadores e
    where e.id = push_subscriptions_entregadores.entregador_id
      and e.auth_user_id = auth.uid()
      and e.ativo = true
  )
);
