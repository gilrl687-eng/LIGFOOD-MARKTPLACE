import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:gilrl218@gmail.com";
const db = createClient(URL,SERVICE_ROLE);

const corsHeaders = {
 "Access-Control-Allow-Origin": "https://gilrl687-eng.github.io",
 "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
 "Access-Control-Allow-Methods": "POST, OPTIONS"
};
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return new Response("Método não permitido",{status:405,headers:corsHeaders});
 try{
  const auth=req.headers.get("Authorization")||"";
  const token=auth.replace(/^Bearer\s+/i,"");
  if(!token)return new Response("Não autorizado",{status:401,headers:corsHeaders});
  const {data:userData,error:userError}=await db.auth.getUser(token);
  if(userError||!userData?.user)return new Response("Não autorizado",{status:401,headers:corsHeaders});
  const {data:admin,error:adminError}=await db.from("admin_users").select("user_id").eq("user_id",userData.user.id).maybeSingle();
  if(adminError||!admin)return new Response("Acesso restrito ao Master",{status:403,headers:corsHeaders});
  const body=await req.json();
  const title=String(body?.titulo||"").trim().slice(0,70);
  const message=String(body?.mensagem||"").trim().slice(0,220);
  const type=body?.tipo==="app_update"?"app_update":"normal";
  const restaurantId=body?.restaurante_id==null?null:Number(body.restaurante_id);
  if(!title||!message|| (restaurantId!==null&&(!Number.isInteger(restaurantId)||restaurantId<=0))){
   return Response.json({ok:false,erro:"Informe título, mensagem e um destino válido."},{status:400,headers:corsHeaders});
  }
  if(!VAPID_PUBLIC_KEY||!VAPID_PRIVATE_KEY)throw new Error("Chaves VAPID não configuradas.");
  webpush.setVapidDetails(VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY);
  let query=db.from("push_subscriptions_restaurantes").select("endpoint,subscription,restaurante_id");
  if(restaurantId!==null)query=query.eq("restaurante_id",restaurantId);
  else{
   const {data:shops,error}=await db.from("restaurantes").select("id").eq("ativo",true);
   if(error)throw error;
   const ids=(shops||[]).map((x:any)=>x.id);
   if(!ids.length)return Response.json({ok:true,enviados:0,observacao:"Nenhuma loja ativa."},{headers:corsHeaders});
   query=query.in("restaurante_id",ids);
  }
  const {data:devices,error}=await query;
  if(error)throw error;
  let sent=0,removed=0;
  const payload=JSON.stringify({title,body:message,type,tag:"ligfood-comunicado-"+crypto.randomUUID(),url:"https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/restaurantes/"});
  for(const device of devices||[]){
   try{await webpush.sendNotification(device.subscription,payload,{TTL:86400,urgency:"normal"});sent++;}
   catch(error:any){
    if([404,410].includes(error?.statusCode)){await db.from("push_subscriptions_restaurantes").delete().eq("endpoint",device.endpoint);removed++;}
    else console.error("Falha no comunicado push:",error?.statusCode||error?.message);
   }
  }
  return Response.json({ok:true,enviados:sent,dispositivos_removidos:removed},{headers:corsHeaders});
 }catch(error:any){
  console.error("Erro no comunicado Master:",error?.message||error);
  return Response.json({ok:false,erro:"Não foi possível enviar o comunicado."},{status:500,headers:corsHeaders});
 }
});
