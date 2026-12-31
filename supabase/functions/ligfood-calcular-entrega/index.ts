import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://gilrl687-eng.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};
const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");

function locateRestaurant(r: any) {
  const lat = Number(r.latitude);
  const lon = Number(r.longitude);
  if (r.precisao_localizacao !== "exata" ||
      r.latitude === null || r.latitude === undefined || String(r.latitude).trim() === "" ||
      r.longitude === null || r.longitude === undefined || String(r.longitude).trim() === "" ||
      !Number.isFinite(lat) || !Number.isFinite(lon) ||
      lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw new Error("A localização exata do restaurante ainda não foi confirmada pelo Master. Confira e salve o marcador no painel antes de calcular a entrega.");
  }
  return { lat, lon };
}

Deno.serve(async (req:Request) => {
  if(req.method==="OPTIONS") return new Response("ok",{headers:corsHeaders});
  if(req.method!=="POST") return new Response(JSON.stringify({error:"Método não permitido."}),{status:405,headers:corsHeaders});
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
      admin.from("cliente_enderecos").select("id,cliente_id,auth_user_id,bairro,latitude,longitude,precisao,ativo").eq("id",eid).maybeSingle()
    ]);
    if(ce)throw ce;if(re)throw re;if(ae)throw ae;
    if(!client)throw new Error("Cadastro do cliente não encontrado.");
    if(!r||r.ativo!==true)throw new Error("Restaurante indisponível.");
    if(!addr||addr.ativo!==true||addr.cliente_id!==client.id||addr.auth_user_id!==u.user.id)throw new Error("Endereço não pertence à sua conta ou está inativo.");
    if(addr.precisao!=="exata")throw new Error("Este endereço ainda está com localização aproximada. Confirme o ponto no mapa antes de calcular a entrega.");
    const lat=Number(addr.latitude),lon=Number(addr.longitude);
    if(addr.latitude===null||addr.latitude===undefined||String(addr.latitude).trim()===""||
       addr.longitude===null||addr.longitude===undefined||String(addr.longitude).trim()===""||
       !Number.isFinite(lat)||!Number.isFinite(lon)||!String(addr.bairro||"").trim())throw new Error("Valide o endereço do cliente novamente.");
    const origin=locateRestaurant(r);
    const payload={locations:[{lat:origin.lat,lon:origin.lon},{lat,lon}],costing:"motorcycle",costing_options:{motorcycle:{top_speed:100,use_highways:0.35,use_trails:0}},units:"kilometers",language:"pt-BR"};
    const routeUrl="https://valhalla1.openstreetmap.de/route?json="+encodeURIComponent(JSON.stringify(payload));
    let route:any=null;
    let falhaRota:unknown=null;
    // O servidor público do Valhalla pode perder conexões HTTP/2 temporariamente.
    // Tenta novamente antes de informar indisponibilidade; nunca substitui por linha reta.
    for(let tentativa=1;tentativa<=3;tentativa++){
      try{
        const routeRes=await fetch(routeUrl,{headers:{"Accept":"application/json"},signal:AbortSignal.timeout(15000)});
        if(!routeRes.ok){
          falhaRota=new Error("Valhalla HTTP "+routeRes.status);
          if(routeRes.status<500&&routeRes.status!==429)break;
        }else{
          route=await routeRes.json();
          falhaRota=null;
          break;
        }
      }catch(erro){
        falhaRota=erro;
      }
      if(tentativa<3) await new Promise(resolve=>setTimeout(resolve,500*tentativa));
    }
    if(!route) {
      console.error("Valhalla indisponível após 3 tentativas:",falhaRota);
      throw new Error("O serviço de rotas está temporariamente instável. Tente novamente em instantes.");
    }
    const distance=Number(route.trip?.legs?.[0]?.summary?.length);
    if(!Number.isFinite(distance)||distance<=0)throw new Error("Não foi possível calcular a rota pelas ruas.");
    const {data:coverage,error:coverageError}=await admin.from("ligfood_configuracao_cobertura_entrega").select("limite_rota_km").eq("id",1).single();
    if(coverageError) throw new Error("Não foi possível confirmar o limite de cobertura. Tente novamente.");
    const limitKm=Number(coverage.limite_rota_km);
    if(!Number.isFinite(limitKm)||limitKm<=0) throw new Error("Configuração de cobertura inválida. Contate o Master.");
    if(distance>limitKm) {
      return new Response(JSON.stringify({success:false,fora_da_cobertura:true,error:"Entrega indisponível para este endereço",distancia_km:Number(distance.toFixed(3)),limite_rota_km:limitKm}),{status:422,headers:corsHeaders});
    }
    const {data:areaData,error:areaError}=await admin.rpc("ligfood_consultar_area_entrega",{
      p_restaurante_id:rid,p_latitude:lat,p_longitude:lon,p_bairro:addr.bairro
    });
    if(areaError) throw new Error("Não foi possível confirmar a cobertura geográfica. Tente novamente.");
    const area=Array.isArray(areaData)?areaData[0]:areaData;
    if(!area?.ok) throw new Error(area?.mensagem||"Este endereço está fora da área de entrega autorizada pelo Master.");
    const bairroValidado=String(area.bairro||"").trim();
    const taxaCliente=Number(area.taxa),valorEntregador=Number(area.valor_entregador);
    if(!bairroValidado||!Number.isFinite(taxaCliente)||taxaCliente<0||!Number.isFinite(valorEntregador)||valorEntregador<0)
      throw new Error("A tarifa desta área ainda não está configurada corretamente pelo Master.");
    const km=Math.ceil(distance);
    const {data:quote,error:qe}=await admin.from("ligfood_cotacoes_entrega").insert({user_id:u.user.id,cliente_id:client.id,restaurante_id:rid,endereco_id:eid,bairro:bairroValidado,distancia_km:Number(distance.toFixed(3)),km_faixa:km,taxa_cliente:taxaCliente,valor_entregador:valorEntregador}).select("id,bairro,distancia_km,km_faixa,taxa_cliente,expira_em").single();
    if(qe)throw qe;
    return new Response(JSON.stringify({success:true,cotacao_id:quote.id,bairro:quote.bairro,distancia_km:Number(quote.distancia_km),km_faixa:quote.km_faixa,taxa_cliente:Number(quote.taxa_cliente),valor_entregador:valorEntregador,limite_rota_km:limitKm,expira_em:quote.expira_em}),{status:200,headers:corsHeaders});
  } catch(e) {
    return new Response(JSON.stringify({error:e?.message||"Falha ao calcular a entrega."}),{status:400,headers:corsHeaders});
  }
});