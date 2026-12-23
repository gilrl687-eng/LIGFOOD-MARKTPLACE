import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") || "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") || "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:ligfood@ligfood.app";
const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");

async function restaurantCoords(r: any) {
  if (r.precisao_localizacao === "exata" && Number.isFinite(Number(r.latitude)) && Number.isFinite(Number(r.longitude))) {
    return { lat: Number(r.latitude), lon: Number(r.longitude) };
  }
  const address = String(r.endereco || "").trim();
  const nums = [...address.matchAll(/\b\d+[a-z]?\b/gi)].map((m) => norm(m[0]));
  const house = nums.at(-1) || "";
  if (address.length < 15 || !house) throw new Error("Endereço do restaurante sem número ou incompleto; rota não confirmada.");
  const original = norm(address);
  let results: any[] = [];
  let found: any = null;
  const res = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=br&q=" + encodeURIComponent(address), {
    headers: { "Accept": "application/json", "Accept-Language": "pt-BR", "User-Agent": "LIGFOOD Marketplace automatic delivery dispatch" }
  }).catch(() => null);
  if (res?.ok) {
    results = await res.json();
    found = results.find((x: any) => {
      const a = x.address || {};
      const city = norm(a.city || a.town || a.municipality || a.village || "");
      const state = norm(a.state || "");
      const district = norm(a.suburb || a.neighbourhood || a.city_district || a.quarter || "");
      return city.length > 2 && original.includes(city) &&
        state.length > 2 && original.includes(state) &&
        district.length > 0 && original.includes(district) &&
        norm(a.house_number || "") === house;
    });
  }
  if (!found) {
    const photon = await fetch("https://photon.komoot.io/api/?limit=10&lang=pt&q=" + encodeURIComponent(address))
      .catch(() => null);
    if (photon?.ok) {
      const data = await photon.json();
      results = data.features || [];
      found = results.find((x: any) => {
        const p = x.properties || {};
        const city = norm(p.city || p.locality || "");
        const state = norm(p.state || "");
        const district = norm(p.district || p.suburb || "");
        return norm(p.country || "").includes("brasil") &&
          city.length > 2 && original.includes(city) &&
          state.length > 2 && original.includes(state) &&
          district.length > 0 && original.includes(district) &&
          norm(p.housenumber || "") === house;
      });
      if (found) found = { lat: found.geometry?.coordinates?.[1], lon: found.geometry?.coordinates?.[0] };
    }
  }
  if (!found) throw new Error("Não foi possível confirmar número, bairro, cidade e estado do restaurante no mapa.");
  const coords = { lat: Number(found.lat), lon: Number(found.lon) };
  if (!Number.isFinite(coords.lat) || !Number.isFinite(coords.lon)) throw new Error("Coordenadas do restaurante inválidas.");
  const { error } = await supabase.from("restaurantes").update({
    latitude: coords.lat, longitude: coords.lon, precisao_localizacao: "exata", localizacao_validada_em: new Date().toISOString()
  }).eq("id", r.id);
  if (error) throw error;
  return coords;
}

async function routeMotorcycle(from: {lat:number;lon:number}, to: {lat:number;lon:number}) {
  const payload = {
    locations: [{ lat: from.lat, lon: from.lon }, { lat: to.lat, lon: to.lon }],
    costing: "motorcycle",
    costing_options: { motorcycle: { top_speed: 100, use_highways: 0.35, use_trails: 0 } },
    units: "kilometers",
    language: "pt-BR"
  };
  const res = await fetch("https://valhalla1.openstreetmap.de/route?json=" + encodeURIComponent(JSON.stringify(payload)), {
    headers: { "Accept": "application/json" }
  });
  if (!res.ok) throw new Error("O serviço de cálculo de rota não respondeu corretamente.");
  const data = await res.json();
  const summary = data.trip?.legs?.[0]?.summary;
  const km = Number(summary?.length);
  const minutes = Number(summary?.time) / 60;
  if (!Number.isFinite(km) || km <= 0 || !Number.isFinite(minutes) || minutes <= 0) {
    throw new Error("O serviço não retornou uma rota de moto válida.");
  }
  return { km, minutes };
}

async function logEvent(pedidoId: number, tipo: string, mensagem: string, detalhes: Record<string, unknown> = {}) {
  const { error } = await supabase.from("ligfood_distribuicao_automatica_eventos").insert({
    pedido_id: pedidoId, tipo, mensagem, detalhes
  });
  if (error) console.error("Falha ao registrar evento de distribuição:", error.message);
}

async function notifyMaster(pedidoId: number, mensagem: string) {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return;
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    const { data: admins, error: adminError } = await supabase.from("admin_users").select("user_id");
    if (adminError || !admins?.length) return;
    const ids = admins.map((a: any) => a.user_id).filter(Boolean);
    if (!ids.length) return;
    const { data: devices, error } = await supabase.from("push_subscriptions").select("endpoint,subscription").in("user_id", ids);
    if (error || !devices?.length) return;
    const payload = JSON.stringify({
      title: "LIGFOOD — entrega aguardando",
      body: "Pedido #" + pedidoId + ": " + mensagem,
      tag: "ligfood-distribuicao-" + pedidoId,
      url: "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/?v=2#area-master"
    });
    for (const device of devices) {
      try {
        await webpush.sendNotification(device.subscription, payload, { TTL: 3600, urgency: "high" });
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) {
          await supabase.from("push_subscriptions").delete().eq("endpoint", device.endpoint);
        } else {
          console.error("Falha no push Master:", e?.message || e);
        }
      }
    }
  } catch (e: any) {
    console.error("Falha ao notificar Master:", e?.message || e);
  }
}


async function trySuggestGroupingForSecondOrder(pedidoBId: number) {
  const { data: pedidoB, error: bError } = await supabase.from("pedidos")
    .select("id,status,restaurante_id,cliente_id,endereco_id,entregador_id,status_aceite_entregador")
    .eq("id", pedidoBId).maybeSingle();
  if (bError) throw bError;
  if (!pedidoB || pedidoB.status !== "received" ||
      !pedidoB.endereco_id || !pedidoB.cliente_id) {
    return { held: false, motivo: "segundo_pedido_fora_da_etapa_inicial" };
  }
  const { data: pendingOffers, error: offersError } = await supabase.from("ligfood_ofertas_entrega")
    .select("id,tipo_distribuicao,entregador_id").eq("pedido_id", pedidoBId).eq("resultado", "pendente")
    .gt("expira_em", new Date().toISOString());
  if (offersError) throw offersError;
  // Oferta manual nunca é retirada. Uma atribuição só é elegível quando
  // pertence a uma oferta automática pendente ainda não aceita.
  if ((pendingOffers || []).some((offer: any) => offer.tipo_distribuicao === "manual")) {
    return { held: false, motivo: "segunda_entrega_ja_tem_oferta_manual_pendente" };
  }
  if (pedidoB.entregador_id !== null &&
      !(pedidoB.status_aceite_entregador === "pending" &&
        (pendingOffers || []).some((offer: any) =>
          offer.tipo_distribuicao === "automatica" &&
          Number(offer.entregador_id) === Number(pedidoB.entregador_id)))) {
    return { held: false, motivo: "segunda_entrega_ja_esta_atribuida_ou_aceita" };
  }

  const { data: firstOrders, error: firstError } = await supabase.from("pedidos")
    .select("id,cliente_id,endereco_id,entregador_id,status,status_aceite_entregador,restaurante_id")
    .eq("restaurante_id", pedidoB.restaurante_id).eq("status_aceite_entregador", "accepted")
    .not("entregador_id", "is", null).neq("id", pedidoBId)
    .not("status", "in", "(cancelled,delivered)").order("criado_em", { ascending: true });
  if (firstError) throw firstError;
  if (!firstOrders?.length) return { held: false, motivo: "nenhuma_primeira_entrega_compativel" };

  const { data: restaurant, error: restaurantError } = await supabase.from("restaurantes")
    .select("id,nome,endereco,latitude,longitude,precisao_localizacao,localizacao_validada_em,ativo")
    .eq("id", pedidoB.restaurante_id).maybeSingle();
  if (restaurantError) throw restaurantError;
  if (!restaurant || restaurant.ativo !== true) return { held: false, motivo: "restaurante_inativo_ou_ausente" };
  const restaurantPoint = await restaurantCoords(restaurant);

  const { data: addressB, error: addressBError } = await supabase.from("cliente_enderecos")
    .select("id,cliente_id,latitude,longitude,validado_em")
    .eq("id", pedidoB.endereco_id).eq("cliente_id", pedidoB.cliente_id)
    .not("validado_em", "is", null).maybeSingle();
  if (addressBError) throw addressBError;
  if (!addressB || !Number.isFinite(Number(addressB.latitude)) || !Number.isFinite(Number(addressB.longitude))) {
    return { held: false, motivo: "coordenadas_segundo_cliente_nao_validadas" };
  }
  const pointB = { lat: Number(addressB.latitude), lon: Number(addressB.longitude) };

  for (const pedidoA of firstOrders) {
    if (!pedidoA.endereco_id || !pedidoA.cliente_id || !pedidoA.entregador_id) continue;
    const { data: deliveryA, error: deliveryError } = await supabase.from("entregas")
      .select("id,status,aceito_em,retirado_em,retirada_confirmada_em,entregue_em,entregador_id")
      .eq("pedido_id", pedidoA.id).eq("entregador_id", pedidoA.entregador_id)
      .order("criado_em", { ascending: false }).limit(1).maybeSingle();
    if (deliveryError) throw deliveryError;
    if (!deliveryA || deliveryA.status !== "accepted" || !deliveryA.aceito_em ||
        deliveryA.retirado_em || deliveryA.retirada_confirmada_em || deliveryA.entregue_em) continue;

    const { data: addressA, error: addressAError } = await supabase.from("cliente_enderecos")
      .select("id,cliente_id,latitude,longitude,validado_em")
      .eq("id", pedidoA.endereco_id).eq("cliente_id", pedidoA.cliente_id)
      .not("validado_em", "is", null).maybeSingle();
    if (addressAError) throw addressAError;
    if (!addressA || !Number.isFinite(Number(addressA.latitude)) || !Number.isFinite(Number(addressA.longitude))) continue;

    const pointA = { lat: Number(addressA.latitude), lon: Number(addressA.longitude) };
    try {
      const [baseA, baseB, aToB, bToA] = await Promise.all([
        routeMotorcycle(restaurantPoint, pointA), routeMotorcycle(restaurantPoint, pointB),
        routeMotorcycle(pointA, pointB), routeMotorcycle(pointB, pointA)
      ]);
      const detourAAfterB = Math.max(0, baseB.km + bToA.km - baseA.km);
      const detourBAfterA = Math.max(0, baseA.km + aToB.km - baseB.km);
      const extraAAfterB = Math.max(0, baseB.minutes + bToA.minutes - baseA.minutes);
      const extraBAfterA = Math.max(0, baseA.minutes + aToB.minutes - baseB.minutes);
      const order = extraAAfterB <= extraBAfterA ? "A_DEPOIS_B" : "B_DEPOIS_A";

      const { data: evaluation, error: evaluationError } = await supabase.rpc("ligfood_registrar_sugestao_agrupamento", {
        p_pedido_a_id: pedidoA.id, p_pedido_b_id: pedidoB.id,
        p_entregador_id: pedidoA.entregador_id,
        p_distancia_clientes_km: Number(aToB.km.toFixed(3)),
        p_distancia_base_a_km: Number(baseA.km.toFixed(3)),
        p_distancia_base_b_km: Number(baseB.km.toFixed(3)),
        p_desvio_a_depois_b_km: Number(detourAAfterB.toFixed(3)),
        p_tempo_extra_a_depois_b_min: Number(extraAAfterB.toFixed(2)),
        p_desvio_b_depois_a_km: Number(detourBAfterA.toFixed(3)),
        p_tempo_extra_b_depois_a_min: Number(extraBAfterA.toFixed(2)),
        p_ordem_sugerida: order
      });
      if (evaluationError) throw evaluationError;
      if (evaluation?.criado && evaluation?.apto_tecnico === true) {
        await logEvent(pedidoBId, "agrupamento_aguardando_master",
          "Pedido compatível identificado; segundo pedido aguardando decisão do Master.",
          { pedido_a_id: pedidoA.id, avaliacao_id: evaluation.avaliacao_id, entregador_id: pedidoA.entregador_id });
        await notifyMaster(pedidoBId, "Há uma sugestão de agrupamento aguardando sua decisão.");
        return { held: true, avaliacao_id: evaluation.avaliacao_id, pedido_a_id: pedidoA.id };
      }
    } catch (e: any) {
      await logEvent(pedidoBId, "falha_avaliacao_agrupamento",
        "Não foi possível confirmar a rota para agrupamento; distribuição normal preservada.",
        { pedido_a_id: pedidoA.id, erro: e?.message || String(e) });
    }
  }
  return { held: false, motivo: "nenhuma_rota_apta_para_agrupamento" };
}

async function scanPendingSecondOrdersForAcceptedFirst(pedidoAId: number) {
  const { data: pedidoA, error: aError } = await supabase.from("pedidos")
    .select("id,restaurante_id,entregador_id,status,status_aceite_entregador")
    .eq("id", pedidoAId).maybeSingle();
  if (aError) throw aError;
  if (!pedidoA || !pedidoA.entregador_id || pedidoA.status_aceite_entregador !== "accepted" ||
      ["cancelled", "delivered"].includes(String(pedidoA.status))) return { avaliados: 0, retidos: 0 };
  const { data: pendingOrders, error: pendingError } = await supabase.from("pedidos")
    .select("id").eq("restaurante_id", pedidoA.restaurante_id)
    .eq("status", "received")
    .neq("id", pedidoAId).order("criado_em", { ascending: true });
  if (pendingError) throw pendingError;
  let held = 0;
  for (const candidate of pendingOrders || []) {
    const result = await trySuggestGroupingForSecondOrder(Number(candidate.id));
    if (result.held) held++;
  }
  return { avaliados: pendingOrders?.length || 0, retidos: held };
}

async function distribute(pedidoId: number) {
  // Avalia agrupamento antes de abrir nova oferta comum. Se houver uma oferta
  // automática pendente, a RPC de registro a retira com histórico e reserva B.
  const grouping = await trySuggestGroupingForSecondOrder(pedidoId);
  if (grouping.held) return { ok: true, status: 'aguardando_master_agrupamento', ...grouping };

  // Sem agrupamento apto, mantém a preparação e a distribuição normais.
  const { data: prepared, error: prepError } = await supabase.rpc("ligfood_preparar_proxima_oferta_automatica", { p_pedido_id: pedidoId });
  if (prepError) throw prepError;
  if (prepared?.bloqueado) return { ok: true, status: "bloqueado", motivo: prepared.motivo };

  const { data: pedido, error: pedidoError } = await supabase.from("pedidos")
    .select("id,status,entregador_id,status_aceite_entregador,valor_entregador,restaurante_id")
    .eq("id", pedidoId).maybeSingle();
  if (pedidoError) throw pedidoError;
  if (!pedido || pedido.status !== "received" || pedido.entregador_id !== null) {
    return { ok: true, status: "sem_acao", motivo: "Pedido não está aguardando atribuição automática." };
  }

  const { data: manualOffers, error: manualError } = await supabase.from("ligfood_ofertas_entrega")
    .select("id").eq("pedido_id", pedidoId).eq("tipo_distribuicao", "manual").limit(1);
  if (manualError) throw manualError;
  if (manualOffers?.length) return { ok: true, status: "controle_manual", motivo: "Pedido já passou por distribuição manual." };

  const { data: restaurant, error: restaurantError } = await supabase.from("restaurantes")
    .select("id,nome,endereco,latitude,longitude,precisao_localizacao,ativo")
    .eq("id", pedido.restaurante_id).maybeSingle();
  if (restaurantError) throw restaurantError;
  if (!restaurant || restaurant.ativo !== true) throw new Error("Restaurante não encontrado ou inativo.");
  const destination = await restaurantCoords(restaurant);

  const cutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const { data: gpsRows, error: gpsError } = await supabase.from("localizacoes_entregadores")
    .select("entregador_id,latitude,longitude,atualizado_em,online")
    .eq("online", true).gte("atualizado_em", cutoff).order("atualizado_em", { ascending: false });
  if (gpsError) throw gpsError;
  const latest = new Map<number, any>();
  for (const row of gpsRows || []) {
    if (!latest.has(Number(row.entregador_id))) latest.set(Number(row.entregador_id), row);
  }
  const ids = [...latest.keys()];
  if (!ids.length) {
    const msg = "Nenhum entregador tem GPS ONLINE atualizado nos últimos 2 minutos.";
    await logEvent(pedidoId, "sem_entregador_elegivel", msg);
    await notifyMaster(pedidoId, msg);
    return { ok: true, status: "aguardando", motivo: msg };
  }

  const { data: drivers, error: driversError } = await supabase.from("entregadores")
    .select("id,nome,ativo,disponivel").in("id", ids).eq("ativo", true).eq("disponivel", true);
  if (driversError) throw driversError;
  if (!drivers?.length) {
    const msg = "Não há entregador ativo e disponível com GPS atualizado.";
    await logEvent(pedidoId, "sem_entregador_elegivel", msg);
    await notifyMaster(pedidoId, msg);
    return { ok: true, status: "aguardando", motivo: msg };
  }

  const driverIds = drivers.map((d: any) => Number(d.id));
  const [{ data: activeOrders, error: activeError }, { data: priorOffers, error: offersError }] = await Promise.all([
    supabase.from("pedidos").select("entregador_id").in("entregador_id", driverIds)
      .in("status_aceite_entregador", ["pending", "accepted"]).not("status", "in", "(cancelled,delivered)").neq("id", pedidoId),
    supabase.from("ligfood_ofertas_entrega").select("entregador_id").eq("pedido_id", pedidoId)
  ]);
  if (activeError) throw activeError;
  if (offersError) throw offersError;
  const busy = new Set((activeOrders || []).map((x: any) => Number(x.entregador_id)));
  const alreadyOffered = new Set((priorOffers || []).map((x: any) => Number(x.entregador_id)));
  const candidates = drivers.filter((d: any) => !busy.has(Number(d.id)) && !alreadyOffered.has(Number(d.id)));
  if (!candidates.length) {
    const msg = "Todos os entregadores elegíveis já receberam oferta ou estão ocupados; o pedido continua aguardando.";
    await logEvent(pedidoId, "sem_proximo_entregador", msg, { elegiveis: driverIds.length });
    await notifyMaster(pedidoId, msg);
    return { ok: true, status: "aguardando", motivo: msg };
  }

  const routes: any[] = [];
  try {
    for (const driver of candidates) {
      const gps = latest.get(Number(driver.id));
      const origin = { lat: Number(gps.latitude), lon: Number(gps.longitude) };
      if (!Number.isFinite(origin.lat) || !Number.isFinite(origin.lon)) throw new Error("Coordenada GPS inválida de entregador elegível.");
      const route = await routeMotorcycle(origin, destination);
      if (route.km <= 10) routes.push({ driver, ...route });
    }
  } catch (e: any) {
    const msg = "Falha ao confirmar todas as rotas reais dos entregadores elegíveis. Nenhum entregador foi escolhido.";
    await logEvent(pedidoId, "falha_calculo_rota", msg, { erro: e?.message || String(e) });
    await notifyMaster(pedidoId, msg);
    return { ok: true, status: "aguardando", motivo: msg };
  }

  if (!routes.length) {
    const msg = "Nenhum entregador elegível está a até 10 km de rota real do restaurante.";
    await logEvent(pedidoId, "fora_do_raio", msg, { entregadores_consultados: candidates.length });
    await notifyMaster(pedidoId, msg);
    return { ok: true, status: "aguardando", motivo: msg };
  }
  routes.sort((a, b) => a.km - b.km || a.minutes - b.minutes);
  const chosen = routes[0];
  const { data: result, error: assignError } = await supabase.rpc("ligfood_registrar_oferta_automatica", {
    p_pedido_id: pedidoId,
    p_entregador_id: Number(chosen.driver.id),
    p_distancia_rota_km: Number(chosen.km.toFixed(3)),
    p_duracao_rota_minutos: Number(chosen.minutes.toFixed(2))
  });
  if (assignError) throw assignError;
  await logEvent(pedidoId, "oferta_enviada", "Oferta automática enviada ao entregador elegível mais próximo por rota real.", {
    entregador_id: Number(chosen.driver.id), distancia_rota_km: Number(chosen.km.toFixed(3)),
    duracao_rota_minutos: Number(chosen.minutes.toFixed(2))
  });
  return { ok: true, status: "oferta_enviada", ...result };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });
  const incomingSecret = req.headers.get("x-ligfood-webhook-secret") || "";
  const { data: webhookValid, error: webhookError } = await supabase.rpc("ligfood_validar_webhook_distribuicao", { p_secret: incomingSecret });
  if (webhookError || webhookValid !== true) return new Response("Não autorizado", { status: 401 });
  let payload: any = {};
  try {
    payload = await req.json();
    const record = payload?.record || {};
    const table = payload?.table;
    let pedidoId: number | null = null;
    if (payload?.schema === "public" && table === "pedidos" && record.status === "received" &&
        record.status_aceite_entregador === "accepted" && Number(record.entregador_id) > 0) {
      const result = await scanPendingSecondOrdersForAcceptedFirst(Number(record.id));
      return Response.json({ ok: true, status: "avaliacao_apos_aceite", ...result });
    } else if (payload?.schema === "public" && table === "pedidos" && record.status === "received") {
      pedidoId = Number(record.id);
    } else if (payload?.schema === "public" && table === "ligfood_ofertas_entrega" &&
      record.tipo_distribuicao === "automatica" && ["recusada", "expirada"].includes(record.resultado)) {
      pedidoId = Number(record.pedido_id);
    }
    if (!Number.isSafeInteger(pedidoId) || !pedidoId || pedidoId < 1) {
      return Response.json({ ok: true, ignorado: true });
    }
    const result = await distribute(pedidoId);
    return Response.json(result);
  } catch (e: any) {
    console.error("Erro na distribuição automática LIGFOOD:", e?.message || e);
    const pedidoId = Number(payload?.record?.id || payload?.record?.pedido_id);
    if (Number.isSafeInteger(pedidoId) && pedidoId > 0) {
      await logEvent(pedidoId, "erro_distribuicao", e?.message || "Falha na distribuição automática.");
      await notifyMaster(pedidoId, "A distribuição automática falhou e precisa de verificação no Master.");
    }
    return Response.json({ ok: false, erro: e?.message || "Falha na distribuição automática." }, { status: 500 });
  }
});