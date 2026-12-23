-- LIGFOOD | Mantém segundo pedido em espera enquanto há avaliação/oferta agrupada.
-- Também aciona a busca de pedidos pendentes quando o primeiro pedido é aceito.
-- A distribuição automática normal continua responsável pelos casos sem agrupamento.

begin;

create or replace function public.ligfood_preparar_proxima_oferta_automatica(p_pedido_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = 'pg_catalog', 'public', 'private'
as $function$
declare
  v_pedido public.pedidos%rowtype;
  v_oferta public.ligfood_ofertas_entrega%rowtype;
  v_entrega public.entregas%rowtype;
begin
  select * into v_pedido from public.pedidos where id = p_pedido_id for update;
  if not found then
    return jsonb_build_object('bloqueado', true, 'motivo', 'Pedido não encontrado.');
  end if;

  -- Somente avaliação tecnicamente apta e ainda aguardando Master,
  -- ou oferta especial ainda pendente, bloqueiam a distribuição comum.
  if exists (
    select 1
    from private.ligfood_avaliacoes_agrupamento a
    left join private.ligfood_ofertas_agrupamento o
      on o.id = a.oferta_entregador_id
    where a.pedido_b_id = p_pedido_id
      and a.apto_tecnico is true
      and a.expira_em > now()
      and (
        a.status = 'aguardando_master'
        or (a.status = 'aprovado_master' and o.status = 'pendente' and o.expira_em > now())
      )
  ) then
    return jsonb_build_object('bloqueado', true, 'motivo', 'Segundo pedido reservado para avaliação/oferta de agrupamento.');
  end if;

  if v_pedido.status <> 'received'
     or v_pedido.status in ('cancelled','delivered')
     or v_pedido.saiu_para_entrega_em is not null
     or v_pedido.chegou_cliente_em is not null
     or v_pedido.entregue_em is not null
     or lower(coalesce(v_pedido.etapa_entrega,'')) not in ('aguardando_entregador','') then
    return jsonb_build_object('bloqueado', true, 'motivo', 'Pedido fora da etapa inicial de distribuição.');
  end if;

  if exists (
    select 1 from public.ligfood_ofertas_entrega o
    where o.pedido_id = p_pedido_id and o.tipo_distribuicao = 'manual' and o.resultado = 'pendente'
  ) then
    return jsonb_build_object('bloqueado', true, 'motivo', 'Existe oferta manual aguardando resposta do entregador.');
  end if;

  if v_pedido.entregador_id is null then
    select * into v_oferta from public.ligfood_ofertas_entrega o
    where o.pedido_id = p_pedido_id and o.resultado = 'pendente'
    order by o.enviada_em desc, o.id desc limit 1 for update;
    if found and v_oferta.expira_em > now() then
      return jsonb_build_object('bloqueado', true, 'motivo', 'Já existe uma oferta aguardando resposta.');
    elsif found then
      update public.ligfood_ofertas_entrega
         set resultado = 'expirada', respondida_em = now(),
             motivo_encerramento = 'Oferta vencida antes do próximo ciclo automático.'
       where id = v_oferta.id and resultado = 'pendente';
      return jsonb_build_object('bloqueado', true, 'motivo', 'Oferta expirada; novo ciclo será acionado.');
    end if;
    if v_pedido.status_aceite_entregador = 'declined' then
      update public.pedidos set status_aceite_entregador = 'pending', resposta_entregador_em = null
       where id = p_pedido_id;
    end if;
    return jsonb_build_object('bloqueado', false, 'motivo', 'Pedido disponível para seleção automática.');
  end if;

  select * into v_oferta from public.ligfood_ofertas_entrega o
   where o.pedido_id = p_pedido_id
     and o.entregador_id = v_pedido.entregador_id
     and o.tipo_distribuicao = 'automatica'
   order by o.enviada_em desc, o.id desc limit 1 for update;

  if not found or not (
    v_oferta.resultado in ('recusada','expirada','cancelada')
    or (v_oferta.resultado = 'pendente' and v_oferta.expira_em <= now())
    or v_pedido.status_aceite_entregador = 'declined'
  ) then
    return jsonb_build_object('bloqueado', true, 'motivo', 'A oferta atual ainda está válida ou já foi aceita.');
  end if;

  if v_oferta.resultado = 'pendente' then
    update public.ligfood_ofertas_entrega set resultado='expirada', respondida_em=now()
     where id=v_oferta.id and resultado='pendente';
  end if;

  select * into v_entrega from public.entregas
   where pedido_id=p_pedido_id and entregador_id=v_pedido.entregador_id
   order by atribuido_em desc limit 1 for update;

  insert into public.entregas_atribuicoes_historico (
    pedido_id, entrega_id, entregador_anterior_id, entregador_novo_id,
    acao, motivo, status_entrega_anterior, atribuido_em_anterior,
    aceito_em_anterior, chegou_restaurante_em_anterior, realizado_por
  ) values (
    p_pedido_id, v_entrega.id, v_pedido.entregador_id, null,
    'liberacao',
    case when v_oferta.resultado='recusada' or v_pedido.status_aceite_entregador='declined'
      then 'Entregador recusou a oferta automática; pedido retornou à fila.'
      else 'Oferta automática expirou sem resposta; pedido retornou à fila.' end,
    v_entrega.status, v_entrega.atribuido_em, v_entrega.aceito_em,
    v_entrega.chegou_restaurante_em, null
  );

  perform set_config('ligfood.transferencia_entregador_pedido', p_pedido_id::text, true);
  update public.pedidos
     set entregador_id=null, status_aceite_entregador='pending', resposta_entregador_em=null
   where id=p_pedido_id and entregador_id=v_pedido.entregador_id;

  return jsonb_build_object('bloqueado', false, 'motivo', 'Oferta anterior encerrada; pedido liberado para novo candidato.');
end;
$function$;

-- Endpoint específico para o evento de aceite; preserva integralmente
-- o webhook original usado pela distribuição normal.
-- Endpoint de distribuição configurado por ambiente. Nunca reutiliza URL fixa
-- herdada do projeto principal, evitando que uma branch de teste chame produção.
create or replace function public.ligfood_chamar_distribuicao_agrupamento(
  p_pedido_id bigint,
  p_evento text,
  p_status_aceite text default null,
  p_entregador_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = 'pg_catalog', 'public', 'vault', 'net'
as $function$
declare
  v_secret text;
  v_url text;
  v_request bigint;
begin
  if p_pedido_id is null or p_evento not in ('INSERT','UPDATE') then
    raise exception 'Parâmetros inválidos para acionar distribuição do agrupamento.';
  end if;

  select
    max(decrypted_secret) filter (where name = 'ligfood_webhook_entregador_secret'),
    max(decrypted_secret) filter (where name = 'ligfood_distribuicao_automatica_url')
  into v_secret, v_url
  from vault.decrypted_secrets
  where name in ('ligfood_webhook_entregador_secret','ligfood_distribuicao_automatica_url');

  if v_secret is null or v_url is null then
    -- Não confirma rejeição/expiração deixando o segundo pedido preso.
    -- A transação deve falhar e permitir nova tentativa após configurar o webhook.
    raise exception 'Distribuição de teste não configurada: faltam URL e/ou segredo próprios no Vault deste ambiente.';
  end if;

  select net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'schema','public',
      'table','pedidos',
      'type',p_evento,
      'record',jsonb_strip_nulls(jsonb_build_object(
        'id',p_pedido_id,
        'status','received',
        'status_aceite_entregador',p_status_aceite,
        'entregador_id',p_entregador_id
      ))
    ),
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-ligfood-webhook-secret',v_secret
    ),
    timeout_milliseconds := 5000
  ) into v_request;
end;
$function$;

revoke all on function public.ligfood_chamar_distribuicao_agrupamento(bigint,text,text,bigint)
from public, anon, authenticated;

create or replace function public.ligfood_chamar_busca_agrupamento_apos_aceite(pedido_id bigint)
returns void
language plpgsql
security definer
set search_path = 'pg_catalog', 'public', 'vault', 'net'
as $function$
declare
  v_status text;
  v_entregador_id bigint;
  v_aceite text;
begin
  select status, entregador_id, status_aceite_entregador
    into v_status, v_entregador_id, v_aceite
  from public.pedidos where id = pedido_id;

  if v_status is distinct from 'received'
     or v_entregador_id is null
     or v_aceite is distinct from 'accepted' then
    return;
  end if;

  perform public.ligfood_chamar_distribuicao_agrupamento(
    pedido_id, 'UPDATE', v_aceite, v_entregador_id
  );
end;
$function$;

create or replace function public.ligfood_acionar_busca_agrupamento_apos_aceite()
returns trigger
language plpgsql
security definer
set search_path = 'pg_catalog', 'public'
as $function$
begin
  -- O aceite da segunda entrega agrupada não pode iniciar uma nova busca
  -- por uma terceira entrega para o mesmo entregador.
  if nullif(current_setting('ligfood.oferta_agrupamento_id', true), '') is not null then
    return new;
  end if;

  if new.status_aceite_entregador = 'accepted'
     and old.status_aceite_entregador is distinct from 'accepted'
     and new.entregador_id is not null
     and new.status = 'received' then
    perform public.ligfood_chamar_busca_agrupamento_apos_aceite(new.id);
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_ligfood_agrupamento_apos_aceite on public.pedidos;
create trigger trg_ligfood_agrupamento_apos_aceite
after update of status_aceite_entregador on public.pedidos
for each row execute function public.ligfood_acionar_busca_agrupamento_apos_aceite();

revoke all on function public.ligfood_acionar_busca_agrupamento_apos_aceite() from public, anon, authenticated;

commit;
