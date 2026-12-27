import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://gilrl687-eng.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};

function normalizar(valor: unknown): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function ruaCompativel(esperada: string, encontrada: string): boolean {
  const limpar = (s: string) => normalizar(s)
    .replace(/\b(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const a = limpar(esperada);
  const b = limpar(encontrada);
  return Boolean(a && b && a === b);
}

function bairroDoResultado(a: Record<string, string>): string {
  return String(a.suburb || a.neighbourhood || a.city_district || a.quarter || a.district || "");
}

// Compara "Ponte Alta" e "Jardim Ponte Alta", preservando a exigência
// de correspondência do bairro quando o serviço de mapas o informa.
function bairroCompativel(informado: string, encontrado: string): boolean {
  const limpar = (valor: string) => normalizar(valor)
    .replace(/^jardim\s+/, "")
    .replace(/^jd\s+/, "")
    .trim();
  const a = limpar(informado);
  const b = limpar(encontrado);
  return Boolean(a && b && a === b);
}

async function geocodificar(rua: string, numero: string, bairro: string, cidade: string, uf: string) {
  const consulta = [rua, numero, bairro, cidade, uf, "Brasil"].join(", ");
  let candidatos: Array<{lat: number; lon: number; address: Record<string,string>; display_name: string}> = [];

  // Primeiro tenta Nominatim. Se estiver indisponível, usa Photon como
  // serviço alternativo para não transformar uma falha externa em bloqueio.
  try {
    const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&countrycodes=br&q=" + encodeURIComponent(consulta);
    const resposta = await fetch(url, {
      headers: {
        "Accept": "application/json",
        "Accept-Language": "pt-BR",
        "User-Agent": "LIGFOOD Marketplace (https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/)",
        "Referer": "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/"
      }
    });
    if (resposta.ok) {
      const resultados = await resposta.json();
      candidatos = (Array.isArray(resultados) ? resultados : []).map((item: any) => ({
        lat: Number(item.lat), lon: Number(item.lon),
        address: item.address || {}, display_name: item.display_name || consulta
      }));
    } else {
      console.error("Nominatim indisponível; HTTP", resposta.status);
    }
  } catch (erro) {
    console.error("Falha ao consultar Nominatim:", erro);
  }

  const limparBairro = (valor: string) => normalizar(valor).replace(/^jardim\\s+/, "").replace(/^jd\\s+/, "").trim();
  const corresponde = (item: {lat:number; lon:number; address:Record<string,string>}) => {
    const a = item.address || {};
    const via = String(a.road || a.pedestrian || a.residential || "");
    const bairroMapa = String(a.suburb || a.neighbourhood || a.city_district || a.quarter || a.district || "");
    const cidadeMapa = String(a.city || a.town || a.village || a.municipality || "");
    const estadoMapa = String(a.state || "");
    const cidadeOk = Boolean(cidadeMapa) && (
      normalizar(cidade).includes(normalizar(cidadeMapa)) ||
      normalizar(cidadeMapa).includes(normalizar(cidade))
    );
    const bairroOk = Boolean(bairroMapa) && limparBairro(bairro) === limparBairro(bairroMapa);
    const estadoEsperado = normalizar(uf) === "sp" ? "sao paulo" : normalizar(uf);
    const estadoOk = Boolean(estadoMapa) && normalizar(estadoMapa) === estadoEsperado;
    const numeroOk = Boolean(a.house_number) && normalizar(String(a.house_number)) === normalizar(numero);
    return ruaCompativel(rua, via) && bairroOk && cidadeOk && estadoOk && numeroOk &&
      Number.isFinite(item.lat) && Number.isFinite(item.lon);
  };

  // Se o primeiro provedor responder, mas não localizar o endereço exato,
  // tenta o segundo antes de concluir que o endereço não foi encontrado.
  if (!candidatos.some(corresponde)) {
    try {
      const photonUrl = "https://photon.komoot.io/api/?limit=8&lang=pt&q=" + encodeURIComponent(consulta);
      const respostaPhoton = await fetch(photonUrl, { headers: { "Accept": "application/json", "Accept-Language": "pt-BR", "User-Agent": "LIGFOOD Marketplace (https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/)", "Referer": "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/" } });
      if (respostaPhoton.ok) {
        const dadosPhoton = await respostaPhoton.json();
        const photon = (dadosPhoton.features || []).map((feature: any) => {
          const p = feature.properties || {};
          return {
            lat: Number(feature.geometry?.coordinates?.[1]),
            lon: Number(feature.geometry?.coordinates?.[0]),
            address: {
              road: p.street || p.name || "",
              house_number: p.housenumber || "",
              suburb: p.district || p.suburb || p.locality || "",
              neighbourhood: p.neighbourhood || "",
              city: p.city || p.town || p.county || "",
              state: p.state || "",
              postcode: p.postcode || ""
            },
            display_name: [p.name, p.street, p.housenumber, p.district, p.city, p.state].filter(Boolean).join(", ") || consulta
          };
        });
        candidatos = candidatos.concat(photon);
      } else {
        console.error("Photon indisponível; HTTP", respostaPhoton.status);
      }
    } catch (erro) {
      console.error("Falha ao consultar Photon:", erro);
    }
  }

  for (const item of candidatos) {
    const a = item.address || {};
    const via = String(a.road || a.pedestrian || a.residential || "");
    const bairroMapa = String(a.suburb || a.neighbourhood || a.city_district || a.quarter || a.district || "");
    const cidadeMapa = String(a.city || a.town || a.village || a.municipality || "");
    const estadoMapa = String(a.state || "");
    const cidadeOk = Boolean(cidadeMapa) && (
      normalizar(cidade).includes(normalizar(cidadeMapa)) ||
      normalizar(cidadeMapa).includes(normalizar(cidade))
    );
    const bairroOk = Boolean(bairroMapa) && limparBairro(bairro) === limparBairro(bairroMapa);
    const estadoEsperado = normalizar(uf) === "sp" ? "sao paulo" : normalizar(uf);
    const estadoOk = Boolean(estadoMapa) && normalizar(estadoMapa) === estadoEsperado;

    if (ruaCompativel(rua, via) && bairroOk && cidadeOk && estadoOk &&
        Number.isFinite(item.lat) && Number.isFinite(item.lon)) {
      const numMapa = String(a.house_number || "");
      const cepEncontrado = String(a.postcode || "").replace(/\D/g, "");
      return {
        latitude: item.lat,
        longitude: item.lon,
        cep: /^\d{8}$/.test(cepEncontrado) ? cepEncontrado : null,
        precisao: numMapa && normalizar(numMapa) === normalizar(numero) ? "exata" : "aproximada",
        endereco_mapa: item.display_name || consulta
      };
    }
  }
  throw new Error("Não localizamos esse endereço com segurança. Confira rua, número e bairro.");
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Método não permitido." }), { status: 405, headers: corsHeaders });
  }

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Entre na sua conta para salvar um endereço." }), { status: 401, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: authData, error: authError } = await authClient.auth.getUser();
    if (authError || !authData.user) {
      return new Response(JSON.stringify({ error: "Sua sessão expirou. Entre novamente." }), { status: 401, headers: corsHeaders });
    }

    const body = await req.json();
    const rua = String(body.rua || "").trim().slice(0, 160);
    const numero = String(body.numero || "").trim().slice(0, 20);
    const bairro = String(body.bairro || "").trim().slice(0, 100);
    const cidade = String(body.cidade || "Guarulhos").trim().slice(0, 100);
    const estado = String(body.estado || "SP").trim().toUpperCase();
    const apelido = String(body.apelido || "Meu endereço").trim().slice(0, 40) || "Meu endereço";
    const complemento = String(body.complemento || "").trim().slice(0, 120) || null;

    if (!rua || !numero || !bairro || !cidade || !/^[A-Z]{2}$/.test(estado)) {
      throw new Error("Informe rua, número, bairro e cidade para localizar o endereço.");
    }

    const local = await geocodificar(rua, numero, bairro, cidade, estado);
    if (local.precisao !== "exata") throw new Error("Não foi possível confirmar o número exato no mapa. Confira rua e número antes de continuar.");
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: cliente, error: clienteError } = await admin
      .from("clientes")
      .select("id")
      .eq("auth_user_id", authData.user.id)
      .maybeSingle();

    if (clienteError) throw clienteError;
    if (!cliente) throw new Error("Seu cadastro de cliente não foi encontrado. Atualize sua conta e tente novamente.");

    const { data: endereco, error: insertError } = await admin
      .from("cliente_enderecos")
      .insert({
        cliente_id: cliente.id,
        auth_user_id: authData.user.id,
        apelido,
        cep: local.cep,
        rua,
        numero,
        bairro,
        cidade,
        estado,
        complemento,
        latitude: local.latitude,
        longitude: local.longitude,
        precisao: local.precisao,
        ativo: true
      })
      .select("id,apelido,cep,rua,numero,bairro,cidade,estado,complemento,latitude,longitude,precisao")
      .single();

    if (insertError) throw insertError;

    return new Response(JSON.stringify({ success: true, endereco, endereco_mapa: local.endereco_mapa }), { status: 200, headers: corsHeaders });
  } catch (error) {
    console.error("LIGFOOD validar-endereco:", error);
    return new Response(JSON.stringify({ error: error?.message || "Não foi possível validar este endereço." }), { status: 400, headers: corsHeaders });
  }
});