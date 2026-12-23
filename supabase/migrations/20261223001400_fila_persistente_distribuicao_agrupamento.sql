-- LIGFOOD | Fila persistente para retomada e avaliação após eventos de agrupamento.
-- A transação de negócio apenas registra o trabalho; o worker envia e verifica
-- a resposta do webhook, repetindo falhas sem prender o pedido nem perder o evento.

begin;

create table if not exists private.ligfood_fila_distribuicao_agrupamento (
  id bigserial primary key,
  tipo_evento text not null check (tipo_evento in ('retomar_pedido','buscar_pendentes')),
  pedido_id bigint not null,
  payload jsonb not null,
  status text not null default 'aguardando'
    check (status in ('aguardando','aguardando_resposta','concluido','falhou')),
  tentativas integer not null default 0 check (tentativas >= 0),
  request_id bigint,
  requisicao_em timestamptz,
  proxima_tentativa_em timestamptz not null default now(),
  ultimo_erro text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists ligfood_fila_agrupamento_pendente_idx
  on private.ligfood_fila_distribuicao_agrupamento (proxima_tentativa_em, criado_em)
  where status in ('aguardando','aguardando_resposta');

create unique index if not exists ligfood_fila_agrupamento_evento_ativo_uidx
  on private.ligfood_fila_distribuicao_agrupamento (tipo_evento, pedido_id)
  where status in ('aguardando','aguardando_resposta');

comment on table private.ligfood_fila_distribuicao_agrupamento is
  'Outbox persistente dos eventos de distribuição relacionados ao agrupamento; permite verificar resposta e repetir falhas.';

revoke all on private.ligfood_fila_distribuicao_agrupamento from public, anon, authenticated;

-- Mantém a assinatura usada pelos gatilhos anteriores, mas não depende mais
-- de uma chamada HTTP dentro da transação de rejeição/recusa/expiração.
create or replace function public.ligfood_chamar_distribuicao_agrupamento(
  p_pedido_id bigint,
  p_evento text,
  p_status_aceite text default null,
  p_entregador_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_tipo text;
  v_payload jsonb;
begin
  if p_pedido_id is null or p_evento not in ('INSERT','UPDATE') then
    raise exception 'Parâmetros inválidos para acionar distribuição do agrupamento.';
  end if;

  if p_status_aceite = 'accepted' and coalesce(p_entregador_id,0) > 0 then
    v_tipo := 'buscar_pendentes';
  else
    v_tipo := 'retomar_pedido';
  end if;

  v_payload := jsonb_build_object(
    'schema','public',
    'table','pedidos',
    'type',p_evento,
    'record',jsonb_strip_nulls(jsonb_build_object(
      'id',p_pedido_id,
      'status','received',
      'status_aceite_entregador',p_status_aceite,
      'entregador_id',p_entregador_id
    ))
  );

  insert into private.ligfood_fila_distribuicao_agrupamento
    (tipo_evento,pedido_id,payload)
  values
    (v_tipo,p_pedido_id,v_payload)
  on conflict (tipo_evento,pedido_id)
    where status in ('aguardando','aguardando_resposta')
  do nothing;
end;
$function$;

revoke all on function public.ligfood_chamar_distribuicao_agrupamento(bigint,text,text,bigint)
from public, anon, authenticated;

-- Worker executado pelo pg_cron. O resultado do pg_net é consultado antes
-- de concluir a tarefa; HTTP 4xx/5xx, timeout e ausência prolongada de resposta
-- geram nova tentativa com espera progressiva.
create or replace function public.ligfood_processar_fila_distribuicao_agrupamento()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private, vault, net
as $function$
declare
  v_secret text;
  v_url text;
  v_item record;
  v_request_id bigint;
  v_processados integer := 0;
  v_status_code integer;
  v_error text;
begin
  if to_regclass('net._http_response') is null
     or to_regclass('vault.decrypted_secrets') is null then
    return 0;
  end if;

  select
    max(decrypted_secret) filter (where name = 'ligfood_webhook_entregador_secret'),
    max(decrypted_secret) filter (where name = 'ligfood_distribuicao_automatica_url')
  into v_secret, v_url
  from vault.decrypted_secrets
  where name in ('ligfood_webhook_entregador_secret','ligfood_distribuicao_automatica_url');

  if nullif(v_secret,'') is null or nullif(v_url,'') is null then
    return 0;
  end if;

  -- Primeiro resolve requisições já enviadas.
  for v_item in
    select q.id, q.request_id, q.tentativas, q.requisicao_em,
           r.status_code, r.error_msg, r.id as resposta_id
    from private.ligfood_fila_distribuicao_agrupamento q
    left join net._http_response r on r.id = q.request_id
    where q.status = 'aguardando_resposta'
      and (
        r.id is not null
        or q.requisicao_em < now() - interval '3 minutes'
      )
    order by q.requisicao_em
    limit 50
    for update of q skip locked
  loop
    if v_item.resposta_id is not null
       and v_item.status_code between 200 and 299
       and v_item.error_msg is null then
      update private.ligfood_fila_distribuicao_agrupamento
         set status = 'concluido',
             request_id = null,
             ultimo_erro = null,
             atualizado_em = now()
       where id = v_item.id;
    else
      v_error := coalesce(v_item.error_msg,
        case when v_item.resposta_id is null
          then 'Webhook sem resposta após 3 minutos.'
          else 'Webhook respondeu com HTTP ' || coalesce(v_item.status_code::text,'sem status') || '.'
        end);
      update private.ligfood_fila_distribuicao_agrupamento
         set status = case when tentativas >= 8 then 'falhou' else 'aguardando' end,
             request_id = null,
             requisicao_em = null,
             proxima_tentativa_em = now() + make_interval(mins => least(30, greatest(1, tentativas * 2))),
             ultimo_erro = left(v_error,1000),
             atualizado_em = now()
       where id = v_item.id;
    end if;
    v_processados := v_processados + 1;
  end loop;

  -- Envia eventos novos ou em nova tentativa. O bloqueio evita dois workers
  -- despacharem o mesmo evento simultaneamente.
  for v_item in
    select id, payload, tentativas
    from private.ligfood_fila_distribuicao_agrupamento
    where status = 'aguardando'
      and proxima_tentativa_em <= now()
      and tentativas < 8
    order by proxima_tentativa_em, criado_em
    limit 20
    for update skip locked
  loop
    begin
      v_request_id := net.http_post(
        url := v_url,
        body := v_item.payload,
        headers := jsonb_build_object(
          'Content-Type','application/json',
          'x-ligfood-webhook-secret',v_secret
        ),
        timeout_milliseconds := 10000
      );

      update private.ligfood_fila_distribuicao_agrupamento
         set status = 'aguardando_resposta',
             tentativas = tentativas + 1,
             request_id = v_request_id,
             requisicao_em = now(),
             atualizado_em = now(),
             ultimo_erro = null
       where id = v_item.id;
    exception when others then
      update private.ligfood_fila_distribuicao_agrupamento
         set tentativas = tentativas + 1,
             status = case when tentativas + 1 >= 8 then 'falhou' else 'aguardando' end,
             proxima_tentativa_em = now() + make_interval(mins => least(30, greatest(1, (tentativas + 1) * 2))),
             ultimo_erro = left(sqlerrm,1000),
             atualizado_em = now()
       where id = v_item.id;
    end;
    v_processados := v_processados + 1;
  end loop;

  return v_processados;
end;
$function$;

revoke all on function public.ligfood_processar_fila_distribuicao_agrupamento()
from public, anon, authenticated;
grant execute on function public.ligfood_processar_fila_distribuicao_agrupamento()
to service_role;

do $schedule$
begin
  if to_regclass('cron.job') is null then
    raise warning 'pg_cron não está instalado; configure o worker da fila antes dos testes.';
    return;
  end if;

  if not exists (
    select 1 from cron.job
    where jobname = 'ligfood-processar-fila-agrupamento'
  ) then
    perform cron.schedule(
      'ligfood-processar-fila-agrupamento',
      '* * * * *',
      'select public.ligfood_processar_fila_distribuicao_agrupamento();'
    );
  end if;
end;
$schedule$;

commit;
