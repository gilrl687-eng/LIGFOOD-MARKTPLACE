// LIGFOOD — PUSH EXCLUSIVO DE OFERTA PARA ENTREGADOR
// Supabase Edge Function: notificar-entrega-entregador
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:suporte@ligfood.com.br";
const WEBHOOK_SECRET = Deno.env.get("LIGFOOD_ENTREGADOR_WEBHOOK_SECRET") || "";
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE);

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });

  // A credencial pode chegar pelo cabeçalho personalizado do Webhook
  // ou pelo padrão Authorization: Bearer. A autenticação continua obrigatória.
  const secretConfigurado = WEBHOOK_SECRET.trim();
  const secretPersonalizado = (req.headers.get("x-ligfood-entregador-secret") || "").trim();
  const autorizacao = (req.headers.get("authorization") || "").trim();
  const secretBearer = autorizacao.replace(/^Bearer\s+/i, "").trim();
  const secretUrl = (new URL(req.url).searchParams.get("x-ligfood-entregador-secret") || "").trim();
  const credenciaisRecebidas = [secretPersonalizado, secretBearer, secretUrl].filter(Boolean);
  const autenticado = Boolean(secretConfigurado && credenciaisRecebidas.includes(secretConfigurado));

  if (!autenticado) {
    console.error("WEBHOOK_AUTH_DIAGNOSTIC", {
      secretConfigurado: Boolean(secretConfigurado),
      headerPersonalizadoRecebido: Boolean(secretPersonalizado),
      bearerRecebido: Boolean(secretBearer),
      parametroUrlRecebido: Boolean(secretUrl),
      credencialCorrespondente: false
    });
    return new Response("Não autorizado", { status: 401 });
  }

  try {
    const payload = await req.json();
    const pedido = payload?.record;
    const anterior = payload?.old_record;
    const atribuicaoNova = payload?.type === "UPDATE"
      && payload?.table === "pedidos"
      && payload?.schema === "public"
      && pedido?.id
      && pedido?.entregador_id
      && String(pedido.entregador_id) !== String(anterior?.entregador_id ?? "");

    if (!atribuicaoNova) return Response.json({ ok: true, ignorado: true });
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) throw new Error("Chaves VAPID não configuradas.");

    const { data: entregador, error: erroEntregador } = await supabase
      .from("entregadores")
      .select("id, auth_user_id, nome, ativo")
      .eq("id", pedido.entregador_id)
      .maybeSingle();
    if (erroEntregador) throw erroEntregador;
    if (!entregador || entregador.ativo !== true || !entregador.auth_user_id) {
      return Response.json({ ok: true, enviados: 0, motivo: "Entregador inativo ou sem usuário vinculado." });
    }

    const { data: dispositivos, error: erroDispositivos } = await supabase
      .from("push_subscriptions_entregadores")
      .select("endpoint, subscription")
      .eq("user_id", entregador.auth_user_id)
      .eq("entregador_id", entregador.id);
    if (erroDispositivos) throw erroDispositivos;
    if (!dispositivos?.length) return Response.json({ ok: true, enviados: 0 });

    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    const url = "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/entregador.html?pedido=" + encodeURIComponent(String(pedido.id));
    const mensagem = JSON.stringify({
      title: "🛵 Nova entrega no LIGFOOD",
      body: "Olá, " + (entregador.nome || "entregador") + "! Você recebeu uma oferta. Toque para abrir.",
      tag: "ligfood-entrega-" + pedido.id,
      pedido_id: pedido.id,
      url
    });

    let enviados = 0;
    let removidos = 0;
    for (const dispositivo of dispositivos) {
      try {
        await webpush.sendNotification(dispositivo.subscription, mensagem, { TTL: 86400, urgency: "high" });
        enviados++;
      } catch (erro: any) {
        const status = erro?.statusCode;
        if (status === 404 || status === 410) {
          await supabase.from("push_subscriptions_entregadores").delete().eq("endpoint", dispositivo.endpoint);
          removidos++;
        } else {
          console.error("Falha no push do entregador:", status || erro?.message || erro);
        }
      }
    }
    return Response.json({ ok: true, pedido_id: pedido.id, enviados, dispositivos_removidos: removidos });
  } catch (erro: any) {
    console.error("Erro no push do entregador:", erro?.message || erro);
    return Response.json({ ok: false, erro: "Falha ao processar aviso de entrega." }, { status: 500 });
  }
});
