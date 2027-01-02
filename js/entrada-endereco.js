/* LIGFOOD — entrada por endereço e consulta antecipada de cobertura.
   Mantém coordenadas somente na memória e não cria endereço/cotação no banco. */
(function () {
  "use strict";

  const $ = id => document.getElementById(id);
  const normalizar = valor => String(valor || "").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");

  const CHAVE_ENDERECO_PENDENTE = "ligfood_endereco_pedido_atual_v1";
  const CHAVE_ULTIMO_ENDERECO = "ligfood_ultimo_endereco_confirmado_v1";
  const VALIDADE_ENDERECO_PENDENTE_MS = 4 * 60 * 60 * 1000;
  const VALIDADE_ULTIMO_ENDERECO_MS = 30 * 24 * 60 * 60 * 1000;
  let usuarioSessaoPreparado = "";
  let preparandoEnderecoSessao = false;

  function lerEnderecoPendente() {
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_ENDERECO_PENDENTE) || "null");
      if (!salvo || !salvo.salvoEm || Date.now() - Number(salvo.salvoEm) > VALIDADE_ENDERECO_PENDENTE_MS) {
        localStorage.removeItem(CHAVE_ENDERECO_PENDENTE);
        return null;
      }
      const latitude = Number(salvo.latitude);
      const longitude = Number(salvo.longitude);
      if (!salvo.rua || !salvo.numero || !salvo.bairro ||
          !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        localStorage.removeItem(CHAVE_ENDERECO_PENDENTE);
        return null;
      }
      return salvo;
    } catch (_) {
      return null;
    }
  }

  function lerUltimoEnderecoConfirmado() {
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_ULTIMO_ENDERECO) || "null");
      if (!salvo || !salvo.salvoEm || Date.now() - Number(salvo.salvoEm) > VALIDADE_ULTIMO_ENDERECO_MS) {
        localStorage.removeItem(CHAVE_ULTIMO_ENDERECO);
        return null;
      }
      const latitude = Number(salvo.latitude);
      const longitude = Number(salvo.longitude);
      if (!salvo.rua || !salvo.numero || !salvo.bairro ||
          !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
      return salvo;
    } catch (_) {
      return null;
    }
  }

  function limparEnderecoPendente() {
    try { localStorage.removeItem(CHAVE_ENDERECO_PENDENTE); } catch (_) {}
  }

  function restaurarEnderecoPendente() {
    const salvo = lerEnderecoPendente();
    if (!salvo) return null;
    const usuarioAtual = window.obterUsuarioClienteLigfood?.()?.id || "";
    if (salvo.usuarioAuthId && String(salvo.usuarioAuthId) !== String(usuarioAtual)) {
      return null;
    }
    enderecoSelecionado = {
      rua: salvo.rua, numero: salvo.numero, bairroMapa: salvo.bairro,
      cidade: salvo.cidade || "Guarulhos", estado: salvo.estado || "São Paulo",
      cep: String(salvo.cep || "").trim(),
      latitude: Number(salvo.latitude), longitude: Number(salvo.longitude),
      formatado: salvo.formatado || "", origem: salvo.origem || "texto",
      precisaoGps: Number(salvo.precisaoGps || 0)
    };
    window.ligfoodEnderecoConfirmado = true;
    window.ligfoodEnderecoEntregaAtual = { ...salvo };
    window.ligfoodPreviaRestaurantesDisponiveis = Array.isArray(salvo.restaurantes) ? salvo.restaurantes : [];
    window.ligfoodPreviaPorRestaurante = Object.fromEntries(
      window.ligfoodPreviaRestaurantesDisponiveis.map(item => [String(item.restaurante_id), item])
    );
    document.body.classList.add("ligfood-endereco-confirmado");
    document.body.classList.remove("ligfood-login-aberto");
    const resumo = $("ligfood-endereco-resumo");
    if (resumo) resumo.textContent = [salvo.formatado, "Bairro: " + salvo.bairro].filter(Boolean).join(" • ");
    return salvo;
  }

  window.ligfoodObterEnderecoEntradaPendente = lerEnderecoPendente;
  window.ligfoodLimparEnderecoEntradaPendente = limparEnderecoPendente;

  let enderecoSelecionado = null;
  let localizacaoEmConsulta = false;
  let temporizadorBuscaEndereco = null;
  let sequenciaBuscaEndereco = 0;

  function mensagem(texto, tipo) {
    const area = $("ligfood-entrada-mensagem");
    if (!area) return;
    area.textContent = texto || "";
    area.dataset.tipo = tipo || "info";
  }

  function abrirEntrada() {
    limparEnderecoPendente();
    try { localStorage.removeItem(CHAVE_ULTIMO_ENDERECO); } catch (_) {}
    window.ligfoodEnderecoEntregaAtual = null;
    document.body.classList.remove("ligfood-endereco-confirmado", "ligfood-login-aberto");
    window.ligfoodEnderecoConfirmado = false;
    window.ligfoodPreviaRestaurantesDisponiveis = [];
    window.ligfoodPreviaPorRestaurante = {};
    // Reabre os controles de busca e GPS ao trocar o endereço já confirmado.
    voltarBusca();
    const campoBusca = $("ligfood-entrada-buscar");
    if (campoBusca) campoBusca.value = "";
    $("ligfood-entrada-resultados")?.replaceChildren();
    mensagem("Informe seu endereço para consultar os restaurantes que entregam aí.");
    $("ligfood-entrada-endereco")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function bairroDoComponente(endereco) {
    return String(endereco?.bairro || "").trim();
  }

  // Usa o bairro retornado pelo mapa e, se o campo administrativo vier vazio,
  // aproveita o bairro presente no endereço formatado ou na própria consulta.
  // O cliente não precisa digitar nem corrigir o bairro.
  function obterBairroAutomatico(endereco) {
    const resolver = window.ligfoodBairrosEntrega?.resolver;
    const formatado = String(endereco?.endereco_formatado || "");
    const partesFormatado = formatado.split(",").map(item => item.trim()).filter(Boolean);
    const campoBusca = String($("ligfood-entrada-buscar")?.value || "");
    const partesBusca = campoBusca.split(",").map(item => item.trim()).filter(Boolean);
    const candidatos = [
      bairroDoComponente(endereco),
      ...partesFormatado.slice(1),
      ...partesBusca.slice(1)
    ].filter(Boolean);
    const administrativos = /^(guarulhos|sao paulo|sp|brasil|br|\\d{5}-?\\d{3})$/i;
    for (const candidato of candidatos) {
      if (administrativos.test(normalizar(candidato))) continue;
      const canonico = resolver?.(candidato);
      if (canonico) return canonico;
    }
    // Se o catálogo local ainda não reconheceu o nome, envia o nome do bairro
    // que veio no endereço do mapa. O servidor valida contra os cadastros ativos.
    const candidatoMapa = partesFormatado.slice(1).find(item => !administrativos.test(normalizar(item)));
    const candidatoBusca = partesBusca.slice(1).find(item => !administrativos.test(normalizar(item)));
    return candidatoMapa || candidatoBusca || bairroDoComponente(endereco);
  }

  function enderecoValidoGuarulhos(endereco) {
    const cidade = normalizar(endereco?.cidade);
    const estado = normalizar(endereco?.estado);
    const lat = Number(endereco?.latitude);
    const lng = Number(endereco?.longitude);
    return cidade.includes("guarulhos") &&
      (estado === "sao paulo" || estado === "sp") &&
      Number.isFinite(lat) && Number.isFinite(lng) &&
      lat >= -23.60 && lat <= -23.30 &&
      lng >= -46.60 && lng <= -46.30;
  }

  function mostrarBairros() {
    const campo = $("ligfood-entrada-bairro");
    const datalist = $("ligfood-entrada-bairros");
    if (!campo || !datalist) return;
    datalist.replaceChildren();
    const nomes = window.ligfoodBairrosEntrega?.nomes?.() || [];
    nomes.forEach(nome => {
      const opcao = document.createElement("option");
      opcao.value = nome;
      datalist.appendChild(opcao);
    });
  }

  function selecionarEndereco(endereco, origem, precisaoGps) {
    clearTimeout(temporizadorBuscaEndereco);
    sequenciaBuscaEndereco++;
    if (!enderecoValidoGuarulhos(endereco)) {
      mensagem("Este endereço não foi identificado em Guarulhos-SP. Confira o endereço ou tente usar o GPS.", "erro");
      return;
    }
    if (origem === "texto" && !String(endereco.numero || "").trim()) {
      mensagem("O mapa encontrou a rua, mas não confirmou o número. Informe o endereço completo ou use sua localização atual.", "erro");
      return;
    }

    enderecoSelecionado = {
      rua: String(endereco.rua || "").trim(),
      numero: String(endereco.numero || "").trim(),
      bairroMapa: endereco?.bairro_validado_espacialmente === true
        ? String(window.ligfoodBairrosEntrega?.resolver?.(endereco.bairro) || "").trim()
        : obterBairroAutomatico(endereco),
      cidade: String(endereco.cidade || "Guarulhos"),
      estado: String(endereco.estado || "São Paulo"),
      cep: String(endereco.cep || "").trim(),
      latitude: Number(endereco.latitude),
      longitude: Number(endereco.longitude),
      formatado: String(endereco.endereco_formatado || "").trim(),
      origem,
      precisaoGps: Number(precisaoGps || 0)
    };

    $("ligfood-entrada-endereco-escolhido").textContent =
      enderecoSelecionado.formatado ||
      [enderecoSelecionado.rua, enderecoSelecionado.numero, enderecoSelecionado.bairroMapa, "Guarulhos - SP"].filter(Boolean).join(", ");

    const campoBairro = $("ligfood-entrada-bairro");
    const bairroAutomatico = enderecoSelecionado.bairroMapa;
    if (campoBairro) campoBairro.value = bairroAutomatico || "";
    mostrarBairros();

    $("ligfood-entrada-resultados").replaceChildren();
    $("ligfood-entrada-busca").hidden = true;
    $("ligfood-entrada-botao-gps").hidden = true;
    $("ligfood-entrada-etapa-bairro").hidden = true;

    // O bairro do geocodificador é apenas uma referência inicial.
    // A consulta de entrega confirma o bairro efetivo pelas coordenadas.
    mensagem("Endereço localizado. Confirmando a área de entrega pela localização e consultando a rota...");
    void confirmarEndereco({ automatico: true, bairroAutomatico });
  }

  const GEOAPIFY_API_KEY = "e4f9d635901e427dabbf243e5f986fda";
  const CHAVE_CACHE_GEOCODIFICACAO = "ligfood_geo_cache_v4";
  const VALIDADE_CACHE_GEOCODIFICACAO_MS = 7 * 24 * 60 * 60 * 1000;
  const LIMITE_CACHE_GEOCODIFICACAO = 80;

  function lerCacheGeocodificacao(chave) {
    try {
      const cache = JSON.parse(localStorage.getItem(CHAVE_CACHE_GEOCODIFICACAO) || "{}");
      const item = cache[chave];
      if (!item || !item.salvoEm || Date.now() - Number(item.salvoEm) > VALIDADE_CACHE_GEOCODIFICACAO_MS) {
        if (item) {
          delete cache[chave];
          localStorage.setItem(CHAVE_CACHE_GEOCODIFICACAO, JSON.stringify(cache));
        }
        return null;
      }
      return item.valor;
    } catch (_) {
      return null;
    }
  }

  function salvarCacheGeocodificacao(chave, valor) {
    try {
      const cache = JSON.parse(localStorage.getItem(CHAVE_CACHE_GEOCODIFICACAO) || "{}");
      cache[chave] = { salvoEm: Date.now(), valor };
      const ordenados = Object.entries(cache)
        .sort((a, b) => Number(b[1]?.salvoEm || 0) - Number(a[1]?.salvoEm || 0))
        .slice(0, LIMITE_CACHE_GEOCODIFICACAO);
      localStorage.setItem(CHAVE_CACHE_GEOCODIFICACAO, JSON.stringify(Object.fromEntries(ordenados)));
    } catch (_) {
      // Se o aparelho bloquear o armazenamento, a busca continua normalmente pela API.
    }
  }

  function propriedadesGeoapify(feature) {
    const p = feature?.properties || {};
    const coords = feature?.geometry?.coordinates || [];
    return {
      rua: String(p.street || p.name || "").trim(),
      numero: String(p.housenumber || "").trim(),
      // Prioriza o bairro local; district pode representar um distrito administrativo mais amplo.
      bairro: String(p.neighbourhood || p.suburb || p.quarter || p.city_district || p.district || "").trim(),
      cidade: String(p.city || p.municipality || p.county || "").trim(),
      estado: String(p.state || p.state_code || "").trim(),
      cep: String(p.postcode || p.postal_code || "").trim(),
      latitude: Number(p.lat ?? coords[1]),
      longitude: Number(p.lon ?? coords[0]),
      endereco_formatado: String(p.formatted || "").trim()
    };
  }

  async function buscarEnderecoCoordenadasSemGoogle(latitude, longitude) {
    const chaveCache = "gps:" + Number(latitude).toFixed(5) + ":" + Number(longitude).toFixed(5);
    const enderecoEmCache = lerCacheGeocodificacao(chaveCache);
    if (enderecoEmCache) {
      return {
        ...enderecoEmCache,
        latitude: Number(latitude),
        longitude: Number(longitude)
      };
    }
    const params = new URLSearchParams({
      lat: String(latitude), lon: String(longitude), lang: "pt",
      format: "geojson", apiKey: GEOAPIFY_API_KEY
    });
    const response = await fetch("https://api.geoapify.com/v1/geocode/reverse?" + params.toString(), {
      headers: { "Accept": "application/json" }
    });
    if (!response.ok) throw new Error("Não foi possível identificar o endereço pelo GPS agora. Você pode digitar seu endereço.");
    const payload = await response.json();
    const feature = (Array.isArray(payload?.features) ? payload.features : [])[0];
    if (!feature) return null;
    const endereco = propriedadesGeoapify(feature);
    // A coordenada do navegador é a referência principal. O reverse geocoder
    // pode classificar o município em campos administrativos diferentes
    // (cidade, município ou distrito), então não bloqueamos o GPS pelo rótulo.
    const latOriginal = Number(latitude);
    const lngOriginal = Number(longitude);
    if (!Number.isFinite(latOriginal) || !Number.isFinite(lngOriginal) ||
        latOriginal < -23.60 || latOriginal > -23.30 ||
        lngOriginal < -46.60 || lngOriginal > -46.30) {
      throw new Error("Sua localização está fora da região de Guarulhos. Digite seu endereço para continuar.");
    }
    endereco.latitude = latOriginal;
    endereco.longitude = lngOriginal;
    endereco.cidade = "Guarulhos";
    endereco.estado = "São Paulo";
    if (!endereco.endereco_formatado) {
      endereco.endereco_formatado = [endereco.rua, endereco.numero, endereco.bairro, "Guarulhos - SP"].filter(Boolean).join(", ");
    }
    salvarCacheGeocodificacao(chaveCache, endereco);
    return endereco;
  }

  async function buscarEnderecoTextoSemGoogle(consulta) {
    // Cache v2: resultados positivos podem ser reutilizados; buscas vazias nunca são
    // armazenadas, para não congelar uma falha de cobertura por vários dias.
    const chaveCache = "texto:" + normalizar(consulta);
    const resultadosEmCache = lerCacheGeocodificacao(chaveCache);
    if (Array.isArray(resultadosEmCache) && resultadosEmCache.length) return resultadosEmCache;

    const partes = consulta.split(",").map(p => p.trim()).filter(Boolean);
    const limparTipo = valor => normalizar(valor)
      .replace(/^(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\s+/, "").trim();
    const normalizarNumero = valor => String(valor || "").toLowerCase().replace(/[^0-9a-z]/g, "");
    // Aceita número isolado ("100") e o formato comum do Google Maps
    // ("100 - Jardim ...") na segunda parte do endereço.
    const numeroSeparadoMatch = partes.slice(1).map(parte =>
      parte.match(/^\s*(\d[\d.,/-]*[a-z]?)(?:\s*(?:[-–—]|$))/i)
    ).find(Boolean);
    const primeiraParte = partes[0] || "";
    const numeroNoFim = primeiraParte.match(/(?:^|\s)(\d[\d.,/-]*[a-z]?)\s*$/i);
    const numeroInformado = normalizarNumero(numeroSeparadoMatch?.[1] || numeroNoFim?.[1] || "");
    const ruaDigitada = numeroNoFim ? primeiraParte.slice(0, numeroNoFim.index).trim() : primeiraParte;
    const ruaInformada = limparTipo(ruaDigitada);

    // A documentação do Geoapify separa Autocomplete (sugestões durante a digitação)
    // de Forward Geocoding (busca final). Tentamos o endpoint próprio de autocomplete
    // e usamos /search como fallback, sem exigir igualdade literal dos campos administrativos.
    const consultar = async endpoint => {
      const params = new URLSearchParams({
        text: consulta + ", Guarulhos, São Paulo, Brasil",
        limit: "20",
        lang: "pt",
        format: "geojson",
        filter: "countrycode:br",
        // Centro aproximado da área de Jardim Ponte Alta já validada no projeto.
        // Bias prioriza a região, mas não restringe a busca a um retângulo.
        bias: "proximity:-46.4140757,-23.407294",
        apiKey: GEOAPIFY_API_KEY
      });
      try {
        const response = await fetch("https://api.geoapify.com/v1/geocode/" + endpoint + "?" + params.toString(), {
          headers: { "Accept": "application/json" }
        });
        if (!response.ok) return [];
        const payload = await response.json();
        return Array.isArray(payload?.features) ? payload.features : [];
      } catch (erroGeoapify) {
        console.warn("LIGFOOD: Geoapify indisponível; tentando a fonte alternativa.", erroGeoapify);
        return [];
      }
    };

    let recursos = await consultar("autocomplete");
    let candidatos = filtrarCandidatos(recursos);
    if (!candidatos.length) {
      recursos = await consultar("search");
      candidatos = filtrarCandidatos(recursos);
    }

    // Segunda fonte independente: o Photon/OpenStreetMap cobre logradouros
    // que podem não estar indexados pelo Geoapify. Só é usado se a busca
    // principal não retornar candidato válido; não grava nada no Supabase.
    if (!candidatos.length) {
      try {
        const paramsPhoton = new URLSearchParams({
          // Envia a consulta completa ao Photon, incluindo número e bairro.
          // Antes, apenas o nome da rua era enviado; o resultado podia não
          // corresponder ao número informado.
          q: [consulta, "Guarulhos", "São Paulo", "Brasil"].filter(Boolean).join(", "),
          limit: "20",
          lang: "pt"
        });
        const respostaPhoton = await fetch("https://photon.komoot.io/api/?" + paramsPhoton.toString(), {
          headers: { "Accept": "application/json" }
        });
        if (respostaPhoton.ok) {
          const payloadPhoton = await respostaPhoton.json();
          const featuresPhoton = Array.isArray(payloadPhoton?.features) ? payloadPhoton.features : [];
          const convertidos = featuresPhoton.map(feature => {
            const p = feature?.properties || {};
            const coords = feature?.geometry?.coordinates || [];
            return {
              properties: {
                street: p.street || p.name || p.streetname || "",
                housenumber: p.housenumber || p.house_number || "",
                neighbourhood: p.neighbourhood || p.suburb || p.locality || p.district || "",
                city: p.city || p.municipality || p.county || "",
                state: p.state || p.statecode || "",
                postcode: p.postcode || "",
                country_code: p.countrycode || "",
                formatted: [p.street || p.name || p.streetname, p.housenumber, p.city || p.county, p.state].filter(Boolean).join(", "),
                lat: coords[1],
                lon: coords[0]
              },
              geometry: feature.geometry
            };
          });
          candidatos = filtrarCandidatos(convertidos);
        }
      } catch (erroPhoton) {
        console.warn("LIGFOOD: fonte alternativa de logradouros indisponível.", erroPhoton);
      }
    }

    function filtrarCandidatos(lista) {
      return lista.map(feature => {
        const endereco = propriedadesGeoapify(feature);
        const p = feature?.properties || {};
        const ruaRetornada = limparTipo(endereco.rua);
        // Acentos, abreviações e diferenças de apresentação não devem eliminar
        // um resultado que corresponde à rua digitada.
        const ruaOk = endereco.rua && ruaInformada && (
          ruaRetornada === ruaInformada ||
          ruaRetornada.includes(ruaInformada) ||
          ruaInformada.includes(ruaRetornada)
        );
        const numeroRetornado = normalizarNumero(endereco.numero);
        // Aceita variações usuais do mesmo número (ex.: 100 e 100A),
        // mas não usa coordenada de outro imóvel nem de uma rua sem número confirmado.
        const numeroOk = !numeroInformado ||
          numeroRetornado === numeroInformado ||
          (/^\d+$/.test(numeroInformado) &&
            new RegExp("^" + numeroInformado + "[a-z]$").test(numeroRetornado));
        const paisOk = !p.country_code || normalizar(p.country_code) === "br";
        const estadoInformado = [p.state, p.state_code].filter(Boolean);
        const estadoOk = !estadoInformado.length || estadoInformado.some(valor =>
          normalizar(valor).includes("sao paulo") || normalizar(valor) === "sp"
        );
        const coordenadasOk = Number.isFinite(endereco.latitude) && Number.isFinite(endereco.longitude) &&
          endereco.latitude >= -23.60 && endereco.latitude <= -23.30 &&
          endereco.longitude >= -46.60 && endereco.longitude <= -46.30;
        if (!ruaOk || !numeroOk || !paisOk || !estadoOk || !coordenadasOk) return null;
        endereco.cidade = "Guarulhos";
        endereco.estado = "São Paulo";
        if (!endereco.endereco_formatado) {
          endereco.endereco_formatado = [endereco.rua, endereco.numero, endereco.bairro, "Guarulhos - SP"].filter(Boolean).join(", ");
        }
        return endereco;
      }).filter(Boolean);
    }

    const unicos = new Map();
    candidatos.forEach(item => {
      const chave = [normalizar(item.rua), normalizar(item.numero), item.latitude.toFixed(6), item.longitude.toFixed(6)].join("|");
      if (!unicos.has(chave)) unicos.set(chave, item);
    });
    const resultados = [...unicos.values()].slice(0, 5);
    // Respeita as regras de armazenamento do Google: resultados Google não entram no cache local.
    if (resultados.length && !resultados.some(item => item.origem_geocodificacao === "google")) {
      salvarCacheGeocodificacao(chaveCache, resultados);
    }
    return resultados;
  }

  async function buscarEndereco(opcoes = {}) {
    const campo = $("ligfood-entrada-buscar");
    const consulta = String(campo?.value || "").trim();
    if (consulta.length < 5) {
      if (!opcoes.automatico) {
        mensagem("Digite a rua e o número para buscar o endereço.", "erro");
        campo?.focus();
      }
      return;
    }
    const botao = $("ligfood-entrada-botao-buscar");
    const sequencia = ++sequenciaBuscaEndereco;
    if (botao && !opcoes.automatico) { botao.disabled = true; botao.textContent = "Buscando..."; }
    if (!opcoes.automatico) mensagem("Buscando endereço no mapa...");
    try {
      let resultados = await buscarEnderecoTextoSemGoogle(consulta);
      // Google só é consultado após ação manual (Buscar/Enter), nunca durante a digitação.
      // Este fallback fica no escopo que recebe opcoes; a função auxiliar não conhece essa variável.
      if (!opcoes.automatico && !resultados.length && window.LIGFOODGoogleMaps?.buscarEnderecoTexto) {
        try {
          const encontradosGoogle = await window.LIGFOODGoogleMaps.buscarEnderecoTexto(consulta);
          resultados = encontradosGoogle.map(item => ({
            ...item,
            origem_geocodificacao: "google",
            endereco_formatado: item.endereco_formatado ||
              [item.rua, item.numero, item.bairro, "Guarulhos - SP"].filter(Boolean).join(", ")
          })).filter(item =>
            item.rua && item.numero &&
            Number.isFinite(item.latitude) && Number.isFinite(item.longitude)
          );
        } catch (erroGoogle) {
          console.warn("LIGFOOD: Google Geocoding indisponível; busca sem resultado confirmado.", erroGoogle);
        }
      }
      if (sequencia !== sequenciaBuscaEndereco || String(campo?.value || "").trim() !== consulta) return;
      const lista = $("ligfood-entrada-resultados");
      // Uma resposta vazia nunca deve substituir sugestões que já foram exibidas
      // para o campo atual. Verifica isso antes de chamar a validação espacial.
      if (!resultados.length) {
        if (lista.children.length > 0) {
          mensagem("As sugestões encontradas continuam disponíveis. Escolha uma opção da lista.", "info");
          return;
        }
        delete lista.dataset.consulta;
        mensagem(opcoes.automatico
          ? "Não encontramos esse endereço. Confira a rua ou tente uma busca mais curta."
          : "Não encontramos esse endereço em Guarulhos. Confira a rua e tente novamente.", "erro");
        return;
      }
      // Confirma espacialmente o bairro de todas as opções antes de exibi-las.
      // O rótulo do Geoapify nunca é apresentado como bairro confirmado.
      let bairrosPorIndice = [];
      try {
        const banco = window.bancoLigfood || window.bancoClientesLigfood;
        if (!banco?.functions?.invoke) throw new Error("Consulta espacial indisponível.");
        const { data, error } = await banco.functions.invoke("ligfood-consultar-previa-entrega", {
          body: {
            somente_bairros: true,
            bairro: "",
            enderecos: resultados.map(item => ({ latitude: item.latitude, longitude: item.longitude }))
          }
        });
        if (error || data?.success !== true || !Array.isArray(data?.bairros)) {
          throw error || new Error(data?.error || "Não foi possível confirmar os bairros.");
        }
        bairrosPorIndice = data.bairros;
      } catch (erroBairro) {
        console.warn("LIGFOOD: não foi possível confirmar os bairros das sugestões:", erroBairro);
      }
      lista.replaceChildren();
      lista.dataset.consulta = consulta;
      resultados.slice(0, 5).forEach((endereco, indice) => {
        const opcao = document.createElement("button");
        opcao.type = "button";
        opcao.className = "ligfood-entrada-resultado";
        const validacao = bairrosPorIndice.find(item => Number(item.indice) === indice);
        const bairroConfirmado = validacao?.conflito ? "" : String(validacao?.bairro || "").trim();
        const enderecoExibicao = {
          ...endereco,
          bairro: bairroConfirmado,
          bairro_validado_espacialmente: true,
          endereco_formatado: [endereco.rua, endereco.numero, bairroConfirmado, "Guarulhos - SP"].filter(Boolean).join(", ")
        };
        opcao.textContent = enderecoExibicao.endereco_formatado;
        opcao.addEventListener("click", () => selecionarEndereco(enderecoExibicao, "texto"));
        lista.appendChild(opcao);
      });
      mensagem("Endereço encontrado. Escolha a opção correta.");
    } catch (erro) {
      if (sequencia === sequenciaBuscaEndereco) {
        mensagem(erro?.message || "Não foi possível buscar o endereço agora. Tente novamente.", "erro");
      }
    } finally {
      if (sequencia === sequenciaBuscaEndereco && botao && !opcoes.automatico) {
        botao.disabled = false;
        botao.textContent = "Buscar";
      }
    }
  }

  function programarSugestoesEndereco() {
    // Autocomplete com debounce: consulta somente após pausa na digitação,
    // evitando uma chamada por tecla. Requisições antigas são invalidadas.
    clearTimeout(temporizadorBuscaEndereco);
    sequenciaBuscaEndereco++;
    const lista = $("ligfood-entrada-resultados");
    const consulta = String($("ligfood-entrada-buscar")?.value || "").trim();
    const anterior = normalizar(lista?.dataset.consulta || "");
    const atual = normalizar(consulta);
    if (lista && lista.children.length && (!anterior || !atual.startsWith(anterior))) {
      lista.replaceChildren();
      delete lista.dataset.consulta;
    }
    if (consulta.length < 5) {
      mensagem("");
      return;
    }
    mensagem("Procurando endereços...");
    temporizadorBuscaEndereco = setTimeout(() => {
      void buscarEndereco({ automatico: true });
    }, 650);
  }

  function usarGps() {
    if (localizacaoEmConsulta) return;
    if (!navigator.geolocation) {
      mensagem("Este aparelho não disponibiliza GPS. Digite seu endereço no campo de busca.", "erro");
      return;
    }
    localizacaoEmConsulta = true;
    const botao = $("ligfood-entrada-botao-gps");
    if (botao) { botao.disabled = true; botao.textContent = "Localizando..."; }
    mensagem("Aguardando sua autorização de localização...");
    navigator.geolocation.getCurrentPosition(async posicao => {
      const latitudeGPS = Number(posicao.coords.latitude);
      const longitudeGPS = Number(posicao.coords.longitude);
      try {
        let endereco = null;
        try {
          endereco = await buscarEnderecoCoordenadasSemGoogle(latitudeGPS, longitudeGPS);
        } catch (erroGeocodificacao) {
          // A falha do serviço de endereços não pode apagar uma coordenada GPS válida.
          console.warn("LIGFOOD: reverse geocoding falhou; a cobertura será consultada pelas coordenadas.", erroGeocodificacao);
        }
        if (!endereco) endereco = {};
        endereco = {
          ...endereco,
          rua: String(endereco.rua || "Localização GPS"),
          numero: String(endereco.numero || "s/n"),
          cidade: "Guarulhos",
          estado: "São Paulo",
          latitude: latitudeGPS,
          longitude: longitudeGPS,
          endereco_formatado: endereco.endereco_formatado ||
            [endereco.rua || "Localização GPS", endereco.numero || "s/n", endereco.bairro, "Guarulhos - SP"].filter(Boolean).join(", ")
        };
        selecionarEndereco(endereco, "gps", posicao.coords.accuracy);
      } catch (erro) {
        mensagem(erro?.message || "Não foi possível consultar sua localização. Tente novamente ou digite seu endereço.", "erro");
      } finally {
        localizacaoEmConsulta = false;
        if (botao) { botao.disabled = false; botao.textContent = "Usar minha localização atual"; }
      }
    }, erro => {
      localizacaoEmConsulta = false;
      if (botao) { botao.disabled = false; botao.textContent = "Usar minha localização atual"; }
      mensagem(erro.code === 1
        ? "Permissão de localização não concedida. Você pode digitar seu endereço."
        : "Não foi possível obter o GPS. Tente novamente ou digite seu endereço.", "erro");
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  async function confirmarEndereco(opcoes = {}) {
    if (!enderecoSelecionado) {
      mensagem("Primeiro escolha um endereço.", "erro");
      return;
    }
    const campoBairro = $("ligfood-entrada-bairro");
    const bairros = window.ligfoodBairrosEntrega;
    const carregando = $("ligfood-entrada-botao-confirmar");
    if (carregando) { carregando.disabled = true; carregando.textContent = "Consultando entrega..."; }
    try {
      await bairros.carregar();
      let bairro = String(opcoes.bairroAutomatico || bairros.resolver(campoBairro?.value) || enderecoSelecionado.bairroMapa || "").trim();
      if (campoBairro) campoBairro.value = bairro;
      // Se a busca não trouxe CEP, tenta obtê-lo pelas coordenadas sem usar Google.
      if (!String(enderecoSelecionado.cep || "").trim() &&
          Number.isFinite(enderecoSelecionado.latitude) && Number.isFinite(enderecoSelecionado.longitude)) {
        try {
          const enderecoReverso = await buscarEnderecoCoordenadasSemGoogle(
            enderecoSelecionado.latitude, enderecoSelecionado.longitude
          );
          enderecoSelecionado.cep = String(enderecoReverso?.cep || "").trim();
        } catch (erroCep) {
          console.info("LIGFOOD: CEP indisponível no geocodificador; endereço seguirá normalmente.", erroCep);
        }
      }
      mensagem("Verificando a rota real de moto e as taxas dos restaurantes...");
      const banco = window.bancoLigfood || window.bancoClientesLigfood;
      if (!banco?.functions?.invoke) throw new Error("A conexão com o sistema está indisponível.");
      const { data, error } = await banco.functions.invoke("ligfood-consultar-previa-entrega", {
        body: {
          latitude: enderecoSelecionado.latitude,
          longitude: enderecoSelecionado.longitude,
          bairro
        }
      });
      if (error) throw new Error(error.message || "Não foi possível consultar a entrega.");
      // O bairro exibido deve vir exclusivamente da validação espacial do servidor,
      // nunca do rótulo inicial fornecido pelo geocodificador.
      bairro = String(data.bairro || "").trim();
      if (!bairro) throw new Error("Não foi possível confirmar o bairro deste endereço pelas coordenadas.");
      enderecoSelecionado.bairroMapa = bairro;
      enderecoSelecionado.formatado = [
        enderecoSelecionado.rua, enderecoSelecionado.numero, bairro, "Guarulhos - SP"
      ].filter(Boolean).join(", ");
      if (campoBairro) campoBairro.value = bairro;
      const enderecoExibido = $("ligfood-entrada-endereco-escolhido");
      if (enderecoExibido) enderecoExibido.textContent = enderecoSelecionado.formatado;
      const resumo = $("ligfood-endereco-resumo");
      if (resumo) resumo.textContent = [enderecoSelecionado.formatado, "Bairro: " + bairro].filter(Boolean).join(" • ");
      if (!data?.success) throw new Error(data?.error || "Não foi possível confirmar a entrega para este endereço.");
      const disponiveis = (data.restaurantes || []).filter(item => item.disponivel === true);
      if (!disponiveis.length) {
        throw new Error("No momento, nenhum restaurante parceiro atende este endereço dentro do limite de entrega.");
      }

      window.ligfoodPreviaRestaurantesDisponiveis = disponiveis;
      window.ligfoodPreviaPorRestaurante = Object.fromEntries(
        disponiveis.map(item => [String(item.restaurante_id), item])
      );
      window.ligfoodEnderecoConfirmado = true;
      window.ligfoodEnderecoEntregaAtual = {
        rua: enderecoSelecionado.rua,
        numero: enderecoSelecionado.numero,
        bairro,
        cep: enderecoSelecionado.cep,
        latitude: enderecoSelecionado.latitude,
        longitude: enderecoSelecionado.longitude,
        formatado: enderecoSelecionado.formatado,
        origem: enderecoSelecionado.origem,
        precisaoGps: enderecoSelecionado.precisaoGps
      };

      try {
        const enderecoPersistido = {
          ...window.ligfoodEnderecoEntregaAtual,
          usuarioAuthId: window.obterUsuarioClienteLigfood?.()?.id || null,
          salvoEm: Date.now(),
          restaurantes: disponiveis
        };
        localStorage.setItem(CHAVE_ENDERECO_PENDENTE, JSON.stringify(enderecoPersistido));
        localStorage.setItem(CHAVE_ULTIMO_ENDERECO, JSON.stringify(enderecoPersistido));
      } catch (erroStorage) {
        console.warn("LIGFOOD: não foi possível manter temporariamente o endereço escolhido.", erroStorage);
      }

      const campoAntigo = $("ligfood-bairro-entrega");
      if (campoAntigo) campoAntigo.value = bairro;
      bairros.salvar(bairro);

      document.body.classList.add("ligfood-endereco-confirmado");
      document.body.classList.remove("ligfood-login-aberto");
      mensagem(data.consulta_parcial
        ? "Endereço confirmado. Algumas lojas não puderam ser verificadas agora; mostramos somente as entregas confirmadas."
        : "");
      if (typeof window.ligfoodCarregarRestaurantes === "function") {
        await window.ligfoodCarregarRestaurantes();
      }
      window.dispatchEvent(new CustomEvent("ligfood:previa-entrega-confirmada", {
        detail: { bairro, restaurantes: disponiveis }
      }));
    } catch (erro) {
      // No modelo por bairros cadastrados, o cliente não corrige nem escolhe bairro.
      // Falhas de identificação/cobertura são exibidas como mensagem e exigem rever o endereço.
      $("ligfood-entrada-etapa-bairro").hidden = true;
      mensagem(erro?.message || "Não foi possível confirmar a entrega. Confira o endereço e tente novamente.", "erro");
    } finally {
      if (carregando) { carregando.disabled = false; carregando.textContent = "Confirmar endereço"; }
    }
  }

  function voltarBusca() {
    clearTimeout(temporizadorBuscaEndereco);
    sequenciaBuscaEndereco++;
    $("ligfood-entrada-etapa-bairro").hidden = true;
    $("ligfood-entrada-busca").hidden = false;
    $("ligfood-entrada-botao-gps").hidden = false;
    enderecoSelecionado = null;
    mensagem("Digite seu endereço ou use sua localização atual.");
  }

  function abrirLogin(evento) {
    evento.preventDefault();
    document.body.classList.add("ligfood-login-aberto");
    const conta = $("conta-cliente");
    if (conta) {
      conta.hidden = false;
      conta.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function extrairEnderecoPerfil(perfil) {
    const texto = String(perfil?.endereco || "");
    if (!texto) return null;
    const partes = texto.split("|").map(parte => parte.trim());
    const valores = {};
    partes.forEach(parte => {
      const posicao = parte.indexOf(":");
      if (posicao > 0) valores[normalizar(parte.slice(0, posicao))] = parte.slice(posicao + 1).trim();
    });
    const numeroParte = partes.find(parte => /^n[ºo]\s*/i.test(parte));
    const numero = numeroParte ? numeroParte.replace(/^n[ºo]\s*/i, "").trim() : valores.numero || "";
    const rua = valores.rua || valores.logradouro || "";
    const bairro = valores.bairro || "";
    return rua && numero && bairro ? { rua, numero, bairro } : null;
  }


  async function buscarEnderecoPerfilSalvoNoBanco(enderecoPerfil, usuario) {
    const banco = window.bancoClientesLigfood || window.bancoLigfood;
    const authUserId = String(usuario?.id || "");
    if (!banco || !authUserId) return null;

    // A tabela cliente_enderecos já guarda coordenadas confirmadas.
    // A política RLS limita a leitura aos endereços do próprio usuário.
    const { data, error } = await banco
      .from("cliente_enderecos")
      .select("id,rua,numero,bairro,cidade,estado,complemento,latitude,longitude,precisao,validado_em,ativo")
      .eq("auth_user_id", authUserId)
      .eq("ativo", true)
      .order("validado_em", { ascending: false })
      .limit(200);

    if (error) {
      console.warn("LIGFOOD: não foi possível consultar coordenadas já salvas:", error);
      return null;
    }

    const limparBairro = valor => normalizar(valor)
      .replace(/^(jardim|jd)\s+/, "")
      .trim();
    const limparRua = valor => normalizar(valor)
      .replace(/^(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\s+/, "")
      .trim();
    const ruaAlvo = limparRua(enderecoPerfil.rua);
    const numeroAlvo = normalizar(enderecoPerfil.numero).replace(/[^a-z0-9]/g, "");
    const bairroAlvo = limparBairro(enderecoPerfil.bairro);

    const correspondencias = (Array.isArray(data) ? data : []).filter(item => {
      const ruaOk = limparRua(item.rua) === ruaAlvo;
      const numeroOk = normalizar(item.numero).replace(/[^a-z0-9]/g, "") === numeroAlvo;
      const bairroOk = limparBairro(item.bairro) === bairroAlvo;
      const cidadeOk = normalizar(item.cidade).includes("guarulhos");
      const estadoOk = normalizar(item.estado) === "sp" || normalizar(item.estado) === "sao paulo";
      const latitude = Number(item.latitude);
      const longitude = Number(item.longitude);
      const coordenadasOk = Number.isFinite(latitude) && Number.isFinite(longitude) &&
        latitude >= -23.60 && latitude <= -23.30 &&
        longitude >= -46.60 && longitude <= -46.30;
      const precisaoOk = ["exata", "aproximada"].includes(String(item.precisao || ""));
      return ruaOk && numeroOk && bairroOk && cidadeOk && estadoOk && coordenadasOk && precisaoOk;
    });

    if (!correspondencias.length) return null;
    const salvo = correspondencias[0];
    return {
      rua: salvo.rua,
      numero: salvo.numero,
      bairro: salvo.bairro,
      cidade: salvo.cidade,
      estado: "São Paulo",
      latitude: Number(salvo.latitude),
      longitude: Number(salvo.longitude),
      endereco_formatado: [salvo.rua, salvo.numero, salvo.bairro, "Guarulhos - SP"].filter(Boolean).join(", "),
      origem: "perfil"
    };
  }

  async function buscarEnderecoPerfilSemGoogle(enderecoPerfil) {
    const consulta = [enderecoPerfil.rua, enderecoPerfil.numero, enderecoPerfil.bairro, "Guarulhos", "São Paulo", "Brasil"].join(", ");
    const params = new URLSearchParams({ q: consulta, limit: "12", lang: "pt" });
    const response = await fetch("https://photon.komoot.io/api/?" + params.toString(), {
      headers: { "Accept": "application/json" }
    });
    if (!response.ok) throw new Error("O serviço gratuito de endereços está temporariamente indisponível.");
    const payload = await response.json();
    const recursos = Array.isArray(payload?.features) ? payload.features : [];
    const limparTipo = valor => normalizar(valor).replace(/^(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\s+/, "");
    const ruaInformada = limparTipo(enderecoPerfil.rua);
    const numeroInformado = normalizar(enderecoPerfil.numero);
    const candidatos = recursos.map(feature => {
      const p = feature?.properties || {};
      const coords = feature?.geometry?.coordinates || [];
      const rua = String(p.street || p.name || p.streetname || "").trim();
      const numero = String(p.housenumber || p.house_number || "").trim();
      const cidade = String(p.city || p.municipality || p.locality || p.county || "").trim();
      const estado = String(p.state || p.statecode || "").trim();
      // No Photon, prioriza neighbourhood/suburb antes do distrito administrativo.
      const bairro = String(p.neighbourhood || p.suburb || p.locality || p.district || "").trim();
      const latitude = Number(coords[1]);
      const longitude = Number(coords[0]);
      if (!rua || limparTipo(rua) !== ruaInformada ||
          !numero || normalizar(numero) !== numeroInformado ||
          !normalizar(cidade).includes("guarulhos") ||
          !(normalizar(estado).includes("sao paulo") || normalizar(estado) === "sp") ||
          !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          latitude < -23.60 || latitude > -23.30 ||
          longitude < -46.60 || longitude > -46.30) return null;
      return {
        rua, numero, bairro, cidade: "Guarulhos", estado: "São Paulo",
        latitude, longitude,
        endereco_formatado: [rua, numero, bairro, "Guarulhos - SP"].filter(Boolean).join(", ")
      };
    }).filter(Boolean);
    return candidatos.length === 1 ? candidatos[0] : null;
  }

  async function prepararEntradaParaSessao(perfil, usuario) {
    const idUsuario = String(usuario?.id || "");
    if (!idUsuario || usuarioSessaoPreparado === idUsuario || preparandoEnderecoSessao) return;
    preparandoEnderecoSessao = true;
    try {
      let salvo = lerEnderecoPendente() || lerUltimoEnderecoConfirmado();
      if (salvo?.usuarioAuthId && salvo.usuarioAuthId !== idUsuario) {
        limparEnderecoPendente();
        try { localStorage.removeItem(CHAVE_ULTIMO_ENDERECO); } catch (_) {}
        salvo = null;
        document.body.classList.remove("ligfood-endereco-confirmado");
      }
      if (salvo) {
        enderecoSelecionado = {
          rua: salvo.rua, numero: salvo.numero, bairroMapa: salvo.bairro,
          cidade: salvo.cidade || "Guarulhos", estado: salvo.estado || "São Paulo",
          cep: String(salvo.cep || "").trim(),
          latitude: Number(salvo.latitude), longitude: Number(salvo.longitude),
          formatado: salvo.formatado || "", origem: salvo.origem || "perfil",
          precisaoGps: Number(salvo.precisaoGps || 0)
        };
        document.body.classList.remove("ligfood-endereco-confirmado");
        window.ligfoodEnderecoConfirmado = false;
        window.ligfoodPreviaRestaurantesDisponiveis = [];
        window.ligfoodPreviaPorRestaurante = {};
        const campoBairro = $("ligfood-entrada-bairro");
        if (campoBairro) campoBairro.value = salvo.bairro;
        const etapaBairro = $("ligfood-entrada-etapa-bairro");
        if (etapaBairro) etapaBairro.hidden = false;
        $("ligfood-entrada-busca") && ($("ligfood-entrada-busca").hidden = true);
        $("ligfood-entrada-botao-gps") && ($("ligfood-entrada-botao-gps").hidden = true);
        const associado = { ...salvo, usuarioAuthId: idUsuario };
        try {
          localStorage.setItem(CHAVE_ENDERECO_PENDENTE, JSON.stringify(associado));
          localStorage.setItem(CHAVE_ULTIMO_ENDERECO, JSON.stringify(associado));
        } catch (_) {}
        // Se já há resultado de cobertura salvo junto ao endereço, reaproveita-o.
        // Isso evita nova chamada ao Google e nova consulta de cobertura a cada recarga.
        if (Array.isArray(salvo.restaurantes) && salvo.restaurantes.length) {
          window.ligfoodEnderecoConfirmado = true;
          window.ligfoodEnderecoEntregaAtual = { ...associado };
          window.ligfoodPreviaRestaurantesDisponiveis = salvo.restaurantes.filter(item => item.disponivel === true);
          window.ligfoodPreviaPorRestaurante = Object.fromEntries(
            window.ligfoodPreviaRestaurantesDisponiveis.map(item => [String(item.restaurante_id), item])
          );
          document.body.classList.add("ligfood-endereco-confirmado");
          document.body.classList.remove("ligfood-login-aberto");
          const resumoSalvo = $("ligfood-endereco-resumo");
          if (resumoSalvo) resumoSalvo.textContent = [salvo.formatado, "Bairro: " + salvo.bairro].filter(Boolean).join(" • ");
          if (typeof window.ligfoodCarregarRestaurantes === "function") await window.ligfoodCarregarRestaurantes();
        } else {
          await confirmarEndereco({ automatico: true });
        }
        usuarioSessaoPreparado = idUsuario;
        return;
      }

      const enderecoPerfil = extrairEnderecoPerfil(perfil);
      if (!enderecoPerfil) {
        mensagem("Sua conta está conectada. Informe ou confirme o endereço para encontrar os restaurantes que entregam aí.");
        usuarioSessaoPreparado = idUsuario;
        return;
      }

      const consulta = [enderecoPerfil.rua, enderecoPerfil.numero, enderecoPerfil.bairro, "Guarulhos - SP"].join(", ");
      const campoBusca = $("ligfood-entrada-buscar");
      if (campoBusca) campoBusca.value = consulta;

      // Primeiro reaproveita as coordenadas já confirmadas e guardadas pelo LIGFOOD.
      // Só consulta o Photon se este endereço ainda não existir em cliente_enderecos.
      const enderecoBanco = await buscarEnderecoPerfilSalvoNoBanco(enderecoPerfil, usuario);
      if (enderecoBanco) {
        mensagem("Endereço salvo localizado. Reaproveitando as coordenadas confirmadas e consultando a entrega...");
        selecionarEndereco(enderecoBanco, "perfil");
        const campoBairroSalvo = $("ligfood-entrada-bairro");
        if (campoBairroSalvo) campoBairroSalvo.value = enderecoBanco.bairro;
        await confirmarEndereco({ automatico: true });
        usuarioSessaoPreparado = idUsuario;
        return;
      }

      mensagem("Encontramos o endereço salvo na sua conta. Conferindo a localização...");
      // Photon fica como alternativa somente quando não há coordenadas confirmadas no cadastro.
      const candidato = await buscarEnderecoPerfilSemGoogle(enderecoPerfil);
      if (candidato) {
        const bairroMapa = String(candidato.bairro || "").trim();
        const resolverBairro = window.ligfoodBairrosEntrega?.resolver;
        const bairroMapaCanonico = resolverBairro?.(bairroMapa) || "";
        const bairroPerfilCanonico = resolverBairro?.(enderecoPerfil.bairro) || "";
        // Se mapa e perfil identificarem bairros cadastrados diferentes, não escolher
        // silenciosamente: mantém a confirmação manual para evitar consultar cobertura errada.
        if (bairroMapaCanonico && bairroPerfilCanonico && bairroMapaCanonico !== bairroPerfilCanonico) {
          if (campoBusca) campoBusca.value = consulta;
          mensagem("O mapa e o endereço salvo indicaram bairros diferentes. Confira o endereço e o bairro antes de continuar.");
          const etapaBairro = $("ligfood-entrada-etapa-bairro");
          if (etapaBairro) etapaBairro.hidden = false;
          const campoBairro = $("ligfood-entrada-bairro");
          if (campoBairro) campoBairro.value = enderecoPerfil.bairro;
          return;
        }
        // Se o mapa não trouxer um bairro reconhecido, usa o bairro cadastrado do perfil,
        // mantendo rua, número e coordenadas vindos da busca geográfica.
        const enderecoParaConfirmar = {
          ...candidato,
          bairro: bairroMapaCanonico || bairroPerfilCanonico || bairroMapa || enderecoPerfil.bairro
        };
        selecionarEndereco(enderecoParaConfirmar, "perfil");
        const campoBairro = $("ligfood-entrada-bairro");
        if (campoBairro) campoBairro.value = bairroMapaCanonico || bairroPerfilCanonico || enderecoPerfil.bairro;
        await confirmarEndereco({ automatico: true });
      } else {
        if (campoBusca) campoBusca.value = consulta;
        mensagem("Não conseguimos confirmar automaticamente o endereço salvo. Confira rua e número para continuar; não fizemos consulta ao Google.");
        const etapaBusca = $("ligfood-entrada-busca");
        if (etapaBusca) etapaBusca.hidden = false;
        const gps = $("ligfood-entrada-botao-gps");
        if (gps) gps.hidden = false;
      }
      usuarioSessaoPreparado = idUsuario;
    } catch (erro) {
      console.warn("LIGFOOD: não foi possível recuperar automaticamente o endereço da conta:", erro);
      document.body.classList.remove("ligfood-endereco-confirmado");
      window.ligfoodEnderecoConfirmado = false;
      const enderecoFallback = extrairEnderecoPerfil(perfil);
      const campoBuscaFallback = $("ligfood-entrada-buscar");
      if (enderecoFallback && campoBuscaFallback) {
        campoBuscaFallback.value = [enderecoFallback.rua, enderecoFallback.numero, enderecoFallback.bairro, "Guarulhos - SP"].join(", ");
      }
      const etapaBuscaFallback = $("ligfood-entrada-busca");
      if (etapaBuscaFallback) etapaBuscaFallback.hidden = false;
      const gpsFallback = $("ligfood-entrada-botao-gps");
      if (gpsFallback) gpsFallback.hidden = false;
      mensagem(enderecoFallback
        ? "Sua conta está conectada. Recuperamos o endereço salvo, mas não foi possível confirmar as coordenadas automaticamente. Confira o endereço e toque em Buscar."
        : "Sua conta está conectada. Confirme seu endereço para continuar.");
      usuarioSessaoPreparado = idUsuario;
    } finally {
      preparandoEnderecoSessao = false;
    }
  }

  window.ligfoodPrepararEntradaParaSessao = prepararEntradaParaSessao;

  async function iniciar() {
    const enderecoRestaurado = restaurarEnderecoPendente();
    if (!enderecoRestaurado) {
      window.ligfoodEnderecoConfirmado = false;
      window.ligfoodEnderecoEntregaAtual = null;
      window.ligfoodPreviaRestaurantesDisponiveis = [];
      window.ligfoodPreviaPorRestaurante = {};
    }
    try {
      await window.ligfoodBairrosEntrega?.carregar?.();
    } catch (erro) {
      console.warn("LIGFOOD: não foi possível carregar a lista de bairros para a entrada.", erro);
    }
    $("ligfood-entrada-botao-buscar")?.addEventListener("click", () => {
      clearTimeout(temporizadorBuscaEndereco);
      buscarEndereco();
    });
    $("ligfood-entrada-buscar")?.addEventListener("input", programarSugestoesEndereco);
    $("ligfood-entrada-buscar")?.addEventListener("keydown", evento => {
      if (evento.key === "Enter") {
        evento.preventDefault();
        clearTimeout(temporizadorBuscaEndereco);
        buscarEndereco();
      }
    });
    $("ligfood-entrada-botao-gps")?.addEventListener("click", usarGps);
    $("ligfood-entrada-botao-confirmar")?.addEventListener("click", confirmarEndereco);
    $("ligfood-entrada-voltar")?.addEventListener("click", voltarBusca);
    $("ligfood-entrada-entrar")?.addEventListener("click", abrirLogin);
    $("ligfood-alterar-endereco")?.addEventListener("click", abrirEntrada);
    mostrarBairros();
    if (enderecoRestaurado && typeof window.ligfoodCarregarRestaurantes === "function") {
      await window.ligfoodCarregarRestaurantes();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
