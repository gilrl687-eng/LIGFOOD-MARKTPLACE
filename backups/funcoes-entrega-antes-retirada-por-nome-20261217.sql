-- Backup das funções antes da adaptação da retirada por nome.
-- Projeto: qhqueokgdvcsasnkasma

CREATE OR REPLACE FUNCTION public.ligfood_confirmar_saida_entrega(p_pedido_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_entregador_id bigint;
  v_status text;
  v_etapa text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;

  SELECT e.id INTO v_entregador_id
  FROM public.entregadores e
  WHERE e.auth_user_id = auth.uid() AND e.ativo = true
  LIMIT 1;

  IF v_entregador_id IS NULL THEN RETURN false; END IF;

  SELECT p.status, p.etapa_entrega INTO v_status, v_etapa
  FROM public.pedidos p
  WHERE p.id = p_pedido_id
    AND p.entregador_id = v_entregador_id
    AND p.status_aceite_entregador = 'accepted'
  FOR UPDATE;

  IF NOT FOUND
     OR v_status NOT IN ('pending', 'received', 'preparing', 'ready')
     OR v_etapa IS DISTINCT FROM 'chegou_restaurante' THEN
    RETURN false;
  END IF;

  UPDATE public.pedidos
  SET status = 'out_for_delivery',
      etapa_entrega = 'saiu_para_entrega'
  WHERE id = p_pedido_id
    AND entregador_id = v_entregador_id
    AND status IN ('pending', 'received', 'preparing', 'ready');

  RETURN FOUND;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ligfood_dados_rota_oferta_entregador(p_pedido_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_entregador_id bigint;
  v_dados jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;

  SELECT e.id INTO v_entregador_id
  FROM public.entregadores e
  WHERE e.auth_user_id = auth.uid() AND e.ativo = true
  LIMIT 1;

  IF v_entregador_id IS NULL THEN RETURN NULL; END IF;

  SELECT jsonb_build_object(
    'pedido_id', p.id,
    'restaurante_id', r.id,
    'restaurante', r.nome,
    'endereco_restaurante', r.endereco,
    'endereco_cliente', p.endereco_entrega,
    'codigo_retirada', p.codigo_retirada
  )
  INTO v_dados
  FROM public.pedidos p
  JOIN public.restaurantes r ON r.id = p.restaurante_id
  WHERE p.id = p_pedido_id
    AND p.entregador_id = v_entregador_id
    AND coalesce(p.status_aceite_entregador, 'pending') IN ('pending', 'accepted')
    AND lower(coalesce(p.status, '')) NOT IN ('cancelled', 'delivered')
  LIMIT 1;

  RETURN v_dados;
END;
$function$;
