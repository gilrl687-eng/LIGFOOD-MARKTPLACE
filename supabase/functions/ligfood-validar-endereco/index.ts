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
  // district/city_district são níveis administrativos, não bairros locais.
  return String(a.neighbourhood || a.quarter || a.suburb || "");
}

async function identificarEnderecoGps(latitude: number, longitude: number): Promise<{ rua: string; numero: string; bairro: string }> {
  const url = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=" +
    encodeURIComponent(String(latitude)) + "&lon=" + encodeURIComponent(String(longitude));
  const headers = {
    "Accept": "application/json",
    "Accept-Language": "pt-BR",
    "User-Agent": "LIGFOOD Marketplace (https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/)",
    "Referer": "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/"
  };

  // Primeiro tenta Nominatim. Se falhar ou não retornar rua e número,
  // tenta Photon como alternativa, sem inventar dados do endereço.
  let endereco: Record<string, unknown> = {};
  try {
    const resposta = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
    if (resposta.ok) {
      const resultado = await resposta.json();
      endereco = resultado?.address || {};
    } else {
      console.error("Nominatim reverse indisponível; HTTP", resposta.status);
    }
  } catch (erro) {
    console.error("Falha ao consultar Nominatim reverse:", erro);
  }

  let rua = String(endereco.road || endereco.pedestrian || endereco.residential || endereco.footway || "").trim();
  let numero = String(endereco.house_number || "").trim();
  let bairro = bairroDoResultado(endereco as Record<string, string>);

  if (!rua || !numero || !bairro) {
    try {
      const photonUrl = "https://photon.komoot.io/reverse?lat=" +
        encodeURIComponent(String(latitude)) + "&lon=" + encodeURIComponent(String(longitude)) + "&lang=pt";
      const respostaPhoton = await fetch(photonUrl, {
        headers: { "Accept": "application/json", "Accept-Language": "pt-BR" },
        signal: AbortSignal.timeout(10000)
      });
      if (respostaPhoton.ok) {
        const dados = await respostaPhoton.json();
        const propriedades = dados?.features?.[0]?.properties || {};
        rua = rua || String(propriedades.street || propriedades.name || "").trim();
        numero = numero || String(propriedades.housenumber || "").trim();
        bairro = bairro || String(propriedades.neighbourhood || propriedades.quarter || propriedades.suburb || propriedades.district || "").trim();
        if (!endereco.city && !endereco.town && !endereco.village) {
          endereco.city = propriedades.city || propriedades.town || propriedades.county || "";
        }
        if (!endereco.state) endereco.state = propriedades.state || "";
      } else {
        console.error("Photon reverse indisponível; HTTP", respostaPhoton.status);
      }
    } catch (erro) {
      console.error("Falha ao consultar Photon reverse:", erro);
    }
  }

  const cidadeMapa = String(endereco.city || endereco.town || endereco.village || endereco.municipality || "");
  const estadoMapa = String(endereco.state || "");
  if (!normalizar(cidadeMapa).includes("guarulhos") ||
      !normalizar(estadoMapa).includes("sao paulo")) {
    throw new Error("O ponto selecionado não foi identificado em Guarulhos-SP. Confira a localização.");
  }
  return { rua, numero, bairro };
}

// Compara "Ponte Alta" e "Jardim Ponte Alta", preservando a exigência
// de correspondência do bairro quando o serviço de mapas o informa.
function bairroCompativel(informado: string, encontrado: string): boolean {
  // Só aceita variações de nome do mesmo bairro.
  // Bairros vizinhos (Ponte Alta, Bonsucesso e Presidente Dutra) não são equivalentes.
  const limpar = (valor: string) => normalizar(valor)
    .replace(/^jardim\s+/, "")
    .replace(/^jd\s+/, "")
    .trim();
  const a = limpar(informado);
  const b = limpar(encontrado);
  if (!a || !b) return false;
  if (a === b) return true;

  // "Bonsucesso" é usado como forma curta para estes nomes do mesmo setor.
  const familiaBonsucesso = new Set([
    "bonsucesso", "bom sucesso", "nova bonsucesso", "vila nova bonsucesso"
  ]);
  return familiaBonsucesso.has(a) && familiaBonsucesso.has(b);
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

  const limparBairro = (valor: string) => normalizar(valor).replace(/^jardim\s+/, "").replace(/^jd\s+/, "").trim();
  const corresponde = (item: {lat:number; lon:number; address:Record<string,string>}) => {
    const a = item.address || {};
    const via = String(a.road || a.pedestrian || a.residential || "");
    const bairroMapa = String(a.neighbourhood || a.quarter || a.suburb || "");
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
              suburb: p.suburb || p.district || p.locality || "",
              neighbourhood: p.neighbourhood || p.quarter || "",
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
    const bairroMapa = String(a.neighbourhood || a.quarter || a.suburb || "");
    const cidadeMapa = String(a.city || a.town || a.village || a.municipality || "");
    const estadoMapa = String(a.state || "");
    const cidadeOk = Boolean(cidadeMapa) && (
      normalizar(cidade).includes(normalizar(cidadeMapa)) ||
      normalizar(cidadeMapa).includes(normalizar(cidade))
    );
    const bairroOk = Boolean(bairroMapa) && limparBairro(bairro) === limparBairro(bairroMapa);
    const estadoEsperado = normalizar(uf) === "sp" ? "sao paulo" : normalizar(uf);
    const estadoOk = Boolean(estadoMapa) && normalizar(estadoMapa) === estadoEsperado;

    if (corresponde(item)) {
      const cepEncontrado = String(a.postcode || "").replace(/\D/g, "");
      return {
        latitude: item.lat,
        longitude: item.lon,
        cep: /^\d{8}$/.test(cepEncontrado) ? cepEncontrado : null,
        precisao: "exata",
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
    let rua = String(body.rua || "").trim().slice(0, 160);
    let numero = String(body.numero || "").trim().slice(0, 20);
    const bairro = String(body.bairro || "").trim().slice(0, 100);
    const cidade = String(body.cidade || "Guarulhos").trim().slice(0, 100);
    const estado = String(body.estado || "SP").trim().toUpperCase();
    const apelido = String(body.apelido || "Meu endereço").trim().slice(0, 40) || "Meu endereço";
    const complemento = String(body.complemento || "").trim().slice(0, 120) || null;

    if (!rua || !numero || !bairro || !cidade || !/^[A-Z]{2}$/.test(estado)) {
      throw new Error("Informe rua, número, bairro e cidade para localizar o endereço.");
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    let local;
    let bairroValidado = bairro;
    const resultadoMapa = body.resultado_mapa;
    let numeroIdentificadoMapa = false;

    // Novo fluxo: localização GPS autorizada pelo cliente e confirmada no mapa.
    // O bairro e a tarifa vêm da área geográfica cadastrada pelo Master, nunca do geocodificador.
    if (body.gps_confirmado === true) {
      numeroIdentificadoMapa = body.numero_identificado_mapa === true;
      const latitude = Number(body.latitude);
      const longitude = Number(body.longitude);
      const precisaoGps = Number(body.precisao_gps || 0);
      const restauranteId = Number(body.restaurante_id);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          latitude < -23.60 || latitude > -23.30 ||
          longitude < -46.60 || longitude > -46.30 ||
          !Number.isFinite(restauranteId) || restauranteId <= 0) {
        throw new Error("A localização GPS ou o restaurante não foram identificados corretamente.");
      }
      if (Number.isFinite(precisaoGps) && precisaoGps > 100) {
        throw new Error("A localização do celular está imprecisa. Ative a localização precisa ou ajuste o marcador no mapa.");
      }
      // Rua e número já foram identificados pelo navegador no ponto confirmado.
      // Não repetir a consulta externa no servidor: Nominatim/Photon podem bloquear
      // chamadas da Edge Function. O polígono do Master continua sendo a única
      // fonte para bairro, cobertura e tarifa, validada pelas coordenadas abaixo.
      let bairroMapaGps = "";
      try {
        const enderecoGps = await identificarEnderecoGps(latitude, longitude);
        bairroMapaGps = String(enderecoGps.bairro || "");
      } catch (erroMapa) {
        // Se o provedor não identificar o bairro, a consulta espacial ainda pode
        // localizar uma área obrigatória. Não bloqueia por falha de geocodificação.
        console.warn("LIGFOOD GPS: bairro reverso indisponível; usando validação espacial.", erroMapa);
      }
      const { data: tarifasGps, error: tarifasGpsError } = await admin
        .from("ligfood_taxas_entrega_bairro")
        .select("bairro")
        .eq("restaurante_id", restauranteId)
        .eq("ativo", true);
      if (tarifasGpsError) throw tarifasGpsError;
      const candidatasGps = (tarifasGps || []).filter((item: any) =>
        bairroMapaGps && bairroCompativel(String(item.bairro), bairroMapaGps)
      );
      // Só usa o bairro reverso quando a correspondência for única.
      // Nomes próximos da família Bonsucesso são ambíguos e devem ser resolvidos pelo polígono.
      const bairroGps = candidatasGps.length === 1 ? candidatasGps[0].bairro : null;
      const { data: areaData, error: areaError } = await admin.rpc("ligfood_consultar_area_entrega", {
        p_restaurante_id: restauranteId, p_latitude: latitude, p_longitude: longitude, p_bairro: bairroGps
      });
      if (areaError) throw areaError;
      const area = Array.isArray(areaData) ? areaData[0] : areaData;
      // Fora da cobertura é um resultado normal da consulta, não uma falha HTTP.
      // Assim o checkout consegue mostrar a mensagem de área não atendida ao cliente.
      if (!area?.ok) {
        return new Response(JSON.stringify({
          success: false,
          error: area?.mensagem || "Entrega indisponível para este endereço."
        }), { status: 200, headers: corsHeaders });
      }
      if (!area.bairro || area.taxa == null || area.valor_entregador == null) {
        throw new Error("A entrega desta área ainda está sendo configurada.");
      }
      bairroValidado = String(area.bairro);
      local = {
        latitude,
        longitude,
        cep: null,
        // O cliente confirmou manualmente o pin após identificar rua e número no ponto.
        // A precisão "exata" aqui significa ponto confirmado, não precisão automática do GPS.
        precisao: "exata",
        endereco_mapa: "Localização GPS confirmada pelo cliente"
      };
    } else if (resultadoMapa && typeof resultadoMapa === "object") {
      // Fallback de disponibilidade: Photon foi consultado pelo navegador.
      // A função valida correspondência dos campos, área, autenticação e gravação.
      const latitude = Number(resultadoMapa.latitude);
      const longitude = Number(resultadoMapa.longitude);
      const ruaMapa = String(resultadoMapa.rua || "").trim().slice(0, 160);
      const numeroMapa = String(resultadoMapa.numero || "").trim().slice(0, 20);
      const bairroMapaOriginal = String(resultadoMapa.bairro || "").trim().slice(0, 100);
      const bairroMapa = bairroMapaOriginal;
      const cidadeMapa = String(resultadoMapa.cidade || "").trim().slice(0, 100);
      // Usa o bairro local informado pelo geocodificador, sem correções artificiais por rua.
      // Se o geocodificador não trouxer bairro local, preserva o bairro informado pelo cliente.
      bairroValidado = bairroMapa || bairro;
      const estadoMapa = String(resultadoMapa.estado || "").trim().slice(0, 100);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          latitude < -23.60 || latitude > -23.30 || longitude < -46.60 || longitude > -46.30 ||
          (numeroMapa && normalizar(numeroMapa) !== normalizar(numero)) ||
          !ruaCompativel(rua, ruaMapa) ||
          (bairroMapa && !bairroCompativel(bairro, bairroMapa)) ||
          !normalizar(cidadeMapa).includes("guarulhos") ||
          (estadoMapa && !normalizar(estadoMapa).includes("sao paulo"))) {
        throw new Error("O resultado do mapa não corresponde ao endereço informado. Confira rua, número e bairro.");
      }
      numeroIdentificadoMapa = Boolean(numeroMapa) && normalizar(numeroMapa) === normalizar(numero);
      const cepEncontrado = String(resultadoMapa.cep || "").replace(/\\D/g, "");
      local = {
        latitude, longitude,
        cep: /^\\d{8}$/.test(cepEncontrado) ? cepEncontrado : null,
        // Sem número retornado pelo mapa: salva como localização aproximada.
        // O número gravado continua sendo o informado pelo cliente.
        precisao: numeroMapa ? "exata" : "aproximada",
        endereco_mapa: String(resultadoMapa.endereco_mapa || "").slice(0, 500)
      };
    } else {
      local = await geocodificar(rua, numero, bairro, cidade, estado);
      numeroIdentificadoMapa = true;
    }
    if (!["exata", "aproximada"].includes(local.precisao)) throw new Error("Não foi possível validar a localização do endereço.");
    const { data: cliente, error: clienteError } = await admin
      .from("clientes")
      .select("id")
      .eq("auth_user_id", authData.user.id)
      .maybeSingle();

    if (clienteError) throw clienteError;
    if (!cliente) throw new Error("Seu cadastro de cliente não foi encontrado. Atualize sua conta e tente novamente.");

    const enderecoIdExistente = Number(body.endereco_id || 0);
    let endereco;
    if (Number.isSafeInteger(enderecoIdExistente) && enderecoIdExistente > 0) {
      const { data, error } = await admin
        .from("cliente_enderecos")
        .update({
          cep: local.cep,
          rua,
          numero,
          bairro: bairroValidado,
          cidade,
          estado,
          complemento,
          latitude: local.latitude,
          longitude: local.longitude,
          precisao: local.precisao,
          numero_identificado_mapa: numeroIdentificadoMapa,
          validado_em: new Date().toISOString(),
          ativo: true
        })
        .eq("id", enderecoIdExistente)
        .eq("auth_user_id", authData.user.id)
        .select("id,apelido,cep,rua,numero,bairro,cidade,estado,complemento,latitude,longitude,precisao,numero_identificado_mapa")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("O endereço selecionado não pertence à sua conta ou não está mais disponível. Selecione-o novamente.");
      endereco = data;
    } else {
      const { data, error } = await admin
        .from("cliente_enderecos")
        .insert({
          cliente_id: cliente.id,
          auth_user_id: authData.user.id,
          apelido,
          cep: local.cep,
          rua,
          numero,
          bairro: bairroValidado,
          cidade,
          estado,
          complemento,
          latitude: local.latitude,
          longitude: local.longitude,
          precisao: local.precisao,
          numero_identificado_mapa: numeroIdentificadoMapa,
          ativo: true
        })
        .select("id,apelido,cep,rua,numero,bairro,cidade,estado,complemento,latitude,longitude,precisao,numero_identificado_mapa")
        .single();
      if (error) throw error;
      endereco = data;
    }

    return new Response(JSON.stringify({ success: true, endereco, endereco_mapa: local.endereco_mapa }), { status: 200, headers: corsHeaders });
  } catch (error) {
    console.error("LIGFOOD validar-endereco:", error);
    return new Response(JSON.stringify({ error: error?.message || "Não foi possível validar este endereço." }), { status: 400, headers: corsHeaders });
  }
});