-- BACKUP ANTES DO SNAPSHOT DE REPASSE
-- Projeto GFOOD-DELIVERY

CREATE OR REPLACE FUNCTION public.validar_pedido_ligfood()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_item jsonb;
  v_produto_id bigint;
  v_quantidade numeric;
  v_quantidade_texto text;
  v_produto_id_texto text;
  v_nome text;
  v_preco numeric;
  v_subtotal numeric := 0;
  v_itens_corrigidos jsonb := '[]'::jsonb;
  v_restaurante_ativo boolean;
  v_restaurante_arquivado timestamptz;
  v_bairro_match text[];
  v_bairro text;
  v_taxa_entrega numeric;
  v_valor_entregador numeric;
  v_opcoes_corrigidas jsonb;
  v_adicionais numeric := 0;
BEGIN
  IF NEW.restaurante_id IS NULL THEN
    RAISE EXCEPTION 'Pedido sem restaurante informado.';
  END IF;

  SELECT ativo, arquivado_em
    INTO v_restaurante_ativo, v_restaurante_arquivado
    FROM public.restaurantes
   WHERE id = NEW.restaurante_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Restaurante não encontrado.';
  END IF;

  IF v_restaurante_ativo IS DISTINCT FROM true OR v_restaurante_arquivado IS NOT NULL THEN
    RAISE EXCEPTION 'Este restaurante não está disponível.';
  END IF;

  IF NEW.itens IS NULL OR jsonb_typeof(NEW.itens) IS DISTINCT FROM 'array'
     OR jsonb_array_length(NEW.itens) = 0 THEN
    RAISE EXCEPTION 'O pedido precisa conter produtos.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(NEW.itens)
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Item do pedido inválido.';
    END IF;

    v_produto_id_texto := v_item->>'produto_id';
    v_quantidade_texto := v_item->>'quantidade';

    IF v_produto_id_texto IS NULL OR v_produto_id_texto !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Identificação de produto inválida.';
    END IF;
    IF v_quantidade_texto IS NULL OR v_quantidade_texto !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Quantidade de produto inválida.';
    END IF;

    v_produto_id := v_produto_id_texto::bigint;
    v_quantidade := v_quantidade_texto::numeric;
    IF v_produto_id <= 0 OR v_quantidade <= 0 THEN
      RAISE EXCEPTION 'Produto ou quantidade inválida.';
    END IF;

    SELECT nome, preco_app
      INTO v_nome, v_preco
      FROM public.produtos
     WHERE id = v_produto_id
       AND restaurante_id = NEW.restaurante_id
       AND ativo = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto inexistente, inativo ou pertencente a outro restaurante.';
    END IF;
    IF v_preco IS NULL OR v_preco < 0 THEN
      RAISE EXCEPTION 'Preço do produto inválido.';
    END IF;

    v_opcoes_corrigidas := public.ligfood_validar_opcoes_item(
      v_produto_id, coalesce(v_item->'opcoes','[]'::jsonb)
    );

    SELECT coalesce(sum((x->>'preco')::numeric),0)
      INTO v_adicionais
      FROM jsonb_array_elements(v_opcoes_corrigidas) x;

    v_subtotal := v_subtotal + ((v_preco + v_adicionais) * v_quantidade);

    v_itens_corrigidos := v_itens_corrigidos || jsonb_build_array(
      jsonb_build_object(
        'produto_id', v_produto_id,
        'nome', v_nome,
        'preco', v_preco,
        'quantidade', v_quantidade,
        'opcoes', v_opcoes_corrigidas
      )
    );
  END LOOP;

  v_bairro_match := regexp_match(
    coalesce(NEW.endereco_entrega, ''),
    'Bairro:[[:space:]]*([^|]+)',
    'i'
  );
  IF v_bairro_match IS NULL THEN
    RAISE EXCEPTION 'Informe corretamente o bairro de entrega.';
  END IF;

  v_bairro := btrim(v_bairro_match[1]);
  IF v_bairro = '' THEN
    RAISE EXCEPTION 'Bairro de entrega não informado.';
  END IF;

  -- Se houver cotação antiga, preserva o cálculo já validado por ela.
  IF NEW.cotacao_entrega_id IS NOT NULL
     AND NEW.distancia_entrega_km IS NOT NULL
     AND NEW.distancia_entrega_km > 0 THEN
    IF NEW.taxa_entrega IS NULL OR NEW.valor_entregador IS NULL THEN
      RAISE EXCEPTION 'A cotação da entrega não possui os dois valores financeiros.';
    END IF;
    v_taxa_entrega := NEW.taxa_entrega;
    v_valor_entregador := NEW.valor_entregador;
  ELSE
    -- Modelo atual: tarifa fixa por bairro e restaurante, sem geocodificação.
    SELECT t.taxa, t.valor_entregador
      INTO v_taxa_entrega, v_valor_entregador
      FROM public.ligfood_taxas_entrega_bairro t
     WHERE t.restaurante_id = NEW.restaurante_id
       AND t.ativo = true
       AND translate(lower(btrim(t.bairro)), 'áàâãäéèêëíìîïóòôöúûüç', 'aaaaaeeeeiiiiooooouuuuc')
           = translate(lower(btrim(v_bairro)), 'áàâãäéèêëíìîïóòôöúûüç', 'aaaaaeeeeiiiiooooouuuuc')
     LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Este restaurante ainda não atende ao bairro informado.';
    END IF;
    IF v_taxa_entrega IS NULL OR v_taxa_entrega < 0 THEN
      RAISE EXCEPTION 'A taxa cobrada do cliente ainda não foi configurada para este bairro.';
    END IF;
    IF v_valor_entregador IS NULL OR v_valor_entregador < 0 THEN
      RAISE EXCEPTION 'O valor do entregador ainda não foi configurado para este bairro. Fale com o LIGFOOD.';
    END IF;
    NEW.distancia_entrega_km := NULL;
    NEW.cotacao_entrega_id := NULL;
  END IF;

  NEW.itens := v_itens_corrigidos;
  NEW.subtotal := round(v_subtotal, 2);
  NEW.taxa_entrega := v_taxa_entrega;
  NEW.valor_entregador := v_valor_entregador;
  NEW.desconto := 0;
  NEW.total := round(v_subtotal + v_taxa_entrega, 2);
  NEW.status := 'pending';

  RETURN NEW;
END;
$function$


CREATE OR REPLACE FUNCTION public.ligfood_validar_opcoes_item(p_produto_id bigint, p_opcoes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_escolha jsonb;
  v_id_texto text;
  v_id bigint;
  v_grupo_id bigint;
  v_nome text;
  v_preco numeric;
  v_titulo text;
  v_tipo text;
  v_opcoes_corrigidas jsonb := '[]'::jsonb;
  v_ids bigint[] := array[]::bigint[];
  v_quantidade integer;
  v_grupo record;
begin
  if jsonb_typeof(coalesce(p_opcoes,'[]'::jsonb)) is distinct from 'array' then
    raise exception 'Lista de escolhas inválida.';
  end if;
  if jsonb_array_length(coalesce(p_opcoes,'[]'::jsonb)) > 100 then
    raise exception 'Quantidade de escolhas excedida.';
  end if;

  for v_escolha in select value from jsonb_array_elements(coalesce(p_opcoes,'[]'::jsonb))
  loop
    v_id_texto := v_escolha->>'opcao_id';
    if v_id_texto is null or v_id_texto !~ '^[0-9]+$' then
      raise exception 'Identificação de opção inválida.';
    end if;
    v_id := v_id_texto::bigint;
    if v_id = any(v_ids) then
      raise exception 'A mesma opção não pode ser escolhida duas vezes.';
    end if;

    select o.id, o.nome, o.preco_app, g.id, g.titulo, g.tipo
      into v_id, v_nome, v_preco, v_grupo_id, v_titulo, v_tipo
    from ligfood_opcoes_produto o
    join ligfood_grupos_opcoes_produto g on g.id=o.grupo_id
    where o.id=v_id
      and g.produto_id=p_produto_id
      and o.ativo=true and g.ativo=true;

    if not found then
      raise exception 'Opção inexistente, inativa ou de outro produto.';
    end if;

    v_ids := array_append(v_ids,v_id);
    v_opcoes_corrigidas := v_opcoes_corrigidas || jsonb_build_array(
      jsonb_build_object(
        'opcao_id',v_id,
        'grupo',v_titulo,
        'tipo',v_tipo,
        'nome',v_nome,
        'preco',v_preco
      )
    );
  end loop;

  for v_grupo in
    select id,titulo,minimo_escolhas,maximo_escolhas
    from ligfood_grupos_opcoes_produto
    where produto_id=p_produto_id and ativo=true
  loop
    select count(*) into v_quantidade
    from ligfood_opcoes_produto o
    where o.grupo_id=v_grupo.id and o.ativo=true and o.id=any(v_ids);

    if v_quantidade < v_grupo.minimo_escolhas then
      raise exception 'Escolha obrigatória não preenchida: %.',v_grupo.titulo;
    end if;
    if v_grupo.maximo_escolhas is not null and v_quantidade > v_grupo.maximo_escolhas then
      raise exception 'Limite de escolhas excedido em: %.',v_grupo.titulo;
    end if;
  end loop;

  return v_opcoes_corrigidas;
end;
$function$

