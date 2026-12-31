-- Integração centralizada de cobertura geográfica e rota.
ALTER TABLE public.ligfood_taxas_entrega_bairro
  ADD COLUMN IF NOT EXISTS exige_poligono boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.ligfood_taxas_entrega_bairro.exige_poligono
  IS 'Quando true, o endereço precisa estar dentro de um polígono ativo vinculado à tarifa; a rota continua sendo validada separadamente.';
UPDATE public.ligfood_taxas_entrega_bairro t SET exige_poligono=true
WHERE EXISTS (SELECT 1 FROM public.ligfood_areas_entrega a WHERE a.taxa_id=t.id AND a.ativo=true);

CREATE OR REPLACE FUNCTION public.ligfood_consultar_area_entrega(
 p_restaurante_id bigint,p_latitude double precision,p_longitude double precision,p_bairro text
) RETURNS TABLE(ok boolean,bairro text,taxa numeric,valor_entregador numeric,mensagem text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
 v_tarifa_id bigint;v_bairro text;v_taxa numeric;v_entregador numeric;v_exige_poligono boolean;
 v_qtd_areas integer:=0;v_qtd_tarifas integer:=0;v_area_taxa_id bigint;v_area_bairro text;
 v_area_taxa numeric;v_area_entregador numeric;v_ponto extensions.geometry;
BEGIN
 IF p_restaurante_id IS NULL OR p_latitude IS NULL OR p_longitude IS NULL
 OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN
  RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Localização inválida.'::text;RETURN;
 END IF;
 v_ponto:=extensions.st_setsrid(extensions.st_makepoint(p_longitude,p_latitude),4326);
 IF NULLIF(btrim(p_bairro),'') IS NOT NULL THEN
  SELECT t.id,t.bairro,t.taxa,t.valor_entregador,t.exige_poligono
  INTO v_tarifa_id,v_bairro,v_taxa,v_entregador,v_exige_poligono
  FROM public.ligfood_taxas_entrega_bairro t
  WHERE t.restaurante_id=p_restaurante_id AND t.ativo=true AND lower(btrim(t.bairro))=lower(btrim(p_bairro))
  ORDER BY t.id LIMIT 1;
  IF v_tarifa_id IS NULL THEN
   RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Este restaurante ainda não atende ao bairro informado.'::text;RETURN;
  END IF;
  IF v_exige_poligono=false THEN
   IF v_entregador IS NULL THEN
    RETURN QUERY SELECT false,v_bairro,v_taxa,NULL::numeric,'A entrega deste bairro ainda está sendo configurada.'::text;
   ELSE
    RETURN QUERY SELECT true,v_bairro,v_taxa,v_entregador,'Bairro autorizado; a distância será validada pela rota.'::text;
   END IF;RETURN;
  END IF;
 END IF;
 SELECT count(DISTINCT a.id)::integer,count(DISTINCT t.id)::integer,min(t.id),min(t.bairro),min(t.taxa),min(t.valor_entregador)
 INTO v_qtd_areas,v_qtd_tarifas,v_area_taxa_id,v_area_bairro,v_area_taxa,v_area_entregador
 FROM public.ligfood_areas_entrega a JOIN public.ligfood_taxas_entrega_bairro t ON t.id=a.taxa_id
 WHERE a.ativo=true AND t.ativo=true AND t.restaurante_id=p_restaurante_id AND extensions.st_covers(a.geom,v_ponto);
 IF v_qtd_areas=0 THEN
  RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Entrega indisponível: o ponto está fora dos polígonos ativos deste bairro.'::text;
 ELSIF v_qtd_areas>1 OR v_qtd_tarifas>1 THEN
  RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'Localização em áreas sobrepostas. O Master precisa ajustar os limites.'::text;
 ELSIF v_tarifa_id IS NOT NULL AND v_area_taxa_id<>v_tarifa_id THEN
  RETURN QUERY SELECT false,NULL::text,NULL::numeric,NULL::numeric,'O ponto está em uma área vinculada a outro bairro. Confira o endereço ou o mapa.'::text;
 ELSIF COALESCE(v_entregador,v_area_entregador) IS NULL THEN
  RETURN QUERY SELECT false,COALESCE(v_bairro,v_area_bairro),COALESCE(v_taxa,v_area_taxa),NULL::numeric,'A entrega desta área ainda está sendo configurada.'::text;
 ELSE
  RETURN QUERY SELECT true,COALESCE(v_bairro,v_area_bairro),COALESCE(v_taxa,v_area_taxa),COALESCE(v_entregador,v_area_entregador),'Área de entrega identificada.'::text;
 END IF;
END;$function$;

CREATE OR REPLACE FUNCTION public.ligfood_consultar_area_entrega(p_restaurante_id bigint,p_latitude double precision,p_longitude double precision)
RETURNS TABLE(ok boolean,bairro text,taxa numeric,valor_entregador numeric,mensagem text)
LANGUAGE sql SECURITY DEFINER SET search_path=''
AS $function$
 SELECT * FROM public.ligfood_consultar_area_entrega(p_restaurante_id,p_latitude,p_longitude,NULL::text);
$function$;
REVOKE ALL ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.ligfood_consultar_area_entrega(bigint,double precision,double precision) TO service_role;
