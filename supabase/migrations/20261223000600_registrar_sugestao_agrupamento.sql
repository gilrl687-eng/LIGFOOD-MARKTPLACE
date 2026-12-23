-- LIGFOOD | Persiste uma sugestão calculada pela Edge Function.
-- Chamável apenas pelo service_role. A regra permanece desabilitada por padrão.
-- A função não atribui o segundo pedido nem interrompe a distribuição normal.

begin;

create or replace function public.ligfood_registrar_sugestao_agrupamento(
  p_pedido_a_id bigint,
  p_pedido_b_id bigint,
  p_entregador_id bigint,
  p_distancia_clientes_km numeric,
  p_distancia_base_a_km numeric,
  p_distancia_base_b_km numeric,
  p_desvio_a_depois_b_km numeric,
  p_tempo_extra_a_depois_b_min numeric,
  p_desvio_b_depois_a_km numeric,
  p_tempo_extra_b_depois_a_min numeric,
  p_ordem_sugerida text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  v_a public.pedidos%rowtype;
  v_b public.pedidos%rowtype;
  v_entrega_a public.entregas%rowtype;
  v_entrega_b public.entregas%rowtype;
  v_regra private.ligfood_regras_agrupamento%rowtype;
  v_apto boolean;
  v_motivos text[] := array[]::text[];
  v_id bigint;
  v_enderecos_validados integer;
  v_pedidos_ativos integer;
  v_valor_entregador_original numeric(10,2);
  v_valor_entregador_base_original numeric(10,2);
  v_bonus_promocao_original numeric(10,2);
  v_bonus_sob_demanda_original numeric(10,2);
  v_bonus_sob_demanda_inicio_original time;
  v_bonus_sob_demanda_fim_original time;
  v_bonus_entregador_snapshot_original_em timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Acesso restrito ao serviço interno do LIGFOOD.';
  end if;

  if p_pedido_a_id is null or p_pedido_b_id is null
     or p_pedido_a_id = p_pedido_b_id
     or p_entregador_id is null
     or p_ordem_sugerida is null
     or p_ordem_sugerida not in ('A_DEPOIS_B','B_DEPOIS_A')
     or p_distancia_clientes_km is null or p_distancia_clientes_km < 0
     or p_distancia_base_a_km is null or p_distancia_base_a_km <= 0
     or p_distancia_base_b_km is null or p_distancia_base_b_km <= 0
     or p_desvio_a_depois_b_km is null or p_desvio_a_depois_b_km < 0
     or p_tempo_extra_a_depois_b_min is null or p_tempo_extra_a_depois_b_min < 0
     or p_desvio_b_depois_a_km is null or p_desvio_b_depois_a_km < 0
     or p_tempo_extra_b_depois_a_min is null or p_tempo_extra_b_depois_a_min < 0 then
    raise exception 'Dados de rota inválidos para avaliar agrupamento.';
  end if;

  select * into v_regra
  from private.ligfood_regras_agrupamento
  where id = 1;

  if not found or v_regra.habilitado is not true then
    return jsonb_build_object('criado',false,'motivo','agrupamento_desabilitado');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(least(p_pedido_a_id,p_pedido_b_id)::text || ':' || greatest(p_pedido_a_id,p_pedido_b_id)::text, 0));

  select * into v_a from public.pedidos where id=p_pedido_a_id for update;
  select * into v_b from public.pedidos where id=p_pedido_b_id for update;

  if v_a.id is null or v_b.id is null then
    return jsonb_build_object('criado',false,'motivo','pedido_nao_encontrado');
  end if;

  -- Captura a remuneração antes de qualquer liberação da oferta automática.
  -- A liberação pode zerar os bônus correntes no trigger de atribuição.
  v_valor_entregador_original := coalesce(v_b.valor_entregador, 0);
  v_valor_entregador_base_original := coalesce(v_b.valor_entregador_base, v_b.valor_entregador, 0);
  v_bonus_promocao_original := coalesce(v_b.bonus_promocao_entregador, 0);
  v_bonus_sob_demanda_original := coalesce(v_b.bonus_sob_demanda_entregador, 0);
  v_bonus_sob_demanda_inicio_original := v_b.bonus_sob_demanda_inicio_snapshot;
  v_bonus_sob_demanda_fim_original := v_b.bonus_sob_demanda_fim_snapshot;
  v_bonus_entregador_snapshot_original_em := v_b.bonus_entregador_snapshot_em;

  select * into v_entrega_a
  from public.entregas
  where pedido_id=v_a.id and entregador_id=p_entregador_id
  order by criado_em desc limit 1 for update;

  if v_a.restaurante_id is distinct from v_b.restaurante_id then
    v_motivos := array_append(v_motivos,'restaurantes_diferentes');
  end if;
  if v_a.entregador_id is distinct from p_entregador_id
     or v_a.status_aceite_entregador is distinct from 'accepted'
     or v_entrega_a.id is null
     or v_entrega_a.status is distinct from 'accepted'
     or v_entrega_a.aceito_em is null then
    v_motivos := array_append(v_motivos,'primeira_entrega_nao_aceita_pelo_entregador');
  end if;
  if v_b.status is distinct from 'received'
     or coalesce(v_b.status_aceite_entregador,'pending') not in ('pending','')
     or (
       v_b.entregador_id is not null
       and not exists (
         select 1 from public.ligfood_ofertas_entrega o
         where o.pedido_id = v_b.id
           and o.entregador_id = v_b.entregador_id
           and o.tipo_distribuicao = 'automatica'
           and o.resultado = 'pendente'
           and o.expira_em > now()
       )
     ) then
    v_motivos := array_append(v_motivos,'segunda_entrega_nao_esta_pendente');
  end if;

  -- Oferta manual nunca é retirada automaticamente para agrupamento.
  if exists (
    select 1 from public.ligfood_ofertas_entrega o
    where o.pedido_id = v_b.id
      and o.tipo_distribuicao = 'manual'
      and o.resultado = 'pendente'
      and o.expira_em > now()
  ) then
    v_motivos := array_append(v_motivos,'segunda_entrega_com_oferta_manual_pendente');
  end if;
  -- A primeira entrega só pode receber uma segunda enquanto ainda está
  -- no ciclo de retirada no restaurante. Não sugerir agrupamento depois
  -- que o pedido já avançou para a etapa de saída/rota do cliente.
  if v_a.status not in ('received','preparing','ready')
     or v_a.saiu_para_entrega_em is not null
     or v_a.chegou_cliente_em is not null
     or v_a.entregue_em is not null
     or lower(coalesce(v_a.etapa_entrega,'')) in ('saiu_para_entrega','chegou_cliente','entregue')
     or v_b.status in ('cancelled','delivered') then
    v_motivos := array_append(v_motivos,'pedido_fora_da_janela_segura_de_agrupamento');
  end if;
  if exists (
    select 1 from public.entregas e
    where e.pedido_id in (v_a.id,v_b.id)
      and (e.retirado_em is not null or e.retirada_confirmada_em is not null or e.entregue_em is not null)
  ) then
    v_motivos := array_append(v_motivos,'entrega_ja_saiu_para_retirada');
  end if;
  select count(*) into v_enderecos_validados
  from public.cliente_enderecos c
  where c.validado_em is not null
    and c.latitude is not null and c.longitude is not null
    and (
      (c.id = v_a.endereco_id and c.cliente_id = v_a.cliente_id)
      or
      (c.id = v_b.endereco_id and c.cliente_id = v_b.cliente_id)
    );
  if v_a.endereco_id is null or v_b.endereco_id is null
     or v_enderecos_validados <> 2 then
    v_motivos := array_append(v_motivos,'coordenadas_cliente_nao_validadas_ou_endereco_nao_pertence_ao_cliente');
  end if;
  if not exists (
    select 1 from public.restaurantes r
    where r.id=v_a.restaurante_id
      and r.localizacao_validada_em is not null
      and r.latitude is not null and r.longitude is not null
  ) then
    v_motivos := array_append(v_motivos,'coordenadas_restaurante_nao_validadas');
  end if;

  if not exists (
    select 1
    from private.ligfood_percursos_entregas pe
    join private.ligfood_percursos pr on pr.id = pe.percurso_id
    where pe.entrega_id = v_entrega_a.id
      and pe.entregador_id = p_entregador_id
      and pe.fim_em is null
      and pr.status = 'aberto'
      and pr.tipo = 'individual'
      and (
        select count(*) from private.ligfood_percursos_entregas active_link
        where active_link.percurso_id = pr.id and active_link.fim_em is null
      ) = 1
  ) then
    v_motivos := array_append(v_motivos,'percurso_da_primeira_entrega_nao_esta_individual_e_aberto');
  end if;

  select count(*) into v_pedidos_ativos
  from public.pedidos p
  where p.entregador_id = p_entregador_id
    and p.status_aceite_entregador in ('pending','accepted')
    and p.status not in ('cancelled','delivered');
  if v_pedidos_ativos <> 1 then
    v_motivos := array_append(v_motivos,'entregador_possui_mais_de_um_pedido_ativo_ou_primeiro_pedido_ausente');
  end if;

  if p_distancia_clientes_km > v_regra.max_distancia_clientes_km
     or p_desvio_a_depois_b_km > v_regra.max_desvio_adicional_km
     or p_desvio_b_depois_a_km > v_regra.max_desvio_adicional_km
     or p_tempo_extra_a_depois_b_min > v_regra.max_tempo_adicional_minutos
     or p_tempo_extra_b_depois_a_min > v_regra.max_tempo_adicional_minutos then
    v_motivos := array_append(v_motivos,'fora_dos_limites_de_rota');
  end if;

  v_apto := cardinality(v_motivos)=0;

  -- Não reapresenta imediatamente ao Master uma combinação já rejeitada
  -- ou expirada. Assim a distribuição normal retomada não entra em ciclo.
  if exists (
    select 1 from private.ligfood_avaliacoes_agrupamento x
    where x.pedido_a_id = v_a.id
      and x.pedido_b_id = v_b.id
      and x.status in ('rejeitado_master','expirado')
  ) then
    return jsonb_build_object('criado',false,'motivo','combinacao_ja_decidida_nao_reapresentar');
  end if;

  if exists (
    select 1 from private.ligfood_avaliacoes_agrupamento x
    where x.status in ('aguardando_master','aprovado_master')
      and (x.pedido_a_id in (v_a.id,v_b.id) or x.pedido_b_id in (v_a.id,v_b.id))
      and x.expira_em > now()
  ) then
    return jsonb_build_object('criado',false,'motivo','pedido_ja_tem_avaliacao_ativa');
  end if;

  -- Se o segundo pedido já recebeu oferta automática comum, encerra-a
  -- com histórico antes de reservar o pedido para o Master. Os locks dos dois
  -- pedidos impedem que o aceite comum concorra com esta transação.
  if v_apto then
    update public.ligfood_ofertas_entrega
       set resultado = 'cancelada',
           respondida_em = now(),
           motivo_encerramento = 'Oferta automática retirada: pedido reservado para avaliação de agrupamento.'
     where pedido_id = v_b.id
       and tipo_distribuicao = 'automatica'
       and resultado = 'pendente'
       and expira_em > now();

    if v_b.entregador_id is not null then
      -- O pedido tinha apenas uma oferta automática ainda não aceita.
      -- Registra a liberação antes de limpar a atribuição e mantém a entrega
      -- anterior como released pelos gatilhos já existentes.
      select * into v_entrega_b
      from public.entregas e
      where e.pedido_id = v_b.id
        and e.entregador_id = v_b.entregador_id
      order by e.atribuido_em desc
      limit 1
      for update;

      if not found
         or v_entrega_b.status is null
         or v_entrega_b.status not in ('assigned','released')
         or v_entrega_b.status_pagamento is distinct from 'pendente'
         or v_entrega_b.aceito_em is not null
         or v_entrega_b.retirado_em is not null
         or v_entrega_b.retirada_confirmada_em is not null
         or v_entrega_b.entregue_em is not null then
        raise exception 'A oferta automática anterior não está em estado seguro para liberação.';
      end if;

      insert into public.entregas_atribuicoes_historico (
        pedido_id, entrega_id, entregador_anterior_id, entregador_novo_id,
        acao, motivo, status_entrega_anterior, atribuido_em_anterior,
        aceito_em_anterior, chegou_restaurante_em_anterior, realizado_por
      ) values (
        v_b.id, v_entrega_b.id, v_b.entregador_id, null,
        'liberacao',
        'Oferta automática retirada: pedido reservado para avaliação de agrupamento.',
        v_entrega_b.status, v_entrega_b.atribuido_em,
        v_entrega_b.aceito_em, v_entrega_b.chegou_restaurante_em, null
      );

      perform set_config('ligfood.transferencia_entregador_pedido', v_b.id::text, true);
      update public.pedidos
         set entregador_id = null,
             status_aceite_entregador = 'pending',
             resposta_entregador_em = null
       where id = v_b.id
         and entregador_id = v_b.entregador_id
         and status_aceite_entregador = 'pending';
      if not found then
        raise exception 'Não foi possível retirar a atribuição da oferta automática pendente.';
      end if;
    end if;
  end if;

  insert into private.ligfood_avaliacoes_agrupamento (
    pedido_a_id,pedido_b_id,entrega_a_id,restaurante_id,entregador_id,
    provedor_rota,perfil_rota,distancia_clientes_km,distancia_base_a_km,
    distancia_base_b_km,desvio_a_depois_b_km,tempo_extra_a_depois_b_min,
    desvio_b_depois_a_km,tempo_extra_b_depois_a_min,ordem_sugerida,
    apto_tecnico,status,motivo_decisao,avaliado_em,expira_em,
    valor_entregador_original,valor_entregador_base_original,
    bonus_promocao_original,bonus_sob_demanda_original,
    bonus_sob_demanda_inicio_original,bonus_sob_demanda_fim_original,
    bonus_entregador_snapshot_original_em,snapshot_remuneracao_em
  ) values (
    v_a.id,v_b.id,v_entrega_a.id,v_a.restaurante_id,p_entregador_id,
    'valhalla','motorcycle',p_distancia_clientes_km,p_distancia_base_a_km,
    p_distancia_base_b_km,p_desvio_a_depois_b_km,p_tempo_extra_a_depois_b_min,
    p_desvio_b_depois_a_km,p_tempo_extra_b_depois_a_min,p_ordem_sugerida,
    v_apto,'aguardando_master',
    case when v_apto then null else array_to_string(v_motivos,',') end,
    now(),now()+interval '10 minutes',
    v_valor_entregador_original,
    v_valor_entregador_base_original,
    v_bonus_promocao_original,
    v_bonus_sob_demanda_original,
    v_bonus_sob_demanda_inicio_original,
    v_bonus_sob_demanda_fim_original,
    v_bonus_entregador_snapshot_original_em,
    now()
  ) returning id into v_id;

  return jsonb_build_object(
    'criado',true,
    'avaliacao_id',v_id,
    'apto_tecnico',v_apto,
    'motivos',to_jsonb(v_motivos)
  );
end;
$function$;

revoke all on function public.ligfood_registrar_sugestao_agrupamento(
  bigint,bigint,bigint,numeric,numeric,numeric,numeric,numeric,numeric,numeric,text
) from public, anon, authenticated;
grant execute on function public.ligfood_registrar_sugestao_agrupamento(
  bigint,bigint,bigint,numeric,numeric,numeric,numeric,numeric,numeric,numeric,text
) to service_role;

commit;
