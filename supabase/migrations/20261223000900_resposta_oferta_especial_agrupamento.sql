-- LIGFOOD | Aceite/recusa da oferta especial pelo entregador.
-- A atribuição excepcional só ocorre dentro desta RPC, vinculada a uma oferta
-- aprovada pelo Master e ainda válida. A distribuição normal não é alterada.

begin;

-- Mantém o adicional de agrupamento separado da base e dos bônus normais.
alter table public.pedidos
  add column if not exists adicional_agrupamento_entregador numeric(10,2) not null default 0;

alter table public.pedidos
  drop constraint if exists pedidos_adicional_agrupamento_entregador_nao_negativo;

alter table public.pedidos
  add constraint pedidos_adicional_agrupamento_entregador_nao_negativo
  check (adicional_agrupamento_entregador >= 0);

comment on column public.pedidos.adicional_agrupamento_entregador is
  'Adicional de remuneração da segunda entrega agrupada, definido pelo Master; separado da base e dos bônus.';

create or replace function public.ligfood_preparar_bonus_entregador_pedido()
returns trigger
language plpgsql
security definer
set search_path = 'pg_catalog', 'public'
as $function$
declare
  v_bonus record;
  v_snapshot private.ligfood_avaliacoes_agrupamento%rowtype;
  v_base numeric;
  v_adicional numeric;
  v_oferta_agrupamento boolean := false;
begin
  if tg_op = 'INSERT' then
    new.valor_entregador_base := coalesce(new.valor_entregador, 0);
  elsif new.entregador_id is not distinct from old.entregador_id then
    return new;
  end if;

  v_oferta_agrupamento :=
    nullif(current_setting('ligfood.oferta_agrupamento_id', true), '') is not null;

  -- Fora do aceite especial, qualquer nova atribuição volta ao pagamento normal.
  if tg_op = 'UPDATE' and not v_oferta_agrupamento then
    new.adicional_agrupamento_entregador := 0;
  end if;

  v_base := coalesce(new.valor_entregador_base, new.valor_entregador, 0);
  v_adicional := coalesce(new.adicional_agrupamento_entregador, 0);

  if new.entregador_id is null then
    new.valor_entregador := v_base;
    new.adicional_agrupamento_entregador := 0;
    new.bonus_promocao_entregador := 0;
    new.bonus_sob_demanda_entregador := 0;
    new.bonus_sob_demanda_inicio_snapshot := null;
    new.bonus_sob_demanda_fim_snapshot := null;
    new.bonus_entregador_snapshot_em := null;
    return new;
  end if;

  -- Se o segundo pedido voltou à distribuição normal após rejeição/recusa/
  -- expiração, reutiliza o snapshot original em cada nova tentativa automática.
  -- Assim, o fim da janela de bônus durante a análise não altera o pagamento
  -- que já estava calculado antes da oferta de agrupamento.
  if tg_op = 'UPDATE' and not v_oferta_agrupamento then
    select a.* into v_snapshot
    from private.ligfood_avaliacoes_agrupamento a
    where a.pedido_b_id = new.id
      and a.status in ('rejeitado_master','expirado')
      and a.snapshot_remuneracao_em is not null
    order by a.snapshot_remuneracao_em desc, a.id desc
    limit 1;

    if found then
      new.valor_entregador_base := coalesce(
        v_snapshot.valor_entregador_base_original,
        v_base
      );
      new.adicional_agrupamento_entregador := 0;
      new.bonus_promocao_entregador := coalesce(v_snapshot.bonus_promocao_original, 0);
      new.bonus_sob_demanda_entregador := coalesce(v_snapshot.bonus_sob_demanda_original, 0);
      new.bonus_sob_demanda_inicio_snapshot := v_snapshot.bonus_sob_demanda_inicio_original;
      new.bonus_sob_demanda_fim_snapshot := v_snapshot.bonus_sob_demanda_fim_original;
      new.bonus_entregador_snapshot_em := v_snapshot.bonus_entregador_snapshot_original_em;
      new.valor_entregador := round(
        new.valor_entregador_base
        + new.bonus_promocao_entregador
        + new.bonus_sob_demanda_entregador, 2
      );
      return new;
    end if;
  end if;

  select * into v_bonus
  from public.ligfood_calcular_bonus_entregador(now());

  new.bonus_promocao_entregador := coalesce(v_bonus.bonus_promocao, 0);
  new.bonus_sob_demanda_entregador := coalesce(v_bonus.bonus_sob_demanda, 0);
  new.bonus_sob_demanda_inicio_snapshot := v_bonus.sob_demanda_inicio;
  new.bonus_sob_demanda_fim_snapshot := v_bonus.sob_demanda_fim;
  new.bonus_entregador_snapshot_em := now();

  -- No segundo pedido agrupado, o valor escolhido pelo Master é a
  -- remuneração desta entrega (não um acréscimo à tarifa normal dela).
  -- A remuneração da primeira entrega permanece separada e intacta.
  new.valor_entregador := round(
    case
      when v_adicional > 0 then v_adicional
      else v_base
    end
    + new.bonus_promocao_entregador
    + new.bonus_sob_demanda_entregador, 2
  );

  return new;
end;
$function$;

create or replace function public.ligfood_validar_entregador_online()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_ativo boolean;
  v_disponivel boolean;
  v_oferta_id bigint;
  v_oferta_valida boolean := false;
begin
  if new.entregador_id is not null
     and (tg_op = 'INSERT' or old.entregador_id is distinct from new.entregador_id) then

    if tg_op = 'UPDATE' then
      v_oferta_id := nullif(current_setting('ligfood.oferta_agrupamento_id', true), '')::bigint;

      if v_oferta_id is not null then
        select exists (
          select 1
          from private.ligfood_ofertas_agrupamento o
          join private.ligfood_avaliacoes_agrupamento a on a.id = o.avaliacao_id
          join public.pedidos pa on pa.id = a.pedido_a_id
          where o.id = v_oferta_id
            and o.pedido_id = new.id
            and o.entregador_id = new.entregador_id
            and exists (
              select 1
              from public.entregadores autenticado
              where autenticado.id = o.entregador_id
                and autenticado.auth_user_id = auth.uid()
                and autenticado.ativo is true
            )
            and o.status = 'pendente'
            and o.expira_em > now()
            and a.status = 'aprovado_master'
            and pa.entregador_id = new.entregador_id
            and pa.status_aceite_entregador = 'accepted'
        ) into v_oferta_valida;
      end if;
    end if;

    if not v_oferta_valida then
      select ativo, disponivel
        into v_ativo, v_disponivel
      from public.entregadores
      where id = new.entregador_id
      for update;

      if not found or v_ativo is distinct from true then
        raise exception 'Atribuição bloqueada: entregador não encontrado ou inativo.';
      end if;

      if v_disponivel is distinct from true then
        raise exception 'Atribuição bloqueada: entregador está OFFLINE.';
      end if;
    else
      select ativo into v_ativo
      from public.entregadores
      where id = new.entregador_id
      for update;

      if not found or v_ativo is distinct from true then
        raise exception 'Oferta agrupada bloqueada: entregador inativo.';
      end if;
    end if;
  end if;

  return new;
end;
$function$;

create or replace function public.ligfood_entregador_responder_oferta_agrupamento(
  p_oferta_id bigint,
  p_aceitar boolean
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  v_entregador_id bigint;
  v_oferta private.ligfood_ofertas_agrupamento%rowtype;
  v_avaliacao private.ligfood_avaliacoes_agrupamento%rowtype;
  v_pedido_a public.pedidos%rowtype;
  v_pedido_b public.pedidos%rowtype;
  v_entrega_a public.entregas%rowtype;
  v_entrega_b public.entregas%rowtype;
  v_percurso_a bigint;
  v_percurso_b bigint;
  v_vinculo_b bigint;
  v_total_a integer;
  v_total_b integer;
  v_novo_vinculo bigint;
  v_expirou boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Faça login para responder à oferta.';
  end if;

  if p_aceitar is null then
    raise exception 'Informe se deseja aceitar ou recusar a oferta.';
  end if;

  select e.id into v_entregador_id
  from public.entregadores e
  where e.auth_user_id = auth.uid()
    and e.ativo is true
  for update;

  if not found then
    raise exception 'Entregador não encontrado ou inativo.';
  end if;

  select * into v_oferta
  from private.ligfood_ofertas_agrupamento
  where id = p_oferta_id
  for update;

  if not found or v_oferta.entregador_id <> v_entregador_id then
    raise exception 'Oferta não encontrada para este entregador.';
  end if;

  if v_oferta.status <> 'pendente' then
    raise exception 'Esta oferta já foi respondida ou encerrada.';
  end if;

  select * into v_avaliacao
  from private.ligfood_avaliacoes_agrupamento
  where id = v_oferta.avaliacao_id
  for update;

  if not found or v_avaliacao.status <> 'aprovado_master'
     or v_avaliacao.oferta_entregador_id <> v_oferta.id then
    raise exception 'A aprovação do Master não está mais válida.';
  end if;

  if v_oferta.expira_em <= now() then
    v_expirou := true;
    update private.ligfood_ofertas_agrupamento
    set status = 'expirada',
        respondida_em = now(),
        motivo_encerramento = 'prazo_da_oferta_expirado'
    where id = v_oferta.id;

    -- A mudança de status da avaliação aciona o gatilho de retomada
    -- da distribuição normal para o segundo pedido.
    update private.ligfood_avaliacoes_agrupamento
    set status = 'expirado',
        resposta_entregador_em = now(),
        motivo_decisao = 'Oferta especial expirou sem resposta do entregador.'
    where id = v_avaliacao.id
      and status = 'aprovado_master';

    return jsonb_build_object(
      'oferta_id', v_oferta.id,
      'status', 'expirada',
      'distribuicao_normal_reiniciada', true
    );
  end if;

  if not p_aceitar then
    update private.ligfood_ofertas_agrupamento
    set status = 'recusada',
        respondida_em = now(),
        motivo_encerramento = 'recusada_pelo_entregador'
    where id = v_oferta.id;

    update private.ligfood_avaliacoes_agrupamento
    set status = 'expirado',
        resposta_entregador_em = now(),
        motivo_decisao = 'Oferta especial recusada pelo entregador.'
    where id = v_avaliacao.id
      and status = 'aprovado_master';

    return jsonb_build_object(
      'oferta_id', v_oferta.id,
      'status', 'recusada',
      'distribuicao_normal_reiniciada', true
    );
  end if;

  select * into v_pedido_a
  from public.pedidos
  where id = v_avaliacao.pedido_a_id
  for update;

  select * into v_pedido_b
  from public.pedidos
  where id = v_oferta.pedido_id
  for update;

  select * into v_entrega_a
  from public.entregas
  where id = v_avaliacao.entrega_a_id
  for update;

  if v_pedido_a.id is null or v_pedido_b.id is null
     or v_pedido_a.entregador_id is distinct from v_entregador_id
     or v_pedido_a.status_aceite_entregador is distinct from 'accepted'
     or v_pedido_a.status in ('out_for_delivery','delivered','cancelled')
     or v_pedido_a.saiu_para_entrega_em is not null
     or v_pedido_a.chegou_cliente_em is not null
     or v_pedido_a.entregue_em is not null
     or lower(coalesce(v_pedido_a.etapa_entrega,'')) in ('saiu_para_entrega','chegou_cliente','entregue')
     or v_pedido_b.status is distinct from 'received'
     or v_pedido_b.saiu_para_entrega_em is not null
     or v_pedido_b.chegou_cliente_em is not null
     or v_pedido_b.entregue_em is not null
     or v_pedido_b.entregador_id is not null
     or coalesce(v_pedido_b.status_aceite_entregador,'pending') not in ('pending','') then
    raise exception 'Um dos pedidos mudou de estado. A oferta não pode ser aceita.';
  end if;

  if v_pedido_a.restaurante_id is distinct from v_pedido_b.restaurante_id then
    raise exception 'Os dois pedidos não pertencem ao mesmo restaurante.';
  end if;

  if v_entrega_a.id is null
     or v_entrega_a.status is distinct from 'accepted'
     or v_entrega_a.entregador_id is distinct from v_entregador_id
     or v_entrega_a.aceito_em is null
     or v_entrega_a.retirado_em is not null
     or v_entrega_a.retirada_confirmada_em is not null
     or v_entrega_a.entregue_em is not null then
    raise exception 'A primeira entrega já avançou e não pode mais receber agrupamento.';
  end if;

  -- Trava o vínculo e o percurso originais para impedir duas inclusões
  -- simultâneas no mesmo percurso.
  select pr.id
    into v_percurso_a
  from private.ligfood_percursos_entregas pe
  join private.ligfood_percursos pr on pr.id = pe.percurso_id
  where pe.entrega_id = v_entrega_a.id
    and pe.entregador_id = v_entregador_id
    and pe.fim_em is null
    and pr.status = 'aberto'
    and pr.tipo = 'individual'
  for update of pe, pr;

  if v_percurso_a is null then
    raise exception 'O percurso original não está individual e aberto.';
  end if;

  select count(*) into v_total_a
  from private.ligfood_percursos_entregas pe
  where pe.percurso_id = v_percurso_a and pe.fim_em is null;

  if v_total_a <> 1 then
    raise exception 'O percurso original já possui outra entrega ativa.';
  end if;

  -- Autoriza apenas esta atribuição, vinculada à oferta travada acima.
  perform set_config('ligfood.oferta_agrupamento_id', v_oferta.id::text, true);

  -- O adicional da segunda entrega fica em coluna separada.
  -- A base original nunca é substituída pelo valor escolhido pelo Master.
  update public.pedidos
  set entregador_id = v_entregador_id,
      status_aceite_entregador = 'accepted',
      adicional_agrupamento_entregador = v_oferta.valor_adicional_entregador
  where id = v_pedido_b.id;

  select * into v_entrega_b
  from public.entregas
  where pedido_id = v_pedido_b.id
  for update;

  if v_entrega_b.id is null
     or v_entrega_b.entregador_id is distinct from v_entregador_id
     or v_entrega_b.status not in ('assigned','accepted')
     or v_entrega_b.status_pagamento is distinct from 'pendente' then
    raise exception 'Não foi possível preparar a segunda entrega com segurança.';
  end if;

  if v_entrega_b.status <> 'accepted' or v_entrega_b.aceito_em is null then
    update public.entregas
    set status = 'accepted',
        aceito_em = now()
    where id = v_entrega_b.id
    returning * into v_entrega_b;
  end if;

  -- O gatilho de percurso cria um percurso individual temporário para B.
  -- Ele é fechado e sua entrega é movida atomicamente para o percurso A.
  select pr.id, pe.id
    into v_percurso_b, v_vinculo_b
  from private.ligfood_percursos_entregas pe
  join private.ligfood_percursos pr on pr.id = pe.percurso_id
  where pe.entrega_id = v_entrega_b.id
    and pe.entregador_id = v_entregador_id
    and pe.fim_em is null
    and pr.status = 'aberto'
    and pr.tipo = 'individual'
  for update of pe, pr;

  if v_percurso_b is null or v_percurso_b = v_percurso_a then
    raise exception 'Não foi possível localizar o percurso individual temporário da segunda entrega.';
  end if;

  select count(*) into v_total_b
  from private.ligfood_percursos_entregas pe
  where pe.percurso_id = v_percurso_b and pe.fim_em is null;

  if v_total_b <> 1 then
    raise exception 'O percurso temporário da segunda entrega está inconsistente.';
  end if;

  perform private.ligfood_fechar_vinculo_percurso(v_vinculo_b, 'grouped', now());

  update private.ligfood_percursos
  set tipo = 'agrupada'
  where id = v_percurso_a and status = 'aberto';

  insert into private.ligfood_percursos_entregas (
    percurso_id, entrega_id, pedido_id, entregador_id, inicio_em
  ) values (
    v_percurso_a, v_entrega_b.id, v_pedido_b.id,
    v_entregador_id, coalesce(v_entrega_b.aceito_em, now())
  )
  returning id into v_novo_vinculo;

  update private.ligfood_ofertas_agrupamento
  set status = 'aceita',
      respondida_em = now(),
      motivo_encerramento = null
  where id = v_oferta.id;

  update private.ligfood_avaliacoes_agrupamento
  set entrega_b_id = v_entrega_b.id,
      resposta_entregador_em = now(),
      motivo_decisao = 'Oferta aceita; segunda entrega incluída no percurso existente.'
  where id = v_avaliacao.id;

  return jsonb_build_object(
    'oferta_id', v_oferta.id,
    'status', 'aceita',
    'percurso_id', v_percurso_a,
    'entrega_id', v_entrega_b.id,
    'valor_adicional_entregador', v_oferta.valor_adicional_entregador,
    'valor_total_segunda_entrega', v_entrega_b.valor_entrega
  );
end;
$function$;

revoke all on function public.ligfood_entregador_responder_oferta_agrupamento(bigint, boolean)
from public, anon;
grant execute on function public.ligfood_entregador_responder_oferta_agrupamento(bigint, boolean)
to authenticated;

commit;
