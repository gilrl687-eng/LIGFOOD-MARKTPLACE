-- Corrige a identificação do bairro pela coordenada e o vínculo da área de Jardim Ponte Alta.
CREATE OR REPLACE FUNCTION public.ligfood_consultar_area_entrega(
  p_restaurante_id bigint,
  p_latitude double precision,
  p_longitude double precision,
  p_bairro text
)
RETURNS TABLE(ok boolean, bairro text, taxa numeric, valor_entregador numeric, mensagem text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_ponto extensions.geometry;
  v_qtd_areas integer := 0;
  v_tarifa_id bigint;
  v_bairro text;
  v_taxa numeric;
  v_entregador numeric;
BEGIN
  IF p_restaurante_id IS NULL OR p_latitude IS NULL OR p_longitude IS NULL
     OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Localização inválida.'::text;
    RETURN;
  END IF;
  v_ponto := extensions.st_setsrid(extensions.st_makepoint(p_longitude,p_latitude),4326);
  SELECT count(*)::integer,min(t.id),min(t.bairro),min(t.taxa),min(t.valor_entregador)
    INTO v_qtd_areas,v_tarifa_id,v_bairro,v_taxa,v_entregador
    FROM public.ligfood_areas_entrega a
    JOIN public.ligfood_taxas_entrega_bairro t ON t.id=a.taxa_id
   WHERE a.ativo=true AND t.ativo=true AND t.restaurante_id=p_restaurante_id
     AND extensions.st_covers(a.geom,v_ponto);
  IF v_qtd_areas>1 THEN
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Localização em áreas sobrepostas. A configuração precisa ser revisada.'::text;
    RETURN;
  ELSIF v_qtd_areas=1 THEN
    IF v_entregador IS NULL THEN
      RETURN QUERY SELECT false,v_bairro,v_taxa,NULL::numeric,'A entrega desta área ainda está sendo configurada.'::text;
    ELSE
      RETURN QUERY SELECT true,v_bairro,v_taxa,v_entregador,'Área identificada pelas coordenadas.'::text;
    END IF;
    RETURN;
  END IF;
  IF NULLIF(btrim(COALESCE(p_bairro,'')),'') IS NULL THEN
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Não foi possível identificar o bairro deste endereço.'::text;
    RETURN;
  END IF;
  SELECT t.id,t.bairro,t.taxa,t.valor_entregador
    INTO v_tarifa_id,v_bairro,v_taxa,v_entregador
    FROM public.ligfood_taxas_entrega_bairro t
   WHERE t.restaurante_id=p_restaurante_id AND t.ativo=true
     AND COALESCE(t.exige_poligono,false)=false
     AND pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(t.bairro)),
       'áàãâäéèêëíìîïóòõôöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+',' ','g')
       = pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(p_bairro)),
       'áàãâäéèêëíìîïóòõôöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+',' ','g')
   ORDER BY t.id LIMIT 1;
  IF v_tarifa_id IS NULL THEN
    RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Este restaurante ainda não atende ao bairro identificado.'::text;
  ELSIF v_entregador IS NULL THEN
    RETURN QUERY SELECT false,v_bairro,v_taxa,NULL::numeric,'A entrega deste bairro ainda está sendo configurada.'::text;
  ELSE
    RETURN QUERY SELECT true,v_bairro,v_taxa,v_entregador,'Bairro identificado; a distância será validada pela rota.'::text;
  END IF;
END;
$function$;

UPDATE public.ligfood_areas_entrega
   SET taxa_id=4,atualizado_em=now()
 WHERE id=27 AND taxa_id=12
   AND EXISTS (
     SELECT 1 FROM public.ligfood_taxas_entrega_bairro nova
      WHERE nova.id=4 AND nova.restaurante_id=11 AND nova.bairro='Jardim Ponte Alta'
   );
UPDATE public.ligfood_taxas_entrega_bairro SET exige_poligono=true
 WHERE id=4 AND restaurante_id=11;
UPDATE public.ligfood_taxas_entrega_bairro t SET exige_poligono=false
 WHERE t.id=12 AND t.restaurante_id=11
   AND NOT EXISTS (SELECT 1 FROM public.ligfood_areas_entrega a WHERE a.taxa_id=t.id AND a.ativo=true);

REVOKE ALL ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision) TO service_role;