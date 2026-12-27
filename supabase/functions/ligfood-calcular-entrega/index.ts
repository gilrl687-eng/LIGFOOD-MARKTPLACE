import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://gilrl687-eng.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};
const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");

async function locateRestaurant(admin: any, r: any) {
  if (Number.isFinite(Number(r.latitude)) && Number.isFinite(Number(r.longitude)) && r.precisao_localizacao === "exata") return {lat:Number(r.latitude),lon:Number(r.longitude)};
  const address = String(r.endereco || "").trim();
  if (address.length < 12) throw new Error("Endereço do restaurante incompleto. Complete rua, número, bairro, cidade e estado no Master.");
  const original = norm(address);
  const numeros = [...address.matchAll(/\\b\\d+[a-z]?\\b/gi)].map((m:any)=>norm(m[0]));
  const numeroInformado = numeros.length ? numeros[numeros.length-1] : "";
  if (!numeroInformado) throw new Error("O endereço do restaurante precisa ter número. Complete rua, número, bairro, cidade e estado no Master.");
  const response = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=br&q=" + encodeURIComponent(address + ", Brasil"), {headers:{"Accept":"application/json","Accept-Language":"pt-BR","User-Agent":"LIGFOOD Marketplace"}});
  if (!response.ok) throw new Error("Serviço de localização temporariamente indisponível.");
  const results = await response.json();
  const found = results.find((x:any) => {
    const a=x.address||{};
    const city=norm(a.city||a.town||a.municipality||a.village||"");
    const state=norm(a.state||"");
    const district=norm(a.suburb||a.neighbourhood||a.city_district||a.quarter||"");
    const numeroMapa=norm(a.house_number||"");
    const estadoConfere = state.length>2 && (original.includes(state) || (state==="sao paulo" && /\\bsp\\b/i.test(address)));
    return city.length>2 && original.includes(city) &&
      estadoConfere && district.length>0 && original.includes(district) &&
      numeroMapa===numeroInformado;
  });
  if (!found) throw new Error("Não consegui confirmar o número, bairro, cidade e estado do restaurante no mapa. Confira o endereço completo no Master antes de receber pedidos.");
  const coords={lat:Number(found.lat),lon:Number(found.lon)};
  if (!Number.isFinite(coords.lat)||!Number.isFinite(coords.lon)) throw new Error("Coordenadas inválidas para o restaurante.");
  const {error}=await admin.from("restaurantes").update({latitude:coords.lat,longitude:coords.lon,precisao_localizacao:"exata",localizacao_validada_em:new Date().toISOString()}).eq("id",r.id);
  if(error) throw error;
  return coords;
}

Deno.serve(async (req:Request) => {
  if(req.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
  try {
    const auth=req.headers.get("Authorization")||"";
    if(!auth.startsWith("Bearer ")) throw new Error("Entre na sua conta para calcular a entrega.");
    const url=Deno.env.get("SUPABASE_URL")!;
    const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
    const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:u,error:ue}=await userClient.auth.getUser();
    if(ue||!u.user) return new Response(JSON.stringify({error:"Sessão inválida. Entre novamente."}),{status:401,headers:corsHeaders});
    const body=await req.json();
    const rid=Number(body.restaurante_id), eid=Number(body.endereco_id);
    if(!Number.isSafeInteger(rid)||rid<1||!Number.isSafeInteger(eid)||eid<1) throw new Error("Restaurante ou endereço inválido.");
    const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
    const [{data:client,error:ce},{data:r,error:re},{data:addr,error:ae}]=await Promise.all([
      admin.from("clientes").select("id").eq("auth_user_id",u.user.id).maybeSingle(),
      admin.from("restaurantes").select("id,endereco,ativo,latitude,longitude,precisao_localizacao").eq("id",rid).maybeSingle(),
      admin.from("cliente_enderecos").select("id,cliente_id,auth_user_id,bairro,latitude,longitude,ativo").eq("id",eid).maybeSingle()
    ]);
    if(ce)throw ce;if(re)throw re;if(ae)throw ae;
    if(!client)throw new Error("Cadastro do cliente não encontrado.");
    if(!r||r.ativo!==true)throw new Error("Restaurante indisponível.");
    if(!addr||addr.ativo!==true||addr.cliente_id!==client.id||addr.auth_user_id!==u.user.id)throw new Error("Endereço não pertence à sua conta ou está inativo.");
    const lat=Number(addr.latitude),lon=Number(addr.longitude);
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||!String(addr.bairro||"").trim())throw new Error("Valide o endereço do cliente novamente.");
    const origin=await locateRestaurant(admin,r);
    const payload={locations:[{lat:origin.lat,lon:origin.lon},{lat,lon}],costing:"motorcycle",costing_options:{motorcycle:{top_speed:100,use_highways:0.35,use_trails:0}},units:"kilometers",language:"pt-BR"};
    const routeRes=await fetch("https://valhalla1.openstreetmap.de/route?json="+encodeURIComponent(JSON.stringify(payload)),{headers:{"Accept":"application/json"}});
    if(!routeRes.ok)throw new Error("Cálculo da rota indisponível. Tente novamente.");
    const route=await routeRes.json();
    const distance=Number(route.trip?.legs?.[0]?.summary?.length);
    if(!Number.isFinite(distance)||distance<=0)throw new Error("Não foi possível calcular a rota pelas ruas.");
    const {data:coverage,error:coverageError}=await admin.from("ligfood_configuracao_cobertura_entrega").select("limite_rota_km").eq("id",1).single();
    if(coverageError) throw new Error("Não foi possível confirmar o limite de cobertura. Tente novamente.");
    const limitKm=Number(coverage.limite_rota_km);
    if(!Number.isFinite(limitKm)||limitKm<=0) throw new Error("Configuração de cobertura inválida. Contate o Master.");
    if(distance>limitKm) {
      return new Response(JSON.stringify({success:false,fora_da_cobertura:true,error:"Entrega indisponível para este endereço",distancia_km:Number(distance.toFixed(3)),limite_rota_km:limitKm}),{status:422,headers:corsHeaders});
    }
    const km=Math.ceil(distance);
    // A distância controla somente a cobertura; o preço continua vindo do bairro.
    const {data:tariffs,error:te}=await admin.from("ligfood_taxas_entrega_bairro").select("bairro,taxa,valor_entregador").eq("restaurante_id",rid).eq("ativo",true);
    if(te)throw te;
    const tariff=(tariffs||[]).find((t:any)=>norm(t.bairro)===norm(addr.bairro));
    if(!tariff)throw new Error("Este restaurante ainda não atende ao bairro "+addr.bairro+".");
    const taxaCliente=Number(tariff.taxa),valorEntregador=Number(tariff.valor_entregador);
    if(!Number.isFinite(taxaCliente)||taxaCliente<0||!Number.isFinite(valorEntregador)||valorEntregador<0)throw new Error("A taxa de entrega deste bairro ainda não está configurada corretamente pelo Master.");
    const {data:quote,error:qe}=await admin.from("ligfood_cotacoes_entrega").insert({user_id:u.user.id,cliente_id:client.id,restaurante_id:rid,endereco_id:eid,bairro:addr.bairro,distancia_km:Number(distance.toFixed(3)),km_faixa:km,taxa_cliente:taxaCliente,valor_entregador:valorEntregador}).select("id,bairro,distancia_km,km_faixa,taxa_cliente,expira_em").single();
    if(qe)throw qe;
    return new Response(JSON.stringify({success:true,cotacao_id:quote.id,bairro:quote.bairro,distancia_km:Number(quote.distancia_km),km_faixa:quote.km_faixa,taxa_cliente:Number(quote.taxa_cliente),valor_entregador:valorEntregador,limite_rota_km:limitKm,expira_em:quote.expira_em}),{status:200,headers:corsHeaders});
  } catch(e) {
    return new Response(JSON.stringify({error:e?.message||"Falha ao calcular a entrega."}),{status:400,headers:corsHeaders});
  }
});