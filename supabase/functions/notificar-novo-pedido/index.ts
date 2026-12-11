// =========================================================
// LIGFOOD — ENVIO DE NOTIFICAÇÕES PUSH
// Supabase Edge Function: notificar-novo-pedido
// =========================================================

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:gilrl218@gmail.com";
const WEBHOOK_SECRET = Deno.env.get("LIGFOOD_WEBHOOK_SECRET")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Método não permitido", { status: 405 });
  }

  if (!WEBHOOK_SECRET || req.headers.get("x-ligfood-webhook-secret") !== WEBHOOK_SECRET) {
    return new Response("Não autorizado", { status: 401 });
  }

  try {
    const payload = await req.json();
    const pedido = payload?.record;

    if (
      payload?.type !== "INSERT" ||
      payload?.table !== "pedidos" ||
      payload?.schema !== "public" ||
      !pedido?.id
    ) {
      return Response.json({ ok: true, ignorado: true });
    }

    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
      throw new Error("Chaves VAPID não configuradas.");
    }

    webpush.setVapidDetails(
      VAPID_SUBJECT,
      VAPID_PUBLIC_KEY,
      VAPID_PRIVATE_KEY
    );

    // Ofertas atribuídas: enviar somente ao cadastro do entregador correspondente.
    // Mantém a consulta administrativa abaixo independente.
    if (pedido.entregador_id) {
      const { data: entregador, error: erroEntregador } = await supabase
        .from("entregadores")
        .select("auth_user_id, nome")
        .eq("id", pedido.entregador_id)
        .eq("ativo", true)
        .maybeSingle();
      if (erroEntregador) throw erroEntregador;

      if (entregador?.auth_user_id) {
        const { data: dispositivosEntregador, error: erroDispositivosEntregador } = await supabase
          .from("push_subscriptions_entregadores")
          .select("endpoint, subscription")
          .eq("user_id", entregador.auth_user_id)
          .eq("entregador_id", pedido.entregador_id);
        if (erroDispositivosEntregador) throw erroDispositivosEntregador;

        const urlEntregador = "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/entregador.html?pedido=" + encodeURIComponent(String(pedido.id));
        const mensagemEntregador = JSON.stringify({
          title: "🛵 Nova entrega no LIGFOOD",
          body: "Olá, " + (entregador.nome || "entregador") + "! Uma entrega foi atribuída a você. Toque para abrir.",
          tag: "ligfood-entrega-" + pedido.id,
          pedido_id: pedido.id,
          url: urlEntregador
        });

        for (const dispositivo of dispositivosEntregador || []) {
          try {
            await webpush.sendNotification(dispositivo.subscription, mensagemEntregador, { TTL: 86400, urgency: "high" });
          } catch (erro: any) {
            const status = erro?.statusCode;
            if (status === 404 || status === 410) {
              await supabase.from("push_subscriptions_entregadores").delete().eq("endpoint", dispositivo.endpoint);
            } else {
              console.error("Falha no push do entregador:", status || erro?.message || erro);
            }
          }
        }
      }
    }

    // Enviar somente aos dispositivos vinculados a usuários
    // que possuem autorização na tabela administrativa.
    const { data: administradores, error: erroAdmins } = await supabase
      .from("admin_users")
      .select("user_id");

    if (erroAdmins) throw erroAdmins;

    const idsAdministradores = (administradores || [])
      .map((item: { user_id: string }) => item.user_id)
      .filter(Boolean);

    if (idsAdministradores.length === 0) {
      return Response.json({ ok: true, enviados: 0 });
    }

    const { data: dispositivos, error } = await supabase
      .from("push_subscriptions")
      .select("endpoint, subscription")
      .in("user_id", idsAdministradores);

    if (error) throw error;

    if (!dispositivos || dispositivos.length === 0) {
      return Response.json({ ok: true, enviados: 0 });
    }

    const urlPainel = "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/?v=2#area-master";
    const mensagem = JSON.stringify({
      title: "🔔 Novo pedido no LIGFOOD",
      body: "O pedido #" + pedido.id + " chegou e aguarda atendimento.",
      tag: "ligfood-pedido-" + pedido.id,
      url: urlPainel
    });

    let enviados = 0;
    let removidos = 0;

    for (const dispositivo of dispositivos) {
      try {
        await webpush.sendNotification(
          dispositivo.subscription,
          mensagem,
          { TTL: 86400, urgency: "high" }
        );
        enviados++;
      } catch (erro: any) {
        const status = erro?.statusCode;

        if (status === 404 || status === 410) {
          await supabase
            .from("push_subscriptions")
            .delete()
            .eq("endpoint", dispositivo.endpoint);
          removidos++;
        } else {
          console.error("Falha ao enviar push:", status || erro?.message || erro);
        }
      }
    }

    return Response.json({
      ok: true,
      pedido_id: pedido.id,
      enviados,
      dispositivos_removidos: removidos
    });

  } catch (erro: any) {
    console.error("Erro no envio push LIGFOOD:", erro?.message || erro);
    return Response.json(
      { ok: false, erro: "Falha ao processar notificação." },
      { status: 500 }
    );
  }
});
