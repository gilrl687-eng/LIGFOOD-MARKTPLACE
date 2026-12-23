-- LIGFOOD | Emite evento interno quando uma entrega é aceita.
-- O endpoint atual ignora esse tipo de evento; o handler de agrupamento será integrado
-- na branch antes de qualquer implantação. Não altera o fluxo de aceite existente.

begin;

create or replace function public.ligfood_notificar_aceite_para_agrupamento()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, vault, net
as $function$
declare
  v_secret text;
  v_request bigint;
begin
  if new.status = 'accepted'
     and new.aceito_em is not null
     and new.entregador_id is not null
     and (
       tg_op = 'INSERT'
       or old.status is distinct from new.status
       or old.aceito_em is distinct from new.aceito_em
     ) then
    select decrypted_secret into v_secret
    from vault.decrypted_secrets
    where name = 'ligfood_webhook_entregador_secret';

    if v_secret is null then
      raise warning 'Evento de aceite para agrupamento não enviado: segredo não encontrado.';
      return new;
    end if;

    select net.http_post(
      url := 'https://qhqueokgdvcsasnkasma.supabase.co/functions/v1/ligfood-distribuicao-automatica',
      body := jsonb_build_object(
        'schema','public',
        'table','entregas',
        'type',tg_op,
        'record',jsonb_build_object(
          'id',new.id,
          'pedido_id',new.pedido_id,
          'entregador_id',new.entregador_id,
          'status',new.status,
          'aceito_em',new.aceito_em
        )
      ),
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'x-ligfood-webhook-secret',v_secret
      ),
      timeout_milliseconds := 5000
    ) into v_request;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_ligfood_notificar_aceite_para_agrupamento on public.entregas;

create trigger trg_ligfood_notificar_aceite_para_agrupamento
after insert or update of status, aceito_em on public.entregas
for each row
execute function public.ligfood_notificar_aceite_para_agrupamento();

revoke all on function public.ligfood_notificar_aceite_para_agrupamento() from public, anon, authenticated;

commit;
