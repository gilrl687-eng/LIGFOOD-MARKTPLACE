-- LIGFOOD | Discrimina a remuneração do entregador no registro da entrega.
-- O total continua em entregas.valor_entrega.
-- A taxa do cliente (entregas.valor_taxa_cliente) não é alterada.
-- Registros antigos sem decomposição confiável preservam o total como base legada.

begin;

alter table public.entregas
  add column if not exists valor_base_entregador numeric(10,2) not null default 0,
  add column if not exists valor_adicional_agrupamento numeric(10,2) not null default 0,
  add column if not exists bonus_promocional_entregador numeric(10,2) not null default 0,
  add column if not exists bonus_sob_demanda_entregador numeric(10,2) not null default 0;

-- Para entregas já existentes, não inventamos uma divisão histórica:
-- preservamos o total registrado como base legada e deixamos os demais
-- componentes em zero. Novas atribuições receberão a decomposição exata.
update public.entregas
   set valor_base_entregador = coalesce(valor_entrega, 0)
 where coalesce(valor_base_entregador, 0) = 0
   and coalesce(valor_adicional_agrupamento, 0) = 0
   and coalesce(bonus_promocional_entregador, 0) = 0
   and coalesce(bonus_sob_demanda_entregador, 0)
       = 0
   and coalesce(valor_entrega, 0) > 0;

alter table public.entregas
  drop constraint if exists entregas_valores_remuneracao_nao_negativos;

alter table public.entregas
  add constraint entregas_valores_remuneracao_nao_negativos
  check (
    valor_base_entregador >= 0
    and valor_adicional_agrupamento >= 0
    and bonus_promocional_entregador >= 0
    and bonus_sob_demanda_entregador >= 0
  );

comment on column public.entregas.valor_base_entregador is
  'Parcela de remuneração-base efetivamente paga nesta entrega. Na segunda entrega agrupada, fica zero porque o adicional substitui a base normal.';
comment on column public.entregas.valor_adicional_agrupamento is
  'Remuneração específica da segunda entrega agrupada, escolhida pelo Master. Não é taxa cobrada do cliente.';
comment on column public.entregas.bonus_promocional_entregador is
  'Parcela de bônus promocional incluída na remuneração desta entrega.';
comment on column public.entregas.bonus_sob_demanda_entregador is
  'Parcela de bônus por demanda incluída na remuneração desta entrega.';
comment on column public.entregas.valor_entrega is
  'Total da remuneração do entregador nesta entrega: base efetiva + adicional de agrupamento + bônus promocional + bônus por demanda. Não representa a taxa do cliente.';

create or replace function public.ligfood_criar_lancamento_entregador_automatico()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_transferencia_autorizada boolean := false;
  v_entrega public.entregas%rowtype;
  v_base_efetiva numeric(10,2);
  v_adicional numeric(10,2);
  v_bonus_promocional numeric(10,2);
  v_bonus_demanda numeric(10,2);
begin
  if tg_op = 'UPDATE'
     and new.entregador_id is not distinct from old.entregador_id then
    return new;
  end if;

  v_transferencia_autorizada :=
    current_setting('ligfood.transferencia_entregador_pedido', true) = new.id::text;

  v_adicional := coalesce(new.adicional_agrupamento_entregador, 0);
  v_bonus_promocional := coalesce(new.bonus_promocao_entregador, 0);
  v_bonus_demanda := coalesce(new.bonus_sob_demanda_entregador, 0);

  -- O adicional substitui a base normal na segunda entrega agrupada.
  -- Bônus permanecem parcelas independentes.
  v_base_efetiva := case
    when v_adicional > 0 then 0
    else coalesce(new.valor_entregador_base, new.valor_entregador, 0)
  end;

  if new.entregador_id is not null
     and new.valor_entregador is not null
     and new.valor_entregador > 0 then

    if tg_op = 'UPDATE' and old.entregador_id is not null and v_transferencia_autorizada then
      select * into v_entrega
      from public.entregas e where e.pedido_id = new.id for update;

      if not found
         or v_entrega.status not in ('assigned','accepted','released')
         or v_entrega.status_pagamento <> 'pendente'
         or v_entrega.retirado_em is not null
         or v_entrega.retirada_confirmada_em is not null
         or v_entrega.codigo_entrega_confirmado_em is not null
         or v_entrega.entregue_em is not null
         or old.saiu_para_entrega_em is not null
         or old.chegou_cliente_em is not null
         or old.entregue_em is not null
         or lower(coalesce(old.status, '')) in ('out_for_delivery','delivered','cancelled')
         or lower(coalesce(old.etapa_entrega, '')) in ('saiu_para_entrega','chegou_cliente','entregue') then
        raise exception 'Substituição bloqueada: a entrega já saiu, foi finalizada ou não está em estado seguro.';
      end if;

      update public.entregas
         set entregador_id = new.entregador_id,
             valor_entrega = new.valor_entregador,
             valor_base_entregador = v_base_efetiva,
             valor_adicional_agrupamento = v_adicional,
             bonus_promocional_entregador = v_bonus_promocional,
             bonus_sob_demanda_entregador = v_bonus_demanda,
             status = 'assigned',
             atribuido_em = now(),
             aceito_em = null,
             chegou_restaurante_em = null,
             retirado_em = null,
             retirada_confirmada_em = null,
             chegou_cliente_em = null,
             codigo_entrega_confirmado_em = null,
             entregue_em = null
       where pedido_id = new.id and status_pagamento = 'pendente';

      if not found then
        raise exception 'A substituição não foi sincronizada na tabela de entregas.';
      end if;

    else
      if tg_op = 'UPDATE' and old.entregador_id is not null then
        if lower(coalesce(old.status, '')) in ('out_for_delivery','delivered','cancelled')
           or lower(coalesce(old.etapa_entrega, '')) in ('saiu_para_entrega','chegou_cliente','entregue')
           or old.status_aceite_entregador = 'accepted'
           or old.saiu_para_entrega_em is not null
           or old.chegou_cliente_em is not null
           or old.entregue_em is not null
           or exists (
             select 1 from public.entregas e
             where e.pedido_id = new.id
               and (e.status <> 'assigned' or e.aceito_em is not null
                 or e.retirado_em is not null or e.retirada_confirmada_em is not null
                 or e.chegou_restaurante_em is not null or e.chegou_cliente_em is not null
                 or e.codigo_entrega_confirmado_em is not null or e.entregue_em is not null)
           ) then
          raise exception 'Não é possível trocar o entregador por atualização direta. Use a operação segura do Master.';
        end if;
      end if;

      insert into public.entregas
        (pedido_id, entregador_id, status, valor_entrega, valor_taxa_cliente,
         valor_base_entregador, valor_adicional_agrupamento,
         bonus_promocional_entregador, bonus_sob_demanda_entregador,
         status_pagamento, criado_em, atribuido_em)
      values
        (new.id, new.entregador_id, 'assigned', new.valor_entregador,
         coalesce(new.taxa_entrega, 0),
         v_base_efetiva, v_adicional, v_bonus_promocional, v_bonus_demanda,
         'pendente', now(), now())
      on conflict (pedido_id) do update
        set entregador_id = excluded.entregador_id,
            valor_entrega = excluded.valor_entrega,
            -- A taxa do cliente já pertence ao pedido e não é recalculada por reatribuição/agrupamento.
            valor_base_entregador = excluded.valor_base_entregador,
            valor_adicional_agrupamento = excluded.valor_adicional_agrupamento,
            bonus_promocional_entregador = excluded.bonus_promocional_entregador,
            bonus_sob_demanda_entregador = excluded.bonus_sob_demanda_entregador,
            status = 'assigned',
            atribuido_em = now(),
            aceito_em = null,
            retirado_em = null,
            retirada_confirmada_em = null,
            chegou_restaurante_em = null,
            chegou_cliente_em = null,
            codigo_entrega_confirmado_em = null,
            entregue_em = null
      where public.entregas.status_pagamento = 'pendente'
        and public.entregas.status in ('assigned','released')
        and public.entregas.aceito_em is null
        and public.entregas.retirado_em is null
        and public.entregas.retirada_confirmada_em is null
        and public.entregas.chegou_restaurante_em is null
        and public.entregas.chegou_cliente_em is null
        and public.entregas.codigo_entrega_confirmado_em is null
        and public.entregas.entregue_em is null;

      if not found then
        raise exception 'A atribuição não foi sincronizada: entrega avançada ou pagamento registrado.';
      end if;
    end if;

  elsif tg_op = 'UPDATE'
     and old.entregador_id is not null
     and new.entregador_id is null then

    if v_transferencia_autorizada then
      select * into v_entrega
      from public.entregas e where e.pedido_id = new.id for update;

      if not found
         or v_entrega.status not in ('assigned','accepted','released')
         or v_entrega.status_pagamento <> 'pendente'
         or v_entrega.retirado_em is not null
         or v_entrega.retirada_confirmada_em is not null
         or v_entrega.codigo_entrega_confirmado_em is not null
         or v_entrega.entregue_em is not null
         or old.saiu_para_entrega_em is not null
         or old.chegou_cliente_em is not null
         or old.entregue_em is not null
         or lower(coalesce(old.status, '')) in ('out_for_delivery','delivered','cancelled')
         or lower(coalesce(old.etapa_entrega, '')) in ('saiu_para_entrega','chegou_cliente','entregue') then
        raise exception 'Liberação bloqueada: a entrega já saiu ou não está em estado seguro.';
      end if;

      update public.entregas
         set status = 'released',
             valor_entrega = new.valor_entregador,
             valor_base_entregador = coalesce(new.valor_entregador_base, new.valor_entregador, 0),
             valor_adicional_agrupamento = 0,
             bonus_promocional_entregador = 0,
             bonus_sob_demanda_entregador = 0,
             aceito_em = null
       where pedido_id = new.id
         and entregador_id = old.entregador_id
         and status_pagamento = 'pendente';

      if not found then
        raise exception 'A liberação não foi sincronizada na tabela de entregas.';
      end if;
    else
      if lower(coalesce(old.status, '')) in ('out_for_delivery','delivered','cancelled')
         or lower(coalesce(old.etapa_entrega, '')) in ('saiu_para_entrega','chegou_cliente','entregue')
         or old.status_aceite_entregador = 'accepted'
         or old.saiu_para_entrega_em is not null
         or old.chegou_cliente_em is not null
         or old.entregue_em is not null then
        raise exception 'Não é possível liberar este entregador por atualização direta. Use a operação segura do Master.';
      end if;

      update public.entregas
         set status = 'released',
             valor_entrega = new.valor_entregador,
             valor_base_entregador = coalesce(new.valor_entregador_base, new.valor_entregador, 0),
             valor_adicional_agrupamento = 0,
             bonus_promocional_entregador = 0,
             bonus_sob_demanda_entregador = 0
       where pedido_id = new.id
         and entregador_id = old.entregador_id
         and status = 'assigned'
         and status_pagamento = 'pendente'
         and aceito_em is null
         and retirado_em is null
         and retirada_confirmada_em is null
         and chegou_restaurante_em is null
         and chegou_cliente_em is null
         and codigo_entrega_confirmado_em is null
         and entregue_em is null;

      if not found and exists (select 1 from public.entregas e where e.pedido_id = new.id) then
        raise exception 'A liberação foi bloqueada: registro da entrega fora do estado inicial.';
      end if;
    end if;
  end if;

  return new;
end;
$function$;

commit;
