import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Limite simples por IP no processo atual. É uma proteção complementar; o gateway
// e eventuais controles de borda continuam necessários para limitar abuso distribuído.
const rateLimits = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 12;
const RATE_LIMIT_WINDOW_MS = 60_000;

function excedeuLimite(req: Request): boolean {
  const ip = req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "ip-desconhecido";
  const agora = Date.now();
  const atual = rateLimits.get(ip);
  if (!atual || atual.resetAt <= agora) {
    rateLimits.set(ip, { count: 1, resetAt: agora + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  atual.count++;
  return atual.count > RATE_LIMIT_MAX;
}

const ALLOWED_ORIGINS = new Set([
  "https://gilrl687-eng.github.io",
  "https://ligfood-previa-cliente-2026.gilrl218.workers.dev"
]);

function headers(req: Request) {
  const origin = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://gilrl687-eng.github.io",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8"
  };
}

function normalizar(value: unknown): string {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function resposta(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: headers(req) });
}

async function calcularRota(origem: {lat:number; lon:number}, destino: {lat:number; lon:number}) {
  const payload = {
    locations: [{ lat: origem.lat, lon: origem.lon }, { lat: destino.lat, lon: destino.lon }],
    costing: "motorcycle",
    costing_options: { motorcycle: { top_speed: 100, use_highways: 0.35, use_trails: 0 } },
    units: "kilometers",
    language: "pt-BR"
  };
  const url = "https://valhalla1.openstreetmap.de/route?json=" + encodeURIComponent(JSON.stringify(payload));
  let falha: unknown = null;
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      const response = await fetch(url, {
        headers: { "Accept": "application/json" },
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) {
        falha = new Error("Valhalla HTTP " + response.status);
        if (response.status < 500 && response.status !== 429) break;
        continue;
      }
      const route = await response.json();
      const distancia = Number(route?.trip?.legs?.[0]?.summary?.length);
      if (Number.isFinite(distancia) && distancia > 0) return distancia;
      falha = new Error("O serviço não retornou uma rota válida.");
    } catch (error) {
      falha = error;
    }
  }
  throw falha || new Error("Serviço de rotas indisponível.");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    const origin = req.headers.get("Origin") || "";
    if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Origem não autorizada.", { status: 403 });
    return new Response("ok", { headers: headers(req) });
  }
  if (req.method !== "POST") return resposta(req, { error: "Método não permitido." }, 405);

  const origin = req.headers.get("Origin") || "";
  if (origin && !ALLOWED_ORIGINS.has(origin)) return resposta(req, { error: "Origem não autorizada." }, 403);
  if (excedeuLimite(req)) {
    return resposta(req, {
      success: false,
      error: "Muitas consultas em pouco tempo. Aguarde um minuto e tente novamente."
    }, 429);
  }

  try {
    const body = await req.json();
    const latitude = Number(body?.latitude);
    const longitude = Number(body?.longitude);
    const bairro = String(body?.bairro || "").trim().slice(0, 120);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -23.60 || latitude > -23.30 ||
        longitude < -46.60 || longitude > -46.30 ||
        bairro.length < 2) {
      return resposta(req, { success: false, error: "Endereço ou bairro inválido. Confira os dados e tente novamente." }, 400);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !service) throw new Error("Configuração interna indisponível.");

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const [{ data: config, error: configError }, { data: tarifas, error: tarifasError }] = await Promise.all([
      admin.from("ligfood_configuracao_cobertura_entrega").select("limite_rota_km").eq("id", 1).single(),
      admin.from("ligfood_taxas_entrega_bairro")
        .select("restaurante_id,bairro,taxa,ativo,exige_poligono")
        .eq("ativo", true)
    ]);
    if (configError) throw configError;
    if (tarifasError) throw tarifasError;
    const limite = Number(config?.limite_rota_km);
    if (!Number.isFinite(limite) || limite <= 0) throw new Error("O limite de entrega não está configurado corretamente.");

    const tarifasBairro = (tarifas || []).filter((item: any) =>
      normalizar(item.bairro) === normalizar(bairro)
    );
    const ids = Array.from(new Set(tarifasBairro.map((item: any) => Number(item.restaurante_id))))
      .filter((id: number) => Number.isSafeInteger(id) && id > 0).slice(0, 6);

    if (!ids.length) {
      return resposta(req, { success: true, bairro, limite_rota_km: limite, restaurantes: [] });
    }

    const { data: restaurantes, error: restaurantesError } = await admin.from("restaurantes")
      .select("id,nome,ativo,latitude,longitude,precisao_localizacao")
      .in("id", ids).eq("ativo", true);
    if (restaurantesError) throw restaurantesError;

    const candidatos = (restaurantes || []).map((restaurante: any) => {
      const tarifa = tarifasBairro.find((item: any) => Number(item.restaurante_id) === Number(restaurante.id));
      return { restaurante, tarifa };
    }).filter((item: any) => item.tarifa);

    let falhasRota = 0;
    const resultados: any[] = [];
    // Consultar em sequência reduz a pressão sobre o serviço público de rotas.
    for (const { restaurante, tarifa } of candidatos) {
      const lat = Number(restaurante.latitude);
      const lon = Number(restaurante.longitude);
      if (restaurante.precisao_localizacao !== "exata" ||
          !Number.isFinite(lat) || !Number.isFinite(lon)) {
        resultados.push({
          restaurante_id: restaurante.id,
          nome: restaurante.nome,
          disponivel: false,
          motivo: "Localização do restaurante ainda não confirmada."
        });
        continue;
      }
      const { data: coberturaData, error: coberturaError } = await admin.rpc("ligfood_consultar_area_entrega", {
        p_restaurante_id: restaurante.id, p_latitude: latitude, p_longitude: longitude, p_bairro: bairro
      });
      if (coberturaError) throw coberturaError;
      const cobertura = Array.isArray(coberturaData) ? coberturaData[0] : coberturaData;
      if (!cobertura?.ok) {
        resultados.push({ restaurante_id: restaurante.id, nome: restaurante.nome, disponivel: false,
          motivo: cobertura?.mensagem || "Endereço fora da cobertura geográfica." });
        continue;
      }
      try {
        const distancia = await calcularRota({ lat, lon }, { lat: latitude, lon: longitude });
        const disponivel = distancia <= limite;
        resultados.push({
          restaurante_id: restaurante.id,
          nome: restaurante.nome,
          disponivel,
          distancia_km: Number(distancia.toFixed(3)),
          limite_rota_km: limite,
          taxa_cliente: Number(tarifa.taxa),
          motivo: disponivel ? null : "Fora do limite de entrega."
        });
      } catch (_error) {
        falhasRota++;
        resultados.push({
          restaurante_id: restaurante.id,
          nome: restaurante.nome,
          disponivel: false,
          temporariamente_indisponivel: true,
          motivo: "Não foi possível calcular a rota agora."
        });
      }
    }

    if (candidatos.length > 0 && falhasRota === candidatos.length) {
      return resposta(req, {
        success: false,
        error: "O serviço de rotas está temporariamente instável. Tente novamente em instantes."
      }, 503);
    }

    return resposta(req, {
      success: true,
      bairro,
      limite_rota_km: limite,
      consulta_parcial: falhasRota > 0,
      restaurantes: resultados
    });
  } catch (error) {
    console.error("LIGFOOD consulta antecipada:", error);
    return resposta(req, {
      success: false,
      error: error?.message || "Não foi possível consultar a entrega."
    }, 500);
  }
});
