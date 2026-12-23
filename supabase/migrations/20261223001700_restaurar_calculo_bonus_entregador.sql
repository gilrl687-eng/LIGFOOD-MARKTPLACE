-- Restaura a função de cálculo de bônus exigida pelo gatilho financeiro.
-- Escopo: banco GPS de testes. Não habilita agrupamento.

create table if not exists public.ligfood_bonus_entregador_config (
  id smallint primary key default 1 check (id = 1),
  promocao_ativa boolean not null default false,
  promocao_valor numeric not null default 0 check (promocao_valor >= 0),
  sob_demanda_ativa boolean not null default false,
  sob_demanda_valor numeric not null default 0 check (sob_demanda_valor >= 0),
  sob_demanda_inicio time without time zone,
  sob_demanda_fim time without time zone,
  fuso_horario text not null default 'America/Sao_Paulo',
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);

alter table public.ligfood_bonus_entregador_config enable row level security;

insert into public.ligfood_bonus_entregador_config (id)
values (1)
on conflict (id) do nothing;

create or replace function public.ligfood_calcular_bonus_entregador(
  p_momento timestamptz default now()
)
returns table (
  bonus_promocao numeric,
  bonus_sob_demanda numeric,
  sob_demanda_inicio time without time zone,
  sob_demanda_fim time without time zone
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_cfg public.ligfood_bonus_entregador_config%rowtype;
  v_hora_local time without time zone;
  v_bonus_promocao numeric := 0;
  v_bonus_demanda numeric := 0;
begin
  select * into v_cfg
  from public.ligfood_bonus_entregador_config
  where id = 1;

  if not found then
    return query select 0::numeric, 0::numeric, null::time, null::time;
    return;
  end if;

  v_hora_local := (p_momento at time zone v_cfg.fuso_horario)::time;

  if v_cfg.promocao_ativa then
    v_bonus_promocao := greatest(coalesce(v_cfg.promocao_valor, 0), 0);
  end if;

  if v_cfg.sob_demanda_ativa
     and v_cfg.sob_demanda_inicio is not null
     and v_cfg.sob_demanda_fim is not null then
    if v_cfg.sob_demanda_inicio < v_cfg.sob_demanda_fim then
      if v_hora_local >= v_cfg.sob_demanda_inicio
         and v_hora_local < v_cfg.sob_demanda_fim then
        v_bonus_demanda := greatest(coalesce(v_cfg.sob_demanda_valor, 0), 0);
      end if;
    else
      if v_hora_local >= v_cfg.sob_demanda_inicio
         or v_hora_local < v_cfg.sob_demanda_fim then
        v_bonus_demanda := greatest(coalesce(v_cfg.sob_demanda_valor, 0), 0);
      end if;
    end if;
  end if;

  return query
  select
    round(v_bonus_promocao, 2),
    round(v_bonus_demanda, 2),
    case when v_bonus_demanda > 0 then v_cfg.sob_demanda_inicio else null end,
    case when v_bonus_demanda > 0 then v_cfg.sob_demanda_fim else null end;
end;
$function$;

revoke all on function public.ligfood_calcular_bonus_entregador(timestamptz) from public;
revoke all on function public.ligfood_calcular_bonus_entregador(timestamptz) from anon, authenticated;
grant execute on function public.ligfood_calcular_bonus_entregador(timestamptz) to postgres, service_role;
