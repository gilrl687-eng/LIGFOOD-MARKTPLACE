import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
const URL=Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY=Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY=Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT=Deno.env.get("VAPID_SUBJECT")||"mailto:suporte@ligfood.com.br";
const db=createClient(URL,SERVICE_ROLE);
const corsHeaders={"Access-Control-Allow-Origin":"https://gilrl687-eng.github.io","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return new Response("Método não permitido",{status:405,headers:corsHeaders});
 try{
  const auth=req.headers.get("Authorization")||"";
  const token=auth.replace(/^Bearer\\s+/i,"");
  if(!token)return new Response("Não autorizado",{status:401,headers:corsHeaders});
  const {data:userData,error:userError}=await db.auth.getUser(token);
  if(userError||!userData?.user)return new Response("Não autorizado",{status:401,headers:corsHeaders});
  const {data:admin,error:adminError}=await db.from("admin_users").select("user_id").eq("user_id",userData.user.id).maybeSingle();
  if(adminError||!admin)return new Response("Acesso restrito ao Master",{status:403,headers:corsHeaders});
  const body=await req.json();
  const publico=body?.publico==="entregadores"?"entregadores":body?.publico==="restaurantes"?"restaurantes":"";
  const tipo=["normal","app_update","aviso","manutencao","novidade"].includes(body?.tipo)?body.tipo:"normal";
  const title=String(body?.titulo||"").trim().slice(0,70);
  const message=String(body?.mensagem||"").trim().slice(0,220);
  const teste=body?.teste===true;
  const recipientId=body?.destinatario_id==null?null:Number(body.destinatario_id);
  if(!publico||!title||!message||(recipientId!==null&&(!Number.isInteger(recipientId)||recipientId<=0)))
   return Response.json({ok:false,erro:"Informe público, título, mensagem e destinatário válido."},{status:400,headers:corsHeaders});
  if(!VAPID_PUBLIC_KEY||!VAPID_PRIVATE_KEY)throw new Error("Chaves VAPID não configuradas.");
  webpush.setVapidDetails(VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY);
  let devices:any[]=[];
  let recipientName=teste?"Dispositivos do Master":recipientId===null?(publico==="entregadores"?"Todos os entregadores ativos":"Todos os restaurantes ativos"):"Destinatário selecionado";
  if(teste){
   const {data:found,error}=await db.from("push_subscriptions").select("endpoint,subscription").eq("user_id",userData.user.id);
   if(error)throw error;
   devices=found||[];
  }else if(publico==="restaurantes"){
   let query:any=db.from("push_subscriptions_restaurantes").select("endpoint,subscription,restaurante_id");
   if(recipientId!==null){
    query=query.eq("restaurante_id",recipientId);
    const {data:shop,error}=await db.from("restaurantes").select("id,nome").eq("id",recipientId).maybeSingle();
    if(error)throw error;
    if(!shop)return Response.json({ok:false,erro:"Restaurante não encontrado."},{status:404,headers:corsHeaders});
    recipientName=shop.nome||recipientName;
   }else{
    const {data:shops,error}=await db.from("restaurantes").select("id").eq("ativo",true);
    if(error)throw error;
    const ids=(shops||[]).map((x:any)=>x.id);
    if(!ids.length)query=null;
    else query=query.in("restaurante_id",ids);
   }
   if(query){const {data:found,error}=await query;if(error)throw error;devices=found||[];}
  }else{
   let query:any=db.from("push_subscriptions_entregadores").select("endpoint,subscription,entregador_id");
   if(recipientId!==null){
    query=query.eq("entregador_id",recipientId);
    const {data:person,error}=await db.from("entregadores").select("id,nome").eq("id",recipientId).maybeSingle();
    if(error)throw error;
    if(!person)return Response.json({ok:false,erro:"Entregador não encontrado."},{status:404,headers:corsHeaders});
    recipientName=person.nome||recipientName;
   }else{
    const {data:people,error}=await db.from("entregadores").select("id").eq("ativo",true);
    if(error)throw error;
    const ids=(people||[]).map((x:any)=>x.id);
    if(!ids.length)query=null;
    else query=query.in("entregador_id",ids);
   }
   if(query){const {data:found,error}=await query;if(error)throw error;devices=found||[];}
  }
  let sent=0,removed=0,failed=0;
  const payload=JSON.stringify({title,body:message,type:tipo,isUpdate:tipo==="app_update",tag:"ligfood-master-"+crypto.randomUUID(),url:publico==="entregadores"?"https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/entregador-teste.html":"https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/restaurantes/"});
  for(const device of devices){
   try{await webpush.sendNotification(device.subscription,payload,{TTL:86400,urgency:"normal"});sent++;}
   catch(error:any){
    if([404,410].includes(error?.statusCode)){
     const table=teste?"push_subscriptions":publico==="entregadores"?"push_subscriptions_entregadores":"push_subscriptions_restaurantes";
     await db.from(table).delete().eq("endpoint",device.endpoint);removed++;
    }else{failed++;console.error("Falha no push Master:",error?.statusCode||error?.message);}
   }
  }
  const {error:historyError}=await db.from("ligfood_push_historico").insert({publico,destinatario_id:teste?null:recipientId,destinatario_nome:recipientName,tipo:tipo==="app_update"?"app_update":"normal",titulo:title,mensagem:message,teste,dispositivos_encontrados:devices.length,enviados:sent,removidos:removed,falhas:failed,enviado_por:userData.user.id});
  if(historyError)console.error("Não foi possível gravar histórico de push:",historyError.message);
  return Response.json({ok:true,dispositivos:devices.length,enviados:sent,removidos,falhas:failed,historico:!historyError},{headers:corsHeaders});
 }catch(error:any){
  console.error("Erro no comunicado Master:",error?.message||error);
  return Response.json({ok:false,erro:"Não foi possível enviar o comunicado."},{status:500,headers:corsHeaders});
 }
});
