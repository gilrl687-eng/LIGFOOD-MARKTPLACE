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
  let ruaSelecionadaAutocomplete = "";
  let ultimaBuscaPhotonEm = 0;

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
    if (campoBusca) {
      campoBusca.value = "";
      campoBusca.placeholder = "Digite o nome da rua";
      campoBusca.setAttribute("aria-label", "Buscar rua ou endereço");
    }
    ruaSelecionadaAutocomplete = "";
    $("ligfood-entrada-resultados")?.replaceChildren();
    mensagem("Informe seu endereço para consultar os restaurantes que entregam aí.");
    $("ligfood-entrada-endereco")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function bairroDoComponente(endereco) {
    return String(endereco?.bairro || "").trim();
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
      bairroMapa: bairroDoComponente(endereco),
      cidade: String(endereco.cidade || "Guarulhos"),
      estado: String(endereco.estado || "São Paulo"),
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
    const bairroCanonico = window.ligfoodBairrosEntrega?.resolver?.(enderecoSelecionado.bairroMapa) || "";
    campoBairro.value = bairroCanonico || enderecoSelecionado.bairroMapa || "";
    mostrarBairros();

    $("ligfood-entrada-resultados").replaceChildren();
    $("ligfood-entrada-busca").hidden = true;
    $("ligfood-entrada-botao-gps").hidden = true;

    if (bairroCanonico && origem !== "perfil") {
      // Quando o Google identifica um bairro cadastrado, a consulta é automática.
      // Endereços recuperados do perfil são confirmados pelo fluxo de sessão, uma única vez.
      $("ligfood-entrada-etapa-bairro").hidden = true;
      mensagem("Bairro identificado: " + bairroCanonico + ". Consultando os restaurantes e a rota de entrega...");
      void confirmarEndereco({ automatico: true });
      return;
    }

    $("ligfood-entrada-etapa-bairro").hidden = false;
    mensagem("O mapa não identificou um bairro cadastrado. Confirme ou corrija o bairro para consultar a entrega.");
    campoBairro.focus();
  }

  function consultaTemNumero(consulta) {
    return /^.+[,\s]+\d+[a-z]?(?:[-/]\d+[a-z]?)?(?:\s*,.*)?$/i.test(String(consulta || "").trim());
  }

  async function buscarSugestoesRuas(consultaInformada) {
    const consulta = String(consultaInformada || "").trim();
    if (consulta.length < 3) return;

    const espera = Math.max(0, 1000 - (Date.now() - ultimaBuscaPhotonEm));
    if (espera > 0) {
      temporizadorBuscaEndereco = setTimeout(() => buscarSugestoesRuas(consulta), espera);
      return;
    }

    const sequencia = ++sequenciaBuscaEndereco;
    ultimaBuscaPhotonEm = Date.now();
    mensagem("Procurando ruas em Guarulhos...");
    try {
      const parametros = new URLSearchParams({
        q: consulta + ", Guarulhos, São Paulo, Brasil",
        limit: "8",
        lang: "pt",
        bbox: "-46.60,-23.60,-46.30,-23.30"
      });
      const resposta = await fetch("https://photon.komoot.io/api/?" + parametros.toString(), {
        headers: { Accept: "application/json", "Accept-Language": "pt-BR" }
      });
      if (!resposta.ok) throw new Error("Serviço de sugestões indisponível (HTTP " + resposta.status + ").");
      const dados = await resposta.json();
      if (sequencia !== sequenciaBuscaEndereco) return;

      const lista = $("ligfood-entrada-resultados");
      lista.replaceChildren();
      const vistos = new Set();
      const ruas = (Array.isArray(dados?.features) ? dados.features : []).reduce((itens, feature) => {
        const p = feature?.properties || {};
        const coords = feature?.geometry?.coordinates || [];
        const lng = Number(coords[0]), lat = Number(coords[1]);
        const cidade = normalizar([p.city, p.county, p.district, p.locality].filter(Boolean).join(" "));
        const estado = normalizar(p.state || "");
        const rua = String(p.street || ((p.osm_key === "highway" || p.type === "street" || p.layer === "street") ? p.name : "") || "").trim();
        const chave = normalizar(rua);
        const dentroDeGuarulhos = Number.isFinite(lat) && Number.isFinite(lng) &&
          lat >= -23.60 && lat <= -23.30 && lng >= -46.60 && lng <= -46.30;
        const contextoValido = cidade.includes("guarulhos") &&
          (!estado || estado === "sao paulo" || estado === "sp");
        if (!rua || !chave || vistos.has(chave) || !dentroDeGuarulhos || !contextoValido) return itens;
        vistos.add(chave);
        itens.push({
          rua,
          bairro: String(p.district || p.suburb || p.neighbourhood || "").trim()
        });
        return itens;
      }, []);

      if (!ruas.length) {
        mensagem("Não encontramos essa rua nas sugestões. Confira o nome ou continue digitando.", "erro");
        return;
      }

      ruas.slice(0, 6).forEach(item => {
        const opcao = document.createElement("button");
        opcao.type = "button";
        opcao.className = "ligfood-entrada-resultado";
        opcao.textContent = [item.rua, item.bairro].filter(Boolean).join(" — ");
        opcao.addEventListener("click", () => {
          clearTimeout(temporizadorBuscaEndereco);
          sequenciaBuscaEndereco++;
          ruaSelecionadaAutocomplete = item.rua;
          const campo = $("ligfood-entrada-buscar");
          if (campo) {
            campo.value = item.rua + ", ";
            campo.placeholder = "Digite o número do imóvel";
            campo.setAttribute("aria-label", "Digite o número do imóvel na rua escolhida");
            campo.focus();
            const fim = campo.value.length;
            campo.setSelectionRange(fim, fim);
          }
          lista.replaceChildren();
          mensagem("Rua selecionada. Agora digite o número do imóvel para confirmar o endereço.");
        });
        lista.appendChild(opcao);
      });
      mensagem("Escolha a rua correta na lista. Depois informe o número do imóvel.");
    } catch (erro) {
      if (sequencia === sequenciaBuscaEndereco) {
        mensagem(erro?.message || "Não foi possível carregar sugestões agora. Tente novamente.", "erro");
      }
    }
  }

  async function buscarEndereco(opcoes = {}) {
    const campo = $("ligfood-entrada-buscar");
    const consulta = String(campo?.value || "").trim();
    if (!consultaTemNumero(consulta)) {
      const ruaJaEscolhida = ruaSelecionadaAutocomplete &&
        normalizar(consulta).startsWith(normalizar(ruaSelecionadaAutocomplete));
      if (ruaJaEscolhida) {
        mensagem("Digite o número do imóvel depois do nome da rua.", "erro");
        campo?.focus();
      } else {
        await buscarSugestoesRuas(consulta);
      }
      return;
    }
    if (consulta.length < 5) return;
    const botao = $("ligfood-entrada-botao-buscar");
    const sequencia = ++sequenciaBuscaEndereco;
    if (botao && !opcoes.automatico) { botao.disabled = true; botao.textContent = "Buscando..."; }
    if (!opcoes.automatico) mensagem("Buscando endereço no mapa...");
    try {
      const resultados = await window.LIGFOODGoogleMaps.buscarEnderecoTexto(consulta);
      if (sequencia !== sequenciaBuscaEndereco || String(campo?.value || "").trim() !== consulta) return;
      const lista = $("ligfood-entrada-resultados");
      lista.replaceChildren();
      if (!resultados.length) {
        mensagem(opcoes.automatico
          ? "Não encontramos esse endereço exato. Confira a rua e o número ou toque em Buscar."
          : "Não encontramos esse endereço em Guarulhos. Confira a rua e o número.", "erro");
        return;
      }
      resultados.slice(0, 5).forEach(endereco => {
        const opcao = document.createElement("button");
        opcao.type = "button";
        opcao.className = "ligfood-entrada-resultado";
        opcao.textContent = endereco.endereco_formatado || [endereco.rua, endereco.numero, endereco.bairro].filter(Boolean).join(", ");
        opcao.addEventListener("click", () => selecionarEndereco(endereco, "texto"));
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
    clearTimeout(temporizadorBuscaEndereco);
    const campo = $("ligfood-entrada-buscar");
    const consulta = String(campo?.value || "").trim();
    sequenciaBuscaEndereco++;
    $("ligfood-entrada-resultados")?.replaceChildren();

    if (ruaSelecionadaAutocomplete &&
        !normalizar(consulta).startsWith(normalizar(ruaSelecionadaAutocomplete))) {
      ruaSelecionadaAutocomplete = "";
      if (campo) {
        campo.placeholder = "Digite o nome da rua";
        campo.setAttribute("aria-label", "Buscar rua ou endereço");
      }
    }

    if (consulta.length < 3) {
      mensagem("Digite pelo menos 3 letras do nome da rua para ver sugestões.");
      return;
    }

    if (consultaTemNumero(consulta)) {
      mensagem("Procurando o endereço completo...");
      temporizadorBuscaEndereco = setTimeout(() => {
        if (String(campo?.value || "").trim() === consulta) {
          void buscarEndereco({ automatico: true });
        }
      }, 1100);
      return;
    }

    const ruaJaEscolhida = ruaSelecionadaAutocomplete &&
      normalizar(consulta).startsWith(normalizar(ruaSelecionadaAutocomplete));
    if (ruaJaEscolhida) {
      mensagem("Rua selecionada. Digite o número do imóvel.");
      return;
    }

    mensagem("Procurando sugestões de ruas...");
    temporizadorBuscaEndereco = setTimeout(() => {
      if (String(campo?.value || "").trim() === consulta) {
        void buscarSugestoesRuas(consulta);
      }
    }, 1100);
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
      try {
        const endereco = await window.LIGFOODGoogleMaps.buscarEnderecoPorCoordenadas({
          lat: posicao.coords.latitude,
          lng: posicao.coords.longitude
        });
        if (!endereco) throw new Error("O mapa não conseguiu identificar seu endereço. Digite rua e número.");
        selecionarEndereco(endereco, "gps", posicao.coords.accuracy);
      } catch (erro) {
        mensagem(erro?.message || "Não foi possível identificar sua localização. Digite seu endereço.", "erro");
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
      const bairro = bairros.resolver(campoBairro.value);
      if (!bairro) throw new Error("Escolha um bairro da lista cadastrada ou corrija o nome informado pelo mapa.");
      campoBairro.value = bairro;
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

      const resumo = $("ligfood-endereco-resumo");
      if (resumo) resumo.textContent = [enderecoSelecionado.formatado, "Bairro: " + bairro].filter(Boolean).join(" • ");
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
      if (opcoes.automatico) {
        // Se a consulta automática falhar, devolve a etapa de correção ao cliente.
        $("ligfood-entrada-etapa-bairro").hidden = false;
        campoBairro?.focus();
      }
      mensagem(erro?.message || "Não foi possível confirmar a entrega. Tente novamente.", "erro");
    } finally {
      if (carregando) { carregando.disabled = false; carregando.textContent = "Confirmar endereço"; }
    }
  }

  function voltarBusca() {
    clearTimeout(temporizadorBuscaEndereco);
    sequenciaBuscaEndereco++;
    ruaSelecionadaAutocomplete = "";
    const campoBusca = $("ligfood-entrada-buscar");
    if (campoBusca) {
      campoBusca.placeholder = "Digite o nome da rua";
      campoBusca.setAttribute("aria-label", "Buscar rua ou endereço");
    }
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
        const associado = { ...salvo, usuarioAuthId: idUsuario, salvoEm: Date.now() };
        try {
          localStorage.setItem(CHAVE_ENDERECO_PENDENTE, JSON.stringify(associado));
          localStorage.setItem(CHAVE_ULTIMO_ENDERECO, JSON.stringify(associado));
        } catch (_) {}
        await confirmarEndereco();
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
      mensagem("Encontramos o endereço salvo na sua conta. Conferindo a localização...");
      const resultados = await window.LIGFOODGoogleMaps.buscarEnderecoTexto(consulta);
      const candidatos = (resultados || []).filter(item =>
        normalizar(item.rua) === normalizar(enderecoPerfil.rua) &&
        String(item.numero || "").trim() === String(enderecoPerfil.numero).trim() &&
        (!item.bairro || normalizar(item.bairro) === normalizar(enderecoPerfil.bairro))
      );
      if (candidatos.length === 1) {
        selecionarEndereco(candidatos[0], "perfil");
        const campoBairro = $("ligfood-entrada-bairro");
        if (campoBairro) campoBairro.value = enderecoPerfil.bairro;
        await confirmarEndereco();
      } else {
        if (campoBusca) campoBusca.value = consulta;
        mensagem("Seu endereço salvo foi recuperado. Confirme a opção correta para continuar, sem precisar digitar novamente.");
        await buscarEndereco();
      }
      usuarioSessaoPreparado = idUsuario;
    } catch (erro) {
      console.warn("LIGFOOD: não foi possível recuperar automaticamente o endereço da conta:", erro);
      document.body.classList.remove("ligfood-endereco-confirmado");
      window.ligfoodEnderecoConfirmado = false;
      mensagem("Sua conta está conectada. Confirme seu endereço para continuar.");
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
