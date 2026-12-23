-- LIGFOOD | Expiração automática de avaliações e ofertas especiais de agrupamento.
-- Executada pelo pg_cron a cada minuto. A alteração do status da avaliação
-- aciona o gatilho que devolve o segundo pedido à distribuição normal.
-- Não ativa a regra de agrupamento.

begin;

create or replace function public.ligfood_expirar_agrupamentos()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_expirados integer := 0;
  v_atualizados integer := 0;
begin
  -- Primeiro encerra ofertas especiais vencidas.
  update private.ligfood_ofertas_agrupamento o
     set status = 'expirada',
         respondida_em = coalesce(o.respondida_em, now()),
         motivo_encerramento = coalesce(o.motivo_encerramento, 'prazo_da_oferta_expirado')
   where o.status = 'pendente'
     and o.expira_em <= now();

  get diagnostics v_atualizados = row_count;
  v_expirados := v_expirados + v_atualizados;

  -- Expira avaliações aguardando Master cujo prazo acabou.
  update private.ligfood_avaliacoes_agrupamento a
     set status = 'expirado',
         motivo_decisao = coalesce(a.motivo_decisao, 'Prazo de decisão do Master expirou.')
   where a.status = 'aguardando_master'
     and a.expira_em <= now();

  get diagnostics v_atualizados = row_count;
  v_expirados := v_expirados + v_atualizados;

  -- Expira avaliações aprovadas cuja oferta não recebeu resposta.
  -- O trigger de retomada normal é acionado pela mudança de status.
  update private.ligfood_avaliacoes_agrupamento a
     set status = 'expirado',
         resposta_entregador_em = coalesce(a.resposta_entregador_em, now()),
         motivo_decisao = coalesce(a.motivo_decisao, 'Oferta especial expirou sem resposta do entregador.')
   where a.status = 'aprovado_master'
     and a.oferta_expira_em <= now()
     and exists (
       select 1
       from private.ligfood_ofertas_agrupamento o
       where o.id = a.oferta_entregador_id
         and o.status = 'expirada'
     );

  get diagnostics v_atualizados = row_count;
  v_expirados := v_expirados + v_atualizados;

  return v_expirados;
end;
$function$;

revoke all on function public.ligfood_expirar_agrupamentos()
from public, anon, authenticated;
grant execute on function public.ligfood_expirar_agrupamentos()
to service_role;

do $schedule$
begin
  -- Alguns ambientes isolados de teste ainda não têm pg_cron instalado.
  -- Não falha a migração nesses ambientes; a expiração automática só será
  -- considerada habilitada depois que o agendador estiver disponível.
  if to_regclass('cron.job') is null then
    raise warning 'pg_cron não está instalado neste ambiente; configure o agendador antes dos testes de expiração automática.';
    return;
  end if;

  if not exists (
    select 1 from cron.job
    where jobname = 'ligfood-expirar-agrupamentos'
  ) then
    perform cron.schedule(
      'ligfood-expirar-agrupamentos',
      '* * * * *',
      'select public.ligfood_expirar_agrupamentos();'
    );
  end if;
end;
$schedule$;

commit;
