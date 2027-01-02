/* LIGFOOD — Google Maps + Geocoding API v4 via Edge Function protegida. */
(function () {
  "use strict";

  let carregamento = null;
  let classesMapa = null;
  let mapaCliente = null;
  let marcadorCliente = null;
  let callbackMovimento = null;

  function configuracao() {
    const key = String(window.LIGFOOD_GOOGLE_MAPS_API_KEY || "").trim();
    const supabaseUrl = String(window.LIGFOOD_GEOCODING_SUPABASE_URL || "").trim().replace(/\/$/, "");
    const anonKey = String(window.LIGFOOD_GEOCODING_SUPABASE_ANON_KEY || "").trim();
    if (!supabaseUrl || !anonKey) throw new Error("A conexão de geocodificação não foi configurada.");
    return { key, supabaseUrl, anonKey };
  }

  async function carregar() {
    if (carregamento) return carregamento;
    carregamento = (async () => {
      // A tela pública usa a API clássica do Maps JavaScript.
      // O callback do próprio Google garante que a biblioteca terminou de carregar
      // antes de qualquer uso de Map, Marker ou Geocoder.
      const key = String(window.LIGFOOD_GOOGLE_MAPS_API_KEY || "").trim();
      if (!key) throw new Error("A chave do Google Maps não foi configurada para a exibição do mapa.");

      if (!window.google?.maps?.Map || !window.google?.maps?.Geocoder) {
        await new Promise((resolve, reject) => {
          const callbackName = "__ligfoodGoogleMapsReady";
          const script = document.createElement("script");
          let concluido = false;

          const finalizar = (erro) => {
            if (concluido) return;
            concluido = true;
            try { delete window[callbackName]; } catch (_) { window[callbackName] = undefined; }
            if (erro) reject(erro);
            else resolve();
          };

          window[callbackName] = () => finalizar();
          script.src = "https://maps.googleapis.com/maps/api/js?key=" +
            encodeURIComponent(key) +
            "&v=weekly&language=pt-BR&region=BR&callback=" + callbackName;
          script.async = true;
          script.defer = true;
          script.onerror = () => finalizar(new Error("Não foi possível carregar o Google Maps. Confira a chave e as APIs habilitadas."));
          document.head.appendChild(script);
        });
      }

      if (!window.google?.maps?.Map || !window.google?.maps?.Geocoder) {
        throw new Error("O Google Maps carregou, mas as ferramentas de mapa e endereço não ficaram disponíveis.");
      }

      classesMapa = google.maps;
      return true;
    })().catch(error => {
      carregamento = null;
      throw error;
    });
    return carregamento;
  }

  async function consultarGeocodificacao(body) {
    const cfg = configuracao();
    const response = await fetch(cfg.supabaseUrl + "/functions/v1/ligfood-google-geocoding-test", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": cfg.anonKey,
        "Authorization": "Bearer " + cfg.anonKey
      },
      body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detalhe = payload?.error?.message || payload?.error || payload?.message;
      throw new Error(typeof detalhe === "string" ? detalhe : "O serviço Google não conseguiu localizar esse endereço (HTTP " + response.status + ").");
    }
    return payload;
  }

  function tipos(component) {
    return Array.isArray(component?.types) ? component.types : [];
  }

  function lerComponente(parts, ...wanted) {
    const item = (parts || []).find(part => wanted.some(type => tipos(part).includes(type)));
    return item?.longText || item?.long_name || item?.shortText || item?.short_name || "";
  }

  function converterResultado(result) {
    const parts = result?.addressComponents || result?.address_components || [];
    const location = result?.location || result?.geometry?.location || {};
    const lat = typeof location.lat === "function" ? location.lat() : location.latitude ?? location.lat;
    const lng = typeof location.lng === "function" ? location.lng() : location.longitude ?? location.lng;
    const formatado = result?.formattedAddress || result?.formatted_address || "";
    const segmentos = String(formatado).split(",").map(parte => parte.trim()).filter(Boolean);
    const segmentoRua = segmentos.find(parte =>
      /^(rua|r\.?\s|avenida|av\.?\s|travessa|tv\.?\s|estrada|alameda)\b/i.test(parte)
    ) || "";
    const segmentoNumero = segmentos.slice(1).find(parte => /^\s*\d+[a-z]?\b/i.test(parte)) || "";
    const numeroFormatado = segmentoNumero.match(/^\s*(\d+[a-z]?)/i)?.[1] || "";
    const bairroFormatado = segmentoNumero.replace(/^\s*\d+[a-z]?\s*[-–—]?\s*/i, "");
    const segmentoGuarulhos = segmentos.find(parte => /guarulhos/i.test(parte)) || "";
    const ruaFormatada = segmentoRua.replace(/,?\s+\d+[a-z]?\s*$/i, "").trim();
    const cidadeComponente = lerComponente(parts, "locality", "postal_town", "administrative_area_level_2");
    const estadoComponente = lerComponente(parts, "administrative_area_level_1");
    return {
      rua: lerComponente(parts, "route") || ruaFormatada,
      numero: lerComponente(parts, "street_number") || numeroFormatado,
      bairro: lerComponente(parts, "neighborhood", "sublocality_level_1", "sublocality") || bairroFormatado,
      cidade: cidadeComponente || (segmentoGuarulhos ? "Guarulhos" : ""),
      estado: estadoComponente || (/\bsp\b|sao paulo/i.test(segmentoGuarulhos) ? "São Paulo" : ""),
      cep: lerComponente(parts, "postal_code") || (segmentos.find(parte => /^\d{5}-?\d{3}$/.test(parte)) || ""),
      pais: lerComponente(parts, "country"),
      latitude: Number(lat),
      longitude: Number(lng),
      endereco_formatado: formatado,
      tipos: result?.types || [],
      place_id: result?.placeId || result?.place_id || ""
    };
  }

  function guarulhosSP(item) {
    const normalizar = value => String(value || "").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const cidade = normalizar(item?.cidade);
    const estado = normalizar(item?.estado);
    return cidade.includes("guarulhos") && (estado === "sao paulo" || estado === "sp");
  }

  function normalizarTexto(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  }

  function limparRua(value) {
    return normalizarTexto(value).replace(/^(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\s+/, "");
  }

  function normalizarNumero(value) {
    return normalizarTexto(value).replace(/[^a-z0-9]/g, "");
  }

  async function geocodificarEndereco({ rua, numero, bairro }) {
    const address = [rua, numero, bairro, "Guarulhos", "São Paulo", "Brasil"].filter(Boolean).join(", ");
    const payload = await consultarGeocodificacao({ action: "forward", address });
    const raw = Array.isArray(payload?.results) ? payload.results : [];
    const convertidos = raw.map(converterResultado);
    const results = convertidos.filter(item =>
      Number.isFinite(item.latitude) && Number.isFinite(item.longitude) &&
      item.latitude >= -23.60 && item.latitude <= -23.30 &&
      item.longitude >= -46.60 && item.longitude <= -46.30 &&
      guarulhosSP(item)
    );
    const ruaInformada = limparRua(rua);
    const numeroInformado = normalizarNumero(numero);
    const exato = results.find(item =>
      limparRua(item.rua) === ruaInformada &&
      normalizarNumero(item.numero) === numeroInformado && Boolean(item.numero)
    );
    const somenteRua = results.find(item =>
      limparRua(item.rua) === ruaInformada && !item.numero
    );
    return {
      exato: exato || null,
      somenteRua: somenteRua || null,
      resultados: results,
      diagnostico: {
        consulta_enviada: address,
        status_google: payload?.status || null,
        total_resultados_google: raw.length,
        total_apos_filtros: results.length,
        resultados_originais: raw.slice(0, 5).map(item => ({
          endereco_formatado: item?.formattedAddress || item?.formatted_address || "",
          tipos: item?.types || [],
          localizacao: item?.location || item?.geometry?.location || null,
          componentes: (item?.addressComponents || item?.address_components || []).map(parte => ({
            tipos: parte?.types || [],
            nome: parte?.longText || parte?.long_name || parte?.shortText || parte?.short_name || ""
          }))
        })),
        resultados_convertidos: convertidos.slice(0, 5),
        resultados_aceitos_pelos_filtros: results.length
      }
    };
  }

  async function geocodificarPonto({ lat, lng, lon }) {
    const latitude = Number(lat);
    const longitude = Number(lng ?? lon);
    const payload = await consultarGeocodificacao({ action: "reverse", latitude, longitude });
    const raw = Array.isArray(payload?.results) ? payload.results : [];
    const results = raw.map(converterResultado).filter(item =>
      Number.isFinite(item.latitude) && Number.isFinite(item.longitude) && guarulhosSP(item)
    );
    return results.find(item => item.rua) || results[0] || null;
  }

  async function criarMapa(elemento, { lat, lng, onMove }) {
    await carregar();
    callbackMovimento = onMove;
    const point = { lat: Number(lat), lng: Number(lng) };
    if (!mapaCliente) {
      mapaCliente = new classesMapa.Map(elemento, {
        center: point, zoom: 18, mapTypeControl: false,
        streetViewControl: false, fullscreenControl: false,
        zoomControl: true, clickableIcons: false, gestureHandling: "greedy"
      });
      marcadorCliente = new google.maps.Marker({
        map: mapaCliente, position: point, draggable: true, title: "Ponto de entrega"
      });
      marcadorCliente.addListener("dragend", () => {
        const position = marcadorCliente.getPosition();
        if (position && callbackMovimento) callbackMovimento(position.lat(), position.lng());
      });
      mapaCliente.addListener("click", event => {
        if (!event.latLng) return;
        marcadorCliente.setPosition(event.latLng);
        if (callbackMovimento) callbackMovimento(event.latLng.lat(), event.latLng.lng());
      });
    } else {
      mapaCliente.setCenter(point);
      marcadorCliente.setPosition(point);
    }
    return {
      map: mapaCliente,
      marker: marcadorCliente,
      setPosition(nextLat, nextLng) {
        const next = { lat: Number(nextLat), lng: Number(nextLng) };
        mapaCliente.setCenter(next);
        marcadorCliente.setPosition(next);
      },
      refresh() {
        google.maps.event.trigger(mapaCliente, "resize");
        mapaCliente.setCenter(marcadorCliente.getPosition());
      }
    };
  }

  function extrairRuaENumeroConsulta(consulta) {
    const texto = String(consulta || "").trim();
    if (!texto) return null;
    const partes = texto.split(",").map(parte => parte.trim()).filter(Boolean);
    const ehCep = valor => /^\d{5}-?\d{3}$/.test(String(valor || "").trim());
    let numero = "";
    for (const parte of partes.slice(1)) {
      if (ehCep(parte)) continue;
      const encontrado = parte.match(/^(\d+[a-z]?(?:[-/]\d+[a-z]?)?)(?=\s*(?:[-–—,]|$))/i);
      if (encontrado && !ehCep(encontrado[1])) {
        numero = encontrado[1];
        break;
      }
    }
    let ruaDigitada = partes[0] || texto;
    if (!numero) {
      const final = ruaDigitada.match(/(?:^|\s)(\d+[a-z]?(?:[-/]\d+[a-z]?)?)\s*$/i);
      if (final && !ehCep(final[1])) {
        numero = final[1];
        ruaDigitada = ruaDigitada.slice(0, final.index).trim();
      }
    }
    const rua = limparRua(ruaDigitada);
    numero = normalizarNumero(numero);
    return rua && numero ? { rua, numero } : null;
  }

  async function buscarEnderecoTexto(consulta) {
    const enderecoInformado = extrairRuaENumeroConsulta(consulta);
    if (!enderecoInformado) return [];

    const address = String(consulta || "").trim() + ", Guarulhos, São Paulo, Brasil";
    const payload = await consultarGeocodificacao({ action: "forward", address });
    const resultados = Array.isArray(payload?.results) ? payload.results : [];
    const lista = resultados.map(converterResultado).filter(item => {
      const dentroDeGuarulhos =
        Number.isFinite(item.latitude) && Number.isFinite(item.longitude) &&
        item.latitude >= -23.60 && item.latitude <= -23.30 &&
        item.longitude >= -46.60 && item.longitude <= -46.30 &&
        guarulhosSP(item);
      if (!dentroDeGuarulhos || !item.rua || !item.numero) return false;

      // Só exibe uma sugestão quando o logradouro E o número retornados
      // correspondem ao que o cliente digitou. Rua parecida não é suficiente.
      return limparRua(item.rua) === enderecoInformado.rua &&
        normalizarNumero(item.numero) === enderecoInformado.numero;
    });
    return lista.slice(0, 5);
  }

  async function buscarEnderecoPorCoordenadas({ lat, lng }) {
    return await geocodificarPonto({ lat, lng });
  }

  window.LIGFOODGoogleMaps = {
    carregar, geocodificarEndereco, geocodificarPonto, criarMapa,
    buscarEnderecoTexto, buscarEnderecoPorCoordenadas
  };
})();
