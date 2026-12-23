-- LIGFOOD | Pré-verificação do ambiente isolado de agrupamento.
-- Somente leitura: não cria tabelas, não altera pedidos e não habilita o agrupamento.
-- Executar APÓS aplicar as migrações de base e as migrações 20261223000100–01300
-- no projeto GPS de teste. Interrompe com uma lista clara do que ainda falta.

do $preflight$
declare
  v_faltas text[] := array[]::text[];
  v_habilitado boolean;
  v_tem_cron boolean := false;
  v_tem_net boolean := false;
  v_tem_vault boolean := false;
  v_tem_url boolean := false;
  v_tem_secret boolean := false;
  v_tem_agendamento boolean := false;
  v_tem_componentes_remuneracao boolean := false;
  v_remuneracao_inconsistente boolean := false;
begin
  if to_regnamespace('private') is null then
    v_faltas := array_append(v_faltas, 'schema private');
  end if;

  if to_regclass('public.pedidos') is null then
    v_faltas := array_append(v_faltas, 'public.pedidos');
  end if;
  if to_regclass('public.entregas') is null then
    v_faltas := array_append(v_faltas, 'public.entregas');
  end if;
  if to_regclass('public.ligfood_ofertas_entrega') is null then
    v_faltas := array_append(v_faltas, 'public.ligfood_ofertas_entrega');
  end if;
  if to_regclass('private.ligfood_regras_agrupamento') is null then
    v_faltas := array_append(v_faltas, 'private.ligfood_regras_agrupamento');
  else
    execute 'select habilitado from private.ligfood_regras_agrupamento where id = 1'
      into v_habilitado;
    if v_habilitado is distinct from false then
      v_faltas := array_append(v_faltas, 'regra de agrupamento precisa existir com habilitado = false');
    end if;
  end if;

  if to_regclass('private.ligfood_avaliacoes_agrupamento') is null then
    v_faltas := array_append(v_faltas, 'private.ligfood_avaliacoes_agrupamento');
  end if;
  if to_regclass('private.ligfood_ofertas_agrupamento') is null then
    v_faltas := array_append(v_faltas, 'private.ligfood_ofertas_agrupamento');
  end if;
  if to_regclass('private.ligfood_fila_distribuicao_agrupamento') is null then
    v_faltas := array_append(v_faltas, 'fila persistente private.ligfood_fila_distribuicao_agrupamento');
  end if;
  if to_regclass('private.ligfood_percursos') is null
     or to_regclass('private.ligfood_percursos_entregas') is null then
    v_faltas := array_append(v_faltas, 'estruturas de percurso e vínculos de entrega');
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='pedidos'
      and column_name='adicional_agrupamento_entregador'
  ) then
    v_faltas := array_append(v_faltas, 'coluna pedidos.adicional_agrupamento_entregador');
  end if;

  -- Confere se a remuneração ficou discriminada na tabela de entregas.
  select
    count(*) = 5
  into v_tem_componentes_remuneracao
  from information_schema.columns
  where table_schema='public' and table_name='entregas'
    and column_name in (
      'valor_base_entregador',
      'valor_adicional_agrupamento',
      'bonus_promocional_entregador',
      'bonus_sob_demanda_entregador',
      'valor_taxa_cliente'
    );

  if not v_tem_componentes_remuneracao then
    v_faltas := array_append(v_faltas, 'componentes financeiros da tabela entregas (incluindo taxa do cliente separada)');
  elsif to_regclass('public.entregas') is not null then
    execute $sql$
      select exists (
        select 1
        from public.entregas e
        where abs(
          coalesce(e.valor_entrega, 0)
          - coalesce(e.valor_base_entregador, 0)
          - coalesce(e.valor_adicional_agrupamento, 0)
          - coalesce(e.bonus_promocional_entregador, 0)
          - coalesce(e.bonus_sob_demanda_entregador, 0)
        ) > 0.01
      )
    $sql$ into v_remuneracao_inconsistente;

    if v_remuneracao_inconsistente then
      v_faltas := array_append(v_faltas, 'total de remuneração divergente da soma das parcelas em entregas');
    end if;
  end if;

  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='ligfood_registrar_sugestao_agrupamento'
  ) then
    v_faltas := array_append(v_faltas, 'RPC ligfood_registrar_sugestao_agrupamento');
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='ligfood_master_decidir_agrupamento'
  ) then
    v_faltas := array_append(v_faltas, 'RPC ligfood_master_decidir_agrupamento');
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='ligfood_entregador_responder_oferta_agrupamento'
  ) then
    v_faltas := array_append(v_faltas, 'RPC ligfood_entregador_responder_oferta_agrupamento');
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='ligfood_expirar_agrupamentos'
  ) then
    v_faltas := array_append(v_faltas, 'função ligfood_expirar_agrupamentos');
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='ligfood_chamar_distribuicao_agrupamento'
  ) then
    v_faltas := array_append(v_faltas, 'função de fila ligfood_chamar_distribuicao_agrupamento');
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='ligfood_processar_fila_distribuicao_agrupamento'
  ) then
    v_faltas := array_append(v_faltas, 'worker ligfood_processar_fila_distribuicao_agrupamento');
  end if;

  select exists(select 1 from pg_extension where extname='pg_cron') into v_tem_cron;
  select exists(select 1 from pg_extension where extname='pg_net') into v_tem_net;
  v_tem_vault := to_regclass('vault.decrypted_secrets') is not null;
  if not v_tem_cron then v_faltas := array_append(v_faltas, 'extensão pg_cron'); end if;
  if not v_tem_net then v_faltas := array_append(v_faltas, 'extensão pg_net'); end if;
  if not v_tem_vault then v_faltas := array_append(v_faltas, 'Vault disponível (vault.decrypted_secrets)'); end if;

  if v_tem_vault then
    execute $sql$
      select
        exists(select 1 from vault.decrypted_secrets where name='ligfood_webhook_entregador_secret'),
        exists(select 1 from vault.decrypted_secrets where name='ligfood_distribuicao_automatica_url')
    $sql$ into v_tem_secret, v_tem_url;
    if not v_tem_secret then v_faltas := array_append(v_faltas, 'segredo ligfood_webhook_entregador_secret no Vault'); end if;
    if not v_tem_url then v_faltas := array_append(v_faltas, 'URL ligfood_distribuicao_automatica_url no Vault'); end if;
  end if;

  if to_regclass('cron.job') is not null then
    execute $sql$
      select exists(select 1 from cron.job where jobname='ligfood-expirar-agrupamentos')
    $sql$ into v_tem_agendamento;
  end if;
  if not v_tem_agendamento then
    v_faltas := array_append(v_faltas, 'agendamento cron ligfood-expirar-agrupamentos');
  end if;

  if cardinality(v_faltas) > 0 then
    raise exception 'PRÉ-VERIFICAÇÃO LIGFOOD REPROVADA. Pendências: %', array_to_string(v_faltas, '; ');
  end if;

  raise notice 'PRÉ-VERIFICAÇÃO LIGFOOD APROVADA. Agrupamento continua desabilitado.';
end;
$preflight$;
