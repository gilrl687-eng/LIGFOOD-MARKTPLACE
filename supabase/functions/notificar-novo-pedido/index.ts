// LIGFOOD — Push de novos pedidos para Master e restaurante parceiro.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:gilrl218@gmail.com";
const WEBHOOK_SECRET = Deno.env.get("LIGFOOD_WEBHOOK_SECRET")!;
const db = createClient(SUPABASE_URL, SERVICE_ROLE);

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });
  if (!WEBHOOK_SECRET || req.headers.get("x-ligfood-webhook-secret") !== WEBHOOK_SECRET) {
    return new Response("Não autorizado", { status: 401 });
  }
  try {
    const payload = await req.json();
    const pedido = payload?.record;
    if (payload?.type !== "INSERT" || payload?.table !== "pedidos" || payload?.schema !== "public" || !pedido?.id) {
      return Response.json({ ok: true, ignorado: true });
    }
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) throw new Error("Chaves VAPID não configuradas.");
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

    const mensagemMaster = JSON.stringify({
      title: "🔔 Novo pedido no LIGFOOD",
      body: "O pedido #" + pedido.id + " chegou e aguarda atendimento.",
      tag: "ligfood-pedido-" + pedido.id,
      url: "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/?v=2#area-master"
    });
    const { data: admins, error: adminError } = await db.from("admin_users").select("user_id");
    if (adminError) throw adminError;
    const adminIds = (admins || []).map((x: {user_id:string}) => x.user_id).filter(Boolean);
    let masterSent = 0;
    if (adminIds.length) {
      const { data: devices, error } = await db.from("push_subscriptions").select("endpoint,subscription").in("user_id", adminIds);
      if (error) throw error;
      for (const device of devices || []) {
        try { await webpush.sendNotification(device.subscription, mensagemMaster, {TTL:86400, urgency:"high"}); masterSent++; }
        catch (error: any) {
          if ([404,410].includes(error?.statusCode)) await db.from("push_subscriptions").delete().eq("endpoint",device.endpoint);
          else console.error("Falha push Master:",error?.statusCode||error?.message);
        }
      }
    }

    let partnerSent = 0;
    if (pedido.restaurante_id) {
      const { data: partnerDevices, error } = await db.from("push_subscriptions_restaurantes")
        .select("endpoint,subscription").eq("restaurante_id",pedido.restaurante_id);
      if (error) throw error;
      const partnerPayload = JSON.stringify({
        title: "🔔 Novo pedido no LIGFOOD",
        body: "Sua loja recebeu o pedido #" + pedido.id + ". Abra o portal para conferir.",
        tag: "ligfood-restaurante-pedido-" + pedido.id,
        url: "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/restaurantes/"
      });
      for (const device of partnerDevices || []) {
        try { await webpush.sendNotification(device.subscription,partnerPayload,{TTL:86400,urgency:"high"}); partnerSent++; }
        catch (error: any) {
          if ([404,410].includes(error?.statusCode)) await db.from("push_subscriptions_restaurantes").delete().eq("endpoint",device.endpoint);
          else console.error("Falha push parceiro:",error?.statusCode||error?.message);
        }
      }
    }
    return Response.json({ok:true,pedido_id:pedido.id,master_enviados:masterSent,parceiro_enviados:partnerSent});
  } catch (error: any) {
    console.error("Erro push novo pedido:",error?.message||error);
    return Response.json({ok:false,erro:"Falha ao processar notificações."},{status:500});
  }
});
