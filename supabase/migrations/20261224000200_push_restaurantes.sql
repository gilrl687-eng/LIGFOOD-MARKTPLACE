-- Assinaturas Web Push independentes para restaurantes parceiros.
create table if not exists public.push_subscriptions_restaurantes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  restaurante_id bigint not null references public.restaurantes(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_restaurantes_restaurante_idx
  on public.push_subscriptions_restaurantes (restaurante_id);

create index if not exists push_subscriptions_restaurantes_user_idx
  on public.push_subscriptions_restaurantes (user_id);

alter table public.push_subscriptions_restaurantes enable row level security;

drop policy if exists "Parceiro consulta seu proprio push" on public.push_subscriptions_restaurantes;
create policy "Parceiro consulta seu proprio push"
on public.push_subscriptions_restaurantes for select to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.restaurante_usuarios ru
    where ru.user_id = (select auth.uid())
      and ru.restaurante_id = push_subscriptions_restaurantes.restaurante_id
  )
);

drop policy if exists "Parceiro cadastra seu proprio push" on public.push_subscriptions_restaurantes;
create policy "Parceiro cadastra seu proprio push"
on public.push_subscriptions_restaurantes for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.restaurante_usuarios ru
    where ru.user_id = (select auth.uid())
      and ru.restaurante_id = push_subscriptions_restaurantes.restaurante_id
  )
);

drop policy if exists "Parceiro atualiza seu proprio push" on public.push_subscriptions_restaurantes;
create policy "Parceiro atualiza seu proprio push"
on public.push_subscriptions_restaurantes for update to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.restaurante_usuarios ru
    where ru.user_id = (select auth.uid())
      and ru.restaurante_id = push_subscriptions_restaurantes.restaurante_id
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.restaurante_usuarios ru
    where ru.user_id = (select auth.uid())
      and ru.restaurante_id = push_subscriptions_restaurantes.restaurante_id
  )
);

drop policy if exists "Parceiro remove seu proprio push" on public.push_subscriptions_restaurantes;
create policy "Parceiro remove seu proprio push"
on public.push_subscriptions_restaurantes for delete to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.restaurante_usuarios ru
    where ru.user_id = (select auth.uid())
      and ru.restaurante_id = push_subscriptions_restaurantes.restaurante_id
  )
);

grant select, insert, update, delete on public.push_subscriptions_restaurantes to authenticated;
