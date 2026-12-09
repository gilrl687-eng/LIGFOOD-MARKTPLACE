-- =========================================================
-- LIGFOOD — LOCALIZAÇÃO AO VIVO DOS ENTREGADORES
-- Execute UMA VEZ no Supabase > SQL Editor > New query.
-- O entregador só compartilha a posição enquanto estiver online.
-- O Master pode consultar posições; outros entregadores não.
-- =========================================================

-- INÍCIO — TABELA DE LOCALIZAÇÃO
create table if not exists public.localizacoes_entregadores (
  entregador_id bigint primary key
    references public.entregadores(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  precisao_metros double precision,
  direcao_graus double precision,
  velocidade_m_s double precision,
  online boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_localizacoes_entregadores_atualizado
  on public.localizacoes_entregadores (atualizado_em desc);

alter table public.localizacoes_entregadores enable row level security;

revoke all on public.localizacoes_entregadores from anon;
grant select, insert, update on public.localizacoes_entregadores to authenticated;

-- FIM — TABELA DE LOCALIZAÇÃO


-- INÍCIO — POLÍTICAS DE ACESSO
drop policy if exists "Entregador consulta sua propria localizacao"
  on public.localizacoes_entregadores;
create policy "Entregador consulta sua propria localizacao"
on public.localizacoes_entregadores
for select to authenticated
using (
  exists (
    select 1
    from public.entregadores e
    where e.id = localizacoes_entregadores.entregador_id
      and e.auth_user_id = auth.uid()
      and e.ativo = true
  )
);

drop policy if exists "Master consulta localizacoes"
  on public.localizacoes_entregadores;
create policy "Master consulta localizacoes"
on public.localizacoes_entregadores
for select to authenticated
using (
  exists (
    select 1
    from public.admin_users a
    where a.user_id = auth.uid()
  )
);

drop policy if exists "Entregador registra sua propria localizacao"
  on public.localizacoes_entregadores;
create policy "Entregador registra sua propria localizacao"
on public.localizacoes_entregadores
for insert to authenticated
with check (
  online = true
  and exists (
    select 1
    from public.entregadores e
    where e.id = localizacoes_entregadores.entregador_id
      and e.auth_user_id = auth.uid()
      and e.ativo = true
  )
);

drop policy if exists "Entregador atualiza sua propria localizacao"
  on public.localizacoes_entregadores;
create policy "Entregador atualiza sua propria localizacao"
on public.localizacoes_entregadores
for update to authenticated
using (
  exists (
    select 1
    from public.entregadores e
    where e.id = localizacoes_entregadores.entregador_id
      and e.auth_user_id = auth.uid()
      and e.ativo = true
  )
)
with check (
  exists (
    select 1
    from public.entregadores e
    where e.id = localizacoes_entregadores.entregador_id
      and e.auth_user_id = auth.uid()
      and e.ativo = true
  )
);

-- FIM — POLÍTICAS DE ACESSO


-- INÍCIO — FUNÇÃO PARA ENCERRAR O COMPARTILHAMENTO
-- O próprio entregador pode marcar sua localização como offline.
create or replace function public.ligfood_encerrar_localizacao_entregador()
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_entregador_id bigint;
begin
  if auth.uid() is null then
    return false;
  end if;

  select e.id into v_entregador_id
  from public.entregadores e
  where e.auth_user_id = auth.uid()
  limit 1;

  if v_entregador_id is null then
    return false;
  end if;

  update public.localizacoes_entregadores
  set online = false,
      atualizado_em = now()
  where entregador_id = v_entregador_id;

  return true;
end;
$$;

revoke all on function public.ligfood_encerrar_localizacao_entregador() from public;
revoke all on function public.ligfood_encerrar_localizacao_entregador() from anon;
grant execute on function public.ligfood_encerrar_localizacao_entregador() to authenticated;
-- FIM — FUNÇÃO PARA ENCERRAR O COMPARTILHAMENTO


comment on table public.localizacoes_entregadores is
  'Última posição compartilhada pelo entregador enquanto online. Posições antigas ficam marcadas como offline.';
