CREATE OR REPLACE FUNCTION public.ligfood_consultar_area_entrega(
  p_restaurante_id bigint, p_latitude double precision, p_longitude double precision, p_bairro text
)
RETURNS TABLE(ok boolean, bairro text, taxa numeric, valor_entregador numeric, mensagem text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_ponto extensions.geometry;
  v_qtd integer := 0;
  v_bairro text;
  v_nome_area text;
  v_taxa numeric;
  v_entregador numeric;
BEGIN
  IF p_restaurante_id IS NULL OR p_latitude IS NULL OR p_longitude IS NULL
     OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Localização inválida.'::text; RETURN;
  END IF;
  v_ponto := extensions.st_setsrid(extensions.st_makepoint(p_longitude,p_latitude),4326);

  -- Tarifa opcional: bairro informado corresponde ao nome da tarifa ou da área vinculada.
  IF NULLIF(btrim(COALESCE(p_bairro,'')),'') IS NOT NULL THEN
    SELECT count(DISTINCT t.id)::integer,min(t.bairro),min(a.nome),min(t.taxa),min(t.valor_entregador)
      INTO v_qtd,v_bairro,v_nome_area,v_taxa,v_entregador
      FROM public.ligfood_taxas_entrega_bairro t
      LEFT JOIN public.ligfood_restaurantes_areas_entrega v
        ON v.restaurante_id=t.restaurante_id AND v.taxa_id=t.id AND v.ativo=true
      LEFT JOIN public.ligfood_areas_entrega_central a
        ON a.id=v.area_id AND a.ativo=true
       AND pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(a.nome)),
            'áàãâäéèêëíìîïóòõôöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+',' ','g')
        = pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(p_bairro)),
            'áàãâäéèêëíìîïóòõôöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+',' ','g')
      WHERE t.restaurante_id=p_restaurante_id AND t.ativo=true
        AND COALESCE(t.exige_poligono,false)=false
        AND (
          pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(t.bairro)),
            'áàãâäéèêëíìîïóòõôöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+',' ','g')
          = pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(p_bairro)),
            'áàãâäéèêëíìîïóòõôöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+',' ','g')
          OR a.id IS NOT NULL
        );
    IF v_qtd > 1 THEN
      RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Há mais de uma tarifa correspondente a este bairro. A configuração precisa ser revisada.'::text; RETURN;
    ELSIF v_qtd = 1 THEN
      IF v_taxa IS NULL OR v_entregador IS NULL THEN
        RETURN QUERY SELECT false,COALESCE(v_nome_area,v_bairro),v_taxa,v_entregador,'A entrega deste bairro ainda está sendo configurada.'::text;
      ELSE
        RETURN QUERY SELECT true,COALESCE(v_nome_area,v_bairro),v_taxa,v_entregador,'Bairro identificado pela tarifa; a distância será validada pela rota.'::text;
      END IF;
      RETURN;
    END IF;
  END IF;

  -- Sem nome reconhecível, usa área central para identificar a tarifa opcional.
  SELECT count(DISTINCT t.id)::integer,min(a.nome),min(t.bairro),min(t.taxa),min(t.valor_entregador)
    INTO v_qtd,v_nome_area,v_bairro,v_taxa,v_entregador
    FROM public.ligfood_areas_entrega_central a
    JOIN public.ligfood_restaurantes_areas_entrega v ON v.area_id=a.id
    JOIN public.ligfood_taxas_entrega_bairro t ON t.id=v.taxa_id
   WHERE v.restaurante_id=p_restaurante_id AND v.ativo=true AND a.ativo=true AND t.ativo=true
     AND COALESCE(t.exige_poligono,false)=false AND extensions.st_covers(a.geom,v_ponto);
  IF v_qtd > 1 THEN
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Localização em áreas centrais sobrepostas. Revise os limites.'::text; RETURN;
  ELSIF v_qtd = 1 THEN
    IF v_taxa IS NULL OR v_entregador IS NULL THEN
      RETURN QUERY SELECT false,COALESCE(v_nome_area,v_bairro),v_taxa,v_entregador,'A entrega deste bairro ainda está sendo configurada.'::text;
    ELSE
      RETURN QUERY SELECT true,COALESCE(v_nome_area,v_bairro),v_taxa,v_entregador,'Bairro identificado pela área central; a distância será validada pela rota.'::text;
    END IF;
    RETURN;
  END IF;

  -- Polígono obrigatório: exige que o ponto esteja dentro da área vinculada.
  SELECT count(*)::integer,min(a.nome),min(t.bairro),min(t.taxa),min(t.valor_entregador)
    INTO v_qtd,v_nome_area,v_bairro,v_taxa,v_entregador
    FROM public.ligfood_areas_entrega_central a
    JOIN public.ligfood_restaurantes_areas_entrega v ON v.area_id=a.id
    JOIN public.ligfood_taxas_entrega_bairro t ON t.id=v.taxa_id
   WHERE v.restaurante_id=p_restaurante_id AND v.ativo=true AND a.ativo=true AND t.ativo=true
     AND COALESCE(t.exige_poligono,false)=true AND extensions.st_covers(a.geom,v_ponto);
  IF v_qtd > 1 THEN
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Localização em áreas centrais sobrepostas. Revise os limites.'::text; RETURN;
  ELSIF v_qtd = 1 THEN
    IF v_taxa IS NULL OR v_entregador IS NULL THEN
      RETURN QUERY SELECT false,COALESCE(v_nome_area,v_bairro),v_taxa,v_entregador,'A entrega desta área ainda está sendo configurada.'::text;
    ELSE
      RETURN QUERY SELECT true,COALESCE(v_nome_area,v_bairro),v_taxa,v_entregador,'Área central identificada pelas coordenadas.'::text;
    END IF;
    RETURN;
  END IF;

  -- Compatibilidade com o modelo antigo somente para tarifas obrigatórias.
  SELECT count(*)::integer,min(t.bairro),min(t.taxa),min(t.valor_entregador)
    INTO v_qtd,v_bairro,v_taxa,v_entregador
    FROM public.ligfood_areas_entrega a
    JOIN public.ligfood_taxas_entrega_bairro t ON t.id=a.taxa_id
   WHERE a.ativo=true AND t.ativo=true AND t.restaurante_id=p_restaurante_id
     AND COALESCE(t.exige_poligono,false)=true AND extensions.st_covers(a.geom,v_ponto);
  IF v_qtd > 1 THEN
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Localização em áreas sobrepostas. Revise os limites.'::text;
  ELSIF v_qtd = 1 THEN
    IF v_entregador IS NULL THEN
      RETURN QUERY SELECT false,v_bairro,v_taxa,NULL::numeric,'A entrega deste bairro ainda está sendo configurada.'::text;
    ELSE
      RETURN QUERY SELECT true,v_bairro,v_taxa,v_entregador,'Área identificada pelas coordenadas.'::text;
    END IF;
  ELSE
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,
      CASE WHEN NULLIF(btrim(COALESCE(p_bairro,'')),'') IS NULL THEN 'Não foi possível identificar o bairro deste endereço.'
           ELSE 'Este restaurante ainda não atende ao bairro identificado.' END::text;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision) TO service_role;