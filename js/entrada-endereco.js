/* LIGFOOD — entrada por endereço e consulta antecipada de cobertura.
   Mantém coordenadas somente na memória e não cria endereço/cotação no banco. */
(function () {
  "use strict";

  const $ = id => document.getElementById(id);
  const normalizar = valor => String(valor || "").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");

  let enderecoSelecionado = null;
  let localizacaoEmConsulta = false;

  function mensagem(texto, tipo) {
    const area = $("ligfood-entrada-mensagem");
    if (!area) return;
    area.textContent = texto || "";
    area.dataset.tipo = tipo || "info";
  }

  function abrirEntrada() {
    document.body.classList.remove("ligfood-endereco-confirmado", "ligfood-login-aberto");
    window.ligfoodEnderecoConfirmado = false;
    window.ligfoodPreviaRestaurantesDisponiveis = [];
    window.ligfoodPreviaPorRestaurante = {};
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

  function selecionarEndereco(endereco, origem) {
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
      origem
    };

    $("ligfood-entrada-endereco-escolhido").textContent =
      enderecoSelecionado.formatado ||
      [enderecoSelecionado.rua, enderecoSelecionado.numero, enderecoSelecionado.bairroMapa, "Guarulhos - SP"].filter(Boolean).join(", ");

    const campoBairro = $("ligfood-entrada-bairro");
    const bairroCanonico = window.ligfoodBairrosEntrega?.resolver?.(enderecoSelecionado.bairroMapa) || "";
    campoBairro.value = bairroCanonico || enderecoSelecionado.bairroMapa || "";
    mostrarBairros();

    $("ligfood-entrada-etapa-bairro").hidden = false;
    $("ligfood-entrada-resultados").replaceChildren();
    $("ligfood-entrada-busca").hidden = true;
    $("ligfood-entrada-botao-gps").hidden = true;
    mensagem("Confira o endereço e confirme ou corrija o bairro antes de consultar a entrega.");
    campoBairro.focus();
  }

  async function buscarEndereco() {
    const campo = $("ligfood-entrada-buscar");
    const consulta = String(campo?.value || "").trim();
    if (consulta.length < 5) {
      mensagem("Digite a rua e o número para buscar o endereço.", "erro");
      campo?.focus();
      return;
    }
    const botao = $("ligfood-entrada-botao-buscar");
    if (botao) { botao.disabled = true; botao.textContent = "Buscando..."; }
    mensagem("Buscando endereço no mapa...");
    try {
      const resultados = await window.LIGFOODGoogleMaps.buscarEnderecoTexto(consulta);
      const lista = $("ligfood-entrada-resultados");
      lista.replaceChildren();
      if (!resultados.length) {
        mensagem("Não encontramos esse endereço em Guarulhos. Confira a rua e o número.", "erro");
        return;
      }
      resultados.slice(0, 5).forEach((endereco, indice) => {
        const opcao = document.createElement("button");
        opcao.type = "button";
        opcao.className = "ligfood-entrada-resultado";
        opcao.textContent = endereco.endereco_formatado || [endereco.rua, endereco.numero, endereco.bairro].filter(Boolean).join(", ");
        opcao.addEventListener("click", () => selecionarEndereco(endereco, "texto"));
        lista.appendChild(opcao);
      });
      mensagem("Escolha o endereço correto na lista.");
    } catch (erro) {
      mensagem(erro?.message || "Não foi possível buscar o endereço agora. Tente novamente.", "erro");
    } finally {
      if (botao) { botao.disabled = false; botao.textContent = "Buscar"; }
    }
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
        selecionarEndereco(endereco, "gps");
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

  async function confirmarEndereco() {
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
        formatado: enderecoSelecionado.formatado
      };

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
      mensagem(erro?.message || "Não foi possível confirmar a entrega. Tente novamente.", "erro");
    } finally {
      if (carregando) { carregando.disabled = false; carregando.textContent = "Confirmar endereço"; }
    }
  }

  function voltarBusca() {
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

  async function iniciar() {
    window.ligfoodEnderecoConfirmado = false;
    window.ligfoodPreviaRestaurantesDisponiveis = [];
    try {
      await window.ligfoodBairrosEntrega?.carregar?.();
    } catch (erro) {
      console.warn("LIGFOOD: não foi possível carregar a lista de bairros para a entrada.", erro);
    }
    $("ligfood-entrada-botao-buscar")?.addEventListener("click", buscarEndereco);
    $("ligfood-entrada-buscar")?.addEventListener("keydown", evento => {
      if (evento.key === "Enter") { evento.preventDefault(); buscarEndereco(); }
    });
    $("ligfood-entrada-botao-gps")?.addEventListener("click", usarGps);
    $("ligfood-entrada-botao-confirmar")?.addEventListener("click", confirmarEndereco);
    $("ligfood-entrada-voltar")?.addEventListener("click", voltarBusca);
    $("ligfood-entrada-entrar")?.addEventListener("click", abrirLogin);
    $("ligfood-alterar-endereco")?.addEventListener("click", abrirEntrada);
    mostrarBairros();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
