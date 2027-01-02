
/* =========================================================
   LIGFOOD MARKETPLACE
   ARQUIVO: js/aplicativo.js
   VERSÃO: INTEGRADA E ORGANIZADA
   PARTE 1 DE 4
   ========================================================= */


/* =========================================================
   BLOCO 1 — CONFIGURAÇÕES GERAIS
   INÍCIO
   ========================================================= */

window.carrinhoLigfood = window.carrinhoLigfood || [];
window.carrinhoAbertoLigfood = false;

// INDICADOR APENAS VISUAL: nunca concede acesso ao Master.
// A autorização real continua sendo confirmada no Supabase.
function atualizarIndicadorVisualMasterLigfood(ativo) {
  try {
    if (ativo) {
      localStorage.setItem("ligfood-master-ui", "1");
    } else {
      localStorage.removeItem("ligfood-master-ui");
    }
  } catch (erro) {
    console.warn("LIGFOOD: não foi possível atualizar o indicador visual Master.", erro);
  }

  document.documentElement.classList.remove("ligfood-master-verificando");
}

const FRETE_LIGFOOD = 5.00;
const EMAIL_MASTER_LIGFOOD = "gilrl218@gmail.com";
const INTERVALO_PEDIDOS_LIGFOOD = 5000;

let intervaloPedidosLigfood = null;
let ultimoEstadoPedidosLigfood = "";
let idsPedidosConhecidosLigfood = null;
let somLiberadoLigfood = false;
let somAtivoLigfood = false;
let audioLigfood = null;
let formularioProdutoLigfood = null;


/* =========================================================
   BLOCO 1 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 2 — FUNÇÕES AUXILIARES
   INÍCIO
   ========================================================= */

function dinheiroLigfood(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

function criarElementoLigfood(tag, classe, texto) {
  const elemento = document.createElement(tag);

  if (classe) elemento.className = classe;

  if (texto !== undefined && texto !== null) {
    elemento.textContent = texto;
  }

  return elemento;
}

function normalizarCategoriaLigfood(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\\bii\\b/g, "2");
}

async function buscarTaxaEntregaBairroLigfood(restauranteId, bairro) {
  const nomeBairro = normalizarCategoriaLigfood(bairro);
  if (!restauranteId || !nomeBairro) return null;

  const banco = obterBancoLigfood();
  if (!banco) throw new Error("Conexão com o sistema indisponível.");

  const { data, error } = await banco
    .from("ligfood_taxas_entrega_bairro")
    .select("bairro,taxa,valor_entregador")
    .eq("restaurante_id", restauranteId)
    .eq("ativo", true);

  if (error) throw error;

  const registro = (data || []).find(item =>
    normalizarCategoriaLigfood(item.bairro) === nomeBairro
  );

  return registro ? {
    bairro: registro.bairro,
    taxaCliente: Number(registro.taxa),
    valorEntregador: registro.valor_entregador == null ? null : Number(registro.valor_entregador)
  } : null;
}

async function validarEnderecoCheckoutLigfood(rua, numero, bairro, complemento) {
  const banco = window.bancoClientesLigfood || obterBancoLigfood();
  if (!banco) throw new Error("Conexão com o sistema indisponível.");

  const normalizarMapa = valor => String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  const limparRuaMapa = valor => normalizarMapa(valor)
    .replace(/\b(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  // Remove apenas o prefixo "Jardim" e reconhece variações do setor de Bonsucesso.
  // Ponte Alta e Presidente Dutra permanecem bairros distintos.
  const familiaBonsucesso = new Set([
    "bonsucesso", "bom sucesso", "nova bonsucesso", "vila nova bonsucesso"
  ]);
  const limparBairroMapa = valor => {
    const nome = normalizarMapa(valor).replace(/^(jardim|jd)\s+/, "").trim();
    return familiaBonsucesso.has(nome) ? "bonsucesso" : nome;
  };
  const numeroMapa = valor => normalizarMapa(valor).replace(/[^a-z0-9]/g, "");

  // O bairro retornado pelo geocodificador não é usado como referência:
  // provedores podem devolver distrito administrativo (ex.: Jardim Presidente Dutra)
  // no campo neighbourhood. O bairro informado pelo cliente será validado pela
  // cobertura/taxa cadastrada, sem substituir o bairro por uma referência do mapa.
  const bairroResultadoMapa = (_p, _ruaInformada, _numeroInformado) => "";
  const consulta = [rua, numero, bairro, "Guarulhos", "São Paulo", "Brasil"].join(", ");
  const falhasMapa = [];
  let features = [];

  // Tenta Photon primeiro e Nominatim como alternativa no próprio navegador.
  try {
    const resposta = await fetch(
      "https://photon.komoot.io/api/?limit=10&lang=pt&q=" + encodeURIComponent(consulta),
      { headers: { Accept: "application/json", "Accept-Language": "pt-BR" } }
    );
    if (!resposta.ok) falhasMapa.push("Photon HTTP " + resposta.status);
    else {
      const dados = await resposta.json();
      features = Array.isArray(dados?.features) ? dados.features : [];
    }
  } catch (erro) {
    falhasMapa.push("Photon: " + (erro?.message || "falha de conexão"));
  }

  // Só considera o Photon suficiente quando ele já confirma todos os campos obrigatórios.
  // Se retornar POI, rua sem número ou endereço incompleto, tenta o segundo provedor.
  const photonTemEnderecoExato = features.some(feature => {
    const p = feature.properties || {};
    const ruaMapa = p.street || p.road || "";
    const bairroMapa = bairroResultadoMapa(p, rua, numero);
    const cidadeMapa = p.city || p.town || p.county || "";
    const estadoMapa = p.state || "";
    const coords = feature.geometry?.coordinates || [];
    const lat = Number(coords[1]), lon = Number(coords[0]);
    return limparRuaMapa(ruaMapa) === limparRuaMapa(rua) &&
      numeroMapa(p.housenumber) === numeroMapa(numero) &&
      (!bairroMapa || limparBairroMapa(bairroMapa) === limparBairroMapa(bairro)) &&
      normalizarMapa(cidadeMapa).includes("guarulhos") &&
      (!estadoMapa || normalizarMapa(estadoMapa).includes("sao paulo")) &&
      Number.isFinite(lat) && Number.isFinite(lon) &&
      lat >= -23.60 && lat <= -23.30 && lon >= -46.60 && lon <= -46.30;
  });

  if (!photonTemEnderecoExato) {
    try {
      const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&countrycodes=br&q=" + encodeURIComponent(consulta);
      const resposta = await fetch(url, {
        headers: { Accept: "application/json", "Accept-Language": "pt-BR" }
      });
      if (!resposta.ok) falhasMapa.push("Nominatim HTTP " + resposta.status);
      else {
        const itens = await resposta.json();
        const resultadosNominatim = (Array.isArray(itens) ? itens : []).map(item => {
          const a = item.address || {};
          return {
            geometry: { coordinates: [Number(item.lon), Number(item.lat)] },
            properties: {
              name: item.name || "",
              street: a.road || a.pedestrian || a.residential || "",
              housenumber: a.house_number || "",
              
              suburb: a.suburb || "",
              neighbourhood: a.neighbourhood || a.quarter || "",
              locality: a.hamlet || a.village || "",
              city: a.city || a.town || a.village || a.municipality || "",
              county: a.county || "",
              state: a.state || "",
              postcode: a.postcode || ""
            }
          };
        });
        // Mantém resultados dos dois provedores para a mesma validação rigorosa.
        features = features.concat(resultadosNominatim);
      }
    } catch (erro) {
      falhasMapa.push("Nominatim: " + (erro?.message || "falha de conexão"));
    }
  }

  // Segunda tentativa: buscas estruturadas, separando número, rua e bairro.
  // Isso evita depender de o geocodificador interpretar corretamente a frase completa.
  const existeEnderecoExato = () => features.some(feature => {
    const p = feature.properties || {};
    const ruaMapa = p.street || p.road || "";
    const bairroMapa = bairroResultadoMapa(p, rua, numero);
    const cidadeMapa = p.city || p.town || p.county || "";
    const estadoMapa = p.state || "";
    const coords = feature.geometry?.coordinates || [];
    const lat = Number(coords[1]), lon = Number(coords[0]);
    return limparRuaMapa(ruaMapa) === limparRuaMapa(rua) &&
      numeroMapa(p.housenumber) === numeroMapa(numero) &&
      (!bairroMapa || limparBairroMapa(bairroMapa) === limparBairroMapa(bairro)) &&
      normalizarMapa(cidadeMapa).includes("guarulhos") &&
      (!estadoMapa || normalizarMapa(estadoMapa).includes("sao paulo")) &&
      Number.isFinite(lat) && Number.isFinite(lon) &&
      lat >= -23.60 && lat <= -23.30 && lon >= -46.60 && lon <= -46.30;
  });

  if (!existeEnderecoExato()) {
    const parametrosPhoton = new URLSearchParams({
      street: rua,
      housenumber: numero,
      district: bairro,
      city: "Guarulhos",
      state: "São Paulo",
      countrycode: "br",
      limit: "10",
      lang: "pt"
    });
    try {
      const resposta = await fetch(
        "https://photon.komoot.io/structured?" + parametrosPhoton.toString(),
        { headers: { Accept: "application/json", "Accept-Language": "pt-BR" } }
      );
      if (!resposta.ok) falhasMapa.push("Photon estruturado HTTP " + resposta.status);
      else {
        const dados = await resposta.json();
        features = features.concat(Array.isArray(dados?.features) ? dados.features : []);
      }
    } catch (erro) {
      falhasMapa.push("Photon estruturado: " + (erro?.message || "falha de conexão"));
    }
  }

  if (!existeEnderecoExato()) {
    const parametrosNominatim = new URLSearchParams({
      street: numero + " " + rua,
      city: "Guarulhos",
      state: "São Paulo",
      country: "Brazil",
      format: "jsonv2",
      addressdetails: "1",
      limit: "10",
      countrycodes: "br"
    });
    try {
      const resposta = await fetch(
        "https://nominatim.openstreetmap.org/search?" + parametrosNominatim.toString(),
        { headers: { Accept: "application/json", "Accept-Language": "pt-BR" } }
      );
      if (!resposta.ok) falhasMapa.push("Nominatim estruturado HTTP " + resposta.status);
      else {
        const itens = await resposta.json();
        const estruturados = (Array.isArray(itens) ? itens : []).map(item => {
          const a = item.address || {};
          return {
            geometry: { coordinates: [Number(item.lon), Number(item.lat)] },
            properties: {
              name: item.name || "",
              street: a.road || a.pedestrian || a.residential || "",
              housenumber: a.house_number || "",
              district: a.suburb || a.city_district || a.district || "",
              suburb: a.suburb || "",
              neighbourhood: a.neighbourhood || a.quarter || "",
              locality: a.hamlet || a.village || "",
              city: a.city || a.town || a.village || a.municipality || "",
              county: a.county || "",
              state: a.state || "",
              postcode: a.postcode || ""
            }
          };
        });
        features = features.concat(estruturados);
      }
    } catch (erro) {
      falhasMapa.push("Nominatim estruturado: " + (erro?.message || "falha de conexão"));
    }
  }

  if (!features.length && falhasMapa.length) {
    console.error("LIGFOOD: provedores de mapas indisponíveis:", falhasMapa);
    throw new Error("Os serviços de mapas não responderam. Tente novamente em alguns minutos.");
  }

  const avaliados = features.map(feature => {
    const p = feature.properties || {};
    const ruaMapa = p.street || p.road || "";
    const bairroMapa = bairroResultadoMapa(p, rua, numero);
    const cidadeMapa = p.city || p.town || p.county || "";
    const estadoMapa = p.state || "";
    const coords = feature.geometry?.coordinates || [];
    const lat = Number(coords[1]), lon = Number(coords[0]);
    const ruaOk = limparRuaMapa(ruaMapa) === limparRuaMapa(rua);
    const numeroOk = numeroMapa(p.housenumber) === numeroMapa(numero);
    const bairroOk = (!bairroMapa || limparBairroMapa(bairroMapa) === limparBairroMapa(bairro));
    const cidadeOk = normalizarMapa(cidadeMapa).includes("guarulhos");
    const estadoOk = !estadoMapa || normalizarMapa(estadoMapa).includes("sao paulo");
    const coordenadasOk = Number.isFinite(lat) && Number.isFinite(lon) &&
      lat >= -23.60 && lat <= -23.30 && lon >= -46.60 && lon <= -46.30;
    return {
      completo: ruaOk && numeroOk && bairroOk && cidadeOk && estadoOk && coordenadasOk,
      localizacaoConfiavel: ruaOk && bairroOk && cidadeOk && estadoOk && coordenadasOk,
      pontos: [ruaOk, numeroOk, bairroOk, cidadeOk, estadoOk, coordenadasOk].filter(Boolean).length,
      pendencias: [
        !ruaOk ? "rua" : "",
        !numeroOk ? "número" : "",
        !bairroOk ? "bairro" : "",
        !cidadeOk ? "município" : "",
        !estadoOk ? "estado" : "",
        !coordenadasOk ? "localização" : ""
      ].filter(Boolean),
      dados: {
        latitude: lat, longitude: lon,
        rua: ruaMapa, numero: String(p.housenumber || ""),
        bairro: String(bairroMapa), cidade: String(cidadeMapa),
        estado: String(estadoMapa), cep: String(p.postcode || ""),
        endereco_mapa: [p.name, ruaMapa, p.housenumber, bairroMapa, cidadeMapa, estadoMapa].filter(Boolean).join(", ")
      }
    };
  });

  const escolhidoExato = avaliados.find(item => item.completo);
  // Sem número cadastrado, aceita apenas rua/bairro/município/UF e coordenadas compatíveis.
  // Se o mapa trouxer outro número, esse candidato não será usado.
  const escolhidoAproximado = avaliados
    .filter(item => item.localizacaoConfiavel &&
      (!item.dados.numero || numeroMapa(item.dados.numero) === numeroMapa(numero)))
    .sort((a, b) => b.pontos - a.pontos)[0];
  const escolhido = escolhidoExato || escolhidoAproximado;

  if (!escolhido) {
    const melhor = [...avaliados].sort((a, b) => b.pontos - a.pontos)[0];
    if (!melhor) {
      console.error("LIGFOOD: nenhum resultado de endereço retornado pelos mapas.", falhasMapa);
      throw new Error("Os mapas não retornaram nenhum resultado para esse endereço. A busca precisa ser ajustada.");
    }
    console.error("LIGFOOD: endereço não confirmado; melhor candidato:", melhor.dados, "Pendências:", melhor.pendencias);
    throw new Error(
      "O mapa encontrou " + (melhor.dados.endereco_mapa || "um local próximo") +
      ", mas não confirmou: " + melhor.pendencias.join(", ") +
      ". Não salvamos o endereço. Confira os dados."
    );
  }

  const { data, error } = await banco.functions.invoke("ligfood-validar-endereco", {
    body: {
      rua, numero, bairro, complemento: complemento || "",
      cidade: "Guarulhos", estado: "SP",
      resultado_mapa: escolhido.dados
    }
  });
  if (error) {
    let mensagem = error.message || "Não foi possível salvar o endereço confirmado.";
    try {
      const detalhe = await error.context?.json?.();
      if (detalhe?.error) mensagem = detalhe.error;
    } catch (_) {}
    throw new Error(mensagem);
  }
  if (!data?.success || !data?.endereco?.id ||
      !["exata", "aproximada"].includes(data.endereco.precisao)) {
    throw new Error(data?.error || "Não foi possível salvar o endereço localizado.");
  }
  return data.endereco;
}

function escaparHTMLLigfood(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, caractere => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[caractere]);
}

function informarMasterLigfood(mensagem, erro = false) {
  const area = document.getElementById("master-mensagem");
  if (!area) return;

  area.textContent = mensagem;
  area.style.color = erro ? "#b42318" : "#168a45";
}

function categoriaCorrespondeLigfood(categoriaProduto, categoriaSelecionada) {
  const produto = normalizarCategoriaLigfood(categoriaProduto);
  const selecionada = normalizarCategoriaLigfood(categoriaSelecionada);

  if (!selecionada || selecionada === "todos") return true;
  if (!produto) return false;

  const equivalencias = {
    hamburguer: ["hamburguer", "hamburgueres", "lanche", "lanches"],
    pizza: ["pizza", "pizzas"],
    frango: ["frango", "frangos", "aves"],
    marmitex: ["marmitex", "marmita", "marmitas"],
    saladas: ["salada", "saladas"],
    sobremesas: ["sobremesa", "sobremesas", "doce", "doces"]
  };

  const grupo = equivalencias[selecionada] || [selecionada];

  return grupo.some(item =>
    produto === item || produto.includes(item)
  );
}

function obterBancoLigfood() {
  if (!window.bancoLigfood) {
    console.error("LIGFOOD: conexão Supabase não encontrada.");
    return null;
  }

  return window.bancoLigfood;
}


/* =========================================================
   BLOCO 2 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 3 — CRIAÇÃO DE IMAGENS
   INÍCIO
   ========================================================= */

function criarImagemLigfood(url, textoAlternativo, tipo) {
  const imagem = document.createElement("img");

  imagem.alt = textoAlternativo || "Imagem do LIGFOOD";
  imagem.loading = "lazy";
  imagem.decoding = "async";

  if (tipo === "logo") {
    imagem.className = "logo-restaurante";
  } else if (tipo === "capa") {
    imagem.className = "capa-restaurante";
  } else if (tipo === "produto") {
    imagem.className = "imagem-produto";
  }

  if (url) {
    imagem.src = url;

    imagem.onerror = function() {
      imagem.removeAttribute("src");
      imagem.alt = "Imagem indisponível";
    };
  } else {
    imagem.alt = "Imagem não cadastrada";
  }

  return imagem;
}


/* =========================================================
   BLOCO 3 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 4 — PREPARAR CARRINHO
   INÍCIO
   ========================================================= */

function prepararCarrinhoLigfood() {
  // RECUPERAR O CARRINHO SE O CLIENTE VOLTAR DE UMA CONFIRMAÇÃO DE E-MAIL.
  if (!window.carrinhoLigfood.length) {
    try {
      const salvo = JSON.parse(localStorage.getItem("ligfood-carrinho-v1") || "[]");
      if (Array.isArray(salvo)) window.carrinhoLigfood = salvo;
    } catch (erro) {
      console.warn("LIGFOOD: não foi possível recuperar o carrinho salvo.", erro);
    }
  }

  let barra = document.getElementById("barraCarrinhoLigfood");

  if (!barra) {
    barra = document.createElement("div");
    barra.id = "barraCarrinhoLigfood";
    barra.className = "barra-carrinho-ligfood";
    document.body.appendChild(barra);
  }

  let painel = document.getElementById("carrinhoLigfood");

  if (!painel) {
    painel = document.createElement("section");
    painel.id = "carrinhoLigfood";
    painel.className = "painel-carrinho-ligfood";
    painel.hidden = true;
    document.body.appendChild(painel);
  }

  atualizarBarraCarrinhoLigfood();

  // RESTAURAR A TELA DO CARRINHO SE O CLIENTE ATUALIZAR A PÁGINA.
  try {
    if (
      localStorage.getItem("ligfood-carrinho-aberto-v1") === "1" &&
      window.carrinhoLigfood.length
    ) {
      abrirCarrinhoLigfood();
    }
  } catch (erro) {
    console.warn("LIGFOOD: não foi possível restaurar a tela do carrinho.", erro);
  }
}

function salvarCarrinhoLigfood() {
  try {
    localStorage.setItem("ligfood-carrinho-v1", JSON.stringify(window.carrinhoLigfood || []));
  } catch (erro) {
    console.warn("LIGFOOD: não foi possível salvar o carrinho neste aparelho.", erro);
  }
}

function atualizarPosicaoBotaoVoltarLigfood() {
  const botaoVoltar = document.querySelector(".botao-voltar-restaurante-flutuante");
  const barra = document.getElementById("barraCarrinhoLigfood");
  if (!botaoVoltar) return;

  const carrinhoVisivel = Boolean(barra && !barra.hidden);
  botaoVoltar.classList.toggle("sem-carrinho", !carrinhoVisivel);

  if (carrinhoVisivel) {
    botaoVoltar.style.setProperty("--ligfood-barra-carrinho-altura", barra.offsetHeight + "px");
  } else {
    botaoVoltar.style.removeProperty("--ligfood-barra-carrinho-altura");
  }
}

function atualizarBarraCarrinhoLigfood() {
  salvarCarrinhoLigfood();
  const barra = document.getElementById("barraCarrinhoLigfood");
  if (!barra) return;

  const quantidade = window.carrinhoLigfood.reduce(
    (soma, produto) => soma + Number(produto.quantidade || 0),
    0
  );

  const subtotal = window.carrinhoLigfood.reduce(
    (soma, produto) =>
      soma + Number(produto.preco || 0) * Number(produto.quantidade || 0),
    0
  );

  barra.innerHTML = "";

  if (quantidade === 0) {
    barra.hidden = true;
    atualizarPosicaoBotaoVoltarLigfood();
    return;
  }

  barra.hidden = false;

  const informacoes = criarElementoLigfood(
    "div",
    "barra-carrinho-informacoes"
  );

  informacoes.appendChild(criarElementoLigfood(
    "span",
    "barra-carrinho-quantidade",
    quantidade + (quantidade === 1 ? " produto" : " produtos")
  ));

  informacoes.appendChild(criarElementoLigfood(
    "strong",
    "barra-carrinho-valor",
    dinheiroLigfood(subtotal)
  ));

  const botao = criarElementoLigfood(
    "button",
    "botao-abrir-carrinho",
    "Ver meu carrinho"
  );

  botao.type = "button";
  botao.addEventListener("click", abrirCarrinhoLigfood);

  barra.append(informacoes, botao);
  atualizarPosicaoBotaoVoltarLigfood();
}

function abrirCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = true;
  try {
    localStorage.setItem("ligfood-carrinho-aberto-v1", "1");
  } catch (erro) {
    console.warn("LIGFOOD: não foi possível salvar o estado do carrinho.", erro);
  }
  mostrarCarrinhoLigfood();
}

function fecharCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = false;
  try {
    localStorage.removeItem("ligfood-carrinho-aberto-v1");
  } catch (erro) {
    console.warn("LIGFOOD: não foi possível limpar o estado do carrinho.", erro);
  }

  const painel = document.getElementById("carrinhoLigfood");

  if (painel) painel.hidden = true;

  // Reexibir o botão ao sair do Painel do Carrinho.
  document.querySelector(".botao-voltar-restaurante-flutuante")?.style.removeProperty("display");

  atualizarBarraCarrinhoLigfood();
}

function contarUnidadesPromocionaisCarrinhoLigfood(restauranteId) {
  return (window.carrinhoLigfood || []).reduce((total, item) => {
    const mesmoRestaurante = restauranteId == null ||
      String(item.restaurante_id) === String(restauranteId);
    return total + (mesmoRestaurante && item.promocao_cliente_limitada
      ? Math.max(0, Number(item.quantidade || 0))
      : 0);
  }, 0);
}

function alterarQuantidadeLigfood(indice, alteracao) {
  const produto = window.carrinhoLigfood[indice];
  if (!produto) return;

  if (
    alteracao > 0 &&
    produto.promocao_cliente_limitada &&
    contarUnidadesPromocionaisCarrinhoLigfood(produto.restaurante_id) >= 1
  ) {
    alert(
      "Limite da promoção: é permitida somente 1 unidade promocional por cliente neste restaurante. " +
      "Você pode continuar adicionando produtos sem promoção normalmente."
    );
    return;
  }

  produto.quantidade = Number(produto.quantidade || 1) + alteracao;

  if (produto.quantidade <= 0) {
    window.carrinhoLigfood.splice(indice, 1);
  }

  mostrarCarrinhoLigfood();
}

function removerProdutoLigfood(indice) {
  if (!window.carrinhoLigfood[indice]) return;

  window.carrinhoLigfood.splice(indice, 1);
  mostrarCarrinhoLigfood();
}


/* =========================================================
   BLOCO 4 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 5 — MOSTRAR CARRINHO
   INÍCIO
   ========================================================= */


/* =========================================================
   LIGFOOD — CARRINHO PROFISSIONAL
   INÍCIO
   ========================================================= */

function mostrarCarrinhoLigfood() {
  const painel = document.getElementById("carrinhoLigfood");
  if (!painel) return;

  // Ocultar o botão flutuante somente enquanto o Painel do Carrinho estiver aberto.
  document.querySelector(".botao-voltar-restaurante-flutuante")?.style.setProperty("display", "none", "important");

  // QUALQUER CAMINHO QUE EXIBA O CARRINHO DEVE PRESERVAR ESSA TELA
  // CASO O CLIENTE ATUALIZE A PÁGINA.
  window.carrinhoAbertoLigfood = true;
  try {
    localStorage.setItem("ligfood-carrinho-aberto-v1", "1");
  } catch (erro) {
    console.warn("LIGFOOD: não foi possível salvar a tela atual do carrinho.", erro);
  }

  // PRESERVAR DADOS DIGITADOS PELO CLIENTE
  const idsCampos = [
    "clienteNome",
    "clienteTelefone",
    "clienteEnderecoId",
    "clienteRua",
    "clienteNumero",
    "clienteBairro",
    "clienteComplemento",
    "clientePagamento",
    "clientePrecisaTroco",
    "clienteValorRecebido",
    "clienteObservacoes"
  ];

  const valores = {};

  idsCampos.forEach(id => {
    const campo = painel.querySelector("#" + id);
    if (campo) valores[id] = campo.value;
  });

  // PRESERVAR POSIÇÃO DA ROLAGEM
  const posicaoRolagem = painel.scrollTop;

  painel.innerHTML = "";
  painel.hidden = false;

  // CABEÇALHO
  const cabecalho = criarElementoLigfood(
    "div",
    "cabecalho-carrinho"
  );

  const titulo = criarElementoLigfood(
    "div",
    "titulo-carrinho"
  );

  titulo.appendChild(criarElementoLigfood(
    "h2",
    "",
    "Meu carrinho"
  ));

  titulo.appendChild(criarElementoLigfood(
    "p",
    "",
    "Confira seus produtos antes de finalizar"
  ));

  const fechar = criarElementoLigfood(
    "button",
    "botao-fechar-carrinho",
    "✕"
  );

  fechar.type = "button";
  fechar.setAttribute("aria-label", "Fechar carrinho");
  fechar.addEventListener("click", fecharCarrinhoLigfood);

  cabecalho.append(titulo, fechar);
  painel.appendChild(cabecalho);

  // CARRINHO VAZIO
  if (!window.carrinhoLigfood.length) {
    painel.appendChild(criarElementoLigfood(
      "p",
      "carrinho-vazio",
      "Seu carrinho está vazio."
    ));

    atualizarBarraCarrinhoLigfood();
    return;
  }

  // IDENTIFICAÇÃO DO RESTAURANTE
  const restaurante = criarElementoLigfood(
    "div",
    "restaurante-carrinho"
  );

  restaurante.appendChild(criarElementoLigfood(
    "span",
    "",
    "PEDIDO DE"
  ));

  restaurante.appendChild(criarElementoLigfood(
    "strong",
    "",
    window.carrinhoLigfood[0].restaurante_nome || "Restaurante"
  ));

  painel.appendChild(restaurante);

  // LISTA DE PRODUTOS
  const lista = criarElementoLigfood(
    "div",
    "lista-itens-carrinho"
  );

  let subtotal = 0;

  window.carrinhoLigfood.forEach((produto, indice) => {
    const quantidade = Math.max(
      1,
      Number(produto.quantidade || 1)
    );

    const preco = Math.max(
      0,
      Number(produto.preco || 0)
    );

    const totalProduto = preco * quantidade;
    subtotal += totalProduto;

    const item = criarElementoLigfood(
      "div",
      "item-carrinho"
    );

    // FOTO DO PRODUTO
    if (produto.imagem_url) {
      const imagem = document.createElement("img");
      imagem.className = "imagem-item-carrinho";
      imagem.src = produto.imagem_url;
      imagem.alt = produto.nome || "Produto";
      imagem.loading = "lazy";
      item.appendChild(imagem);
    }

    const conteudo = criarElementoLigfood(
      "div",
      "conteudo-item-carrinho"
    );

    conteudo.appendChild(criarElementoLigfood(
      "h3",
      "nome-item-carrinho",
      produto.nome
    ));

    // RESUMO ENXUTO: evitar repetir a descrição do produto no carrinho.
    conteudo.appendChild(criarElementoLigfood(
      "p",
      "preco-unitario-carrinho",
      dinheiroLigfood(Number(produto.preco_base ?? preco)) + " cada"
    ));

    // AGRUPAR AS ESCOLHAS: cada grupo aparece uma única vez,
    // com o preço correspondente a cada complemento selecionado.
    if (Array.isArray(produto.opcoes) && produto.opcoes.length) {
      const resumoOpcoes = criarElementoLigfood("div", "opcoes-item-carrinho");
      resumoOpcoes.style.cssText = "font-size:13px;color:#475467;margin:6px 0;";
      const gruposResumo = new Map();

      produto.opcoes.forEach(opcao => {
        const nomeGrupo = String(opcao.grupo || "Complementos");
        if (!gruposResumo.has(nomeGrupo)) gruposResumo.set(nomeGrupo, []);
        gruposResumo.get(nomeGrupo).push(opcao);
      });

      gruposResumo.forEach((opcoesGrupo, nomeGrupo) => {
        const blocoGrupo = criarElementoLigfood("div", "grupo-opcoes-carrinho");
        blocoGrupo.style.cssText = "margin:7px 0;";
        const tituloGrupo = criarElementoLigfood("strong", "", nomeGrupo);
        tituloGrupo.style.cssText = "display:block;color:#344054;margin-bottom:3px;";
        blocoGrupo.appendChild(tituloGrupo);

        opcoesGrupo.forEach(opcao => {
          const quantidadeOpcao = Math.max(1, Number(opcao.quantidade || 1));
          const precoOpcao = Math.max(0, Number(opcao.preco || 0));
          const subtotalOpcao = precoOpcao * quantidadeOpcao;
          const linha = criarElementoLigfood("div", "linha-opcao-carrinho");
          linha.style.cssText = "display:flex;justify-content:space-between;gap:10px;padding:2px 0;";
          const nomeOpcao = criarElementoLigfood(
            "span",
            "",
            String(opcao.nome || "Opção") + (quantidadeOpcao > 1 ? " × " + quantidadeOpcao : "")
          );
          const valorOpcao = criarElementoLigfood(
            "span",
            "",
            precoOpcao > 0 ? dinheiroLigfood(subtotalOpcao) : "Grátis"
          );
          valorOpcao.style.cssText = "white-space:nowrap;font-weight:600;";
          linha.append(nomeOpcao, valorOpcao);
          blocoGrupo.appendChild(linha);
        });

        resumoOpcoes.appendChild(blocoGrupo);
      });

      conteudo.appendChild(resumoOpcoes);
    }

    // CONTROLES DE QUANTIDADE
    const controles = criarElementoLigfood(
      "div",
      "controles-quantidade-carrinho"
    );

    const diminuir = criarElementoLigfood(
      "button",
      "botao-quantidade",
      "−"
    );

    diminuir.type = "button";
    diminuir.setAttribute("aria-label", "Diminuir quantidade");

    diminuir.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, -1);
    });

    const numero = criarElementoLigfood(
      "span",
      "numero-quantidade-carrinho",
      String(quantidade)
    );

    const aumentar = criarElementoLigfood(
      "button",
      "botao-quantidade",
      "+"
    );

    aumentar.type = "button";
    aumentar.setAttribute("aria-label", "Aumentar quantidade");

    aumentar.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, 1);
    });

    controles.append(diminuir, numero, aumentar);

    conteudo.appendChild(controles);

    const remover = criarElementoLigfood(
      "button",
      "botao-remover-item",
      "Remover produto"
    );

    remover.type = "button";

    remover.addEventListener("click", () => {
      removerProdutoLigfood(indice);
    });

    conteudo.appendChild(remover);
    item.appendChild(conteudo);

    // TOTAL DO PRODUTO
    item.appendChild(criarElementoLigfood(
      "strong",
      "total-item-carrinho",
      dinheiroLigfood(totalProduto)
    ));

    lista.appendChild(item);
  });

  const unidadesPromocionaisNoCarrinho = contarUnidadesPromocionaisCarrinhoLigfood(
    window.carrinhoLigfood[0]?.restaurante_id
  );
  if (unidadesPromocionaisNoCarrinho > 0) {
    const avisoPromocao = criarElementoLigfood(
      "div",
      "aviso-limite-promocao-carrinho",
      "🎁 Limite da oferta: 1 unidade promocional por cliente neste restaurante. Produtos sem promoção continuam sem limite."
    );
    avisoPromocao.setAttribute("role", "status");
    avisoPromocao.style.cssText = "margin:0 0 14px;padding:12px 14px;border:1px solid #f2c078;border-radius:12px;background:#fff8eb;color:#75420a;font-size:13px;line-height:1.45;font-weight:700;";
    painel.appendChild(avisoPromocao);
  }

  painel.appendChild(lista);

  // Qualquer alteração/reabertura do carrinho exige nova conferência do cupom.
  window.ligfoodCupomCheckoutValidado = null;

  // FORMULÁRIO DE ENTREGA
  const formulario = criarElementoLigfood(
    "div",
    "formulario-finalizacao"
  );

  formulario.appendChild(criarElementoLigfood(
    "h3",
    "",
    "Dados para entrega"
  ));

  formulario.appendChild(criarElementoLigfood(
    "p",
    "subtitulo-formulario-carrinho",
    "Informe onde deseja receber este pedido. Pode ser sua casa, trabalho ou casa de outra pessoa."
  ));

  function criarCampo(
    id,
    placeholder,
    tipo = "text",
    obrigatorio = true
  ) {
    const campo = document.createElement("input");

    campo.id = id;
    campo.type = tipo;
    campo.placeholder = placeholder;
    campo.required = obrigatorio;
    campo.value = valores[id] ?? "";

    return campo;
  }

  formulario.append(
    criarCampo("clienteNome", "Seu nome completo"),
    criarCampo("clienteTelefone", "Seu telefone", "tel")
  );

  const seletorEnderecoSalvo = document.createElement("select");
  seletorEnderecoSalvo.id = "clienteEnderecoSalvo";
  seletorEnderecoSalvo.style.cssText = "width:100%;padding:13px;margin:8px 0;border:1px solid #cbd5ce;border-radius:10px;background:#fff;";
  const opcaoEndereco = document.createElement("option");
  opcaoEndereco.value = "";
  opcaoEndereco.textContent = "Carregando endereços salvos...";
  seletorEnderecoSalvo.appendChild(opcaoEndereco);
  formulario.appendChild(seletorEnderecoSalvo);

  const campoEnderecoId = document.createElement("input");
  campoEnderecoId.type = "hidden";
  campoEnderecoId.id = "clienteEnderecoId";
  formulario.appendChild(campoEnderecoId);

  const rotuloCep = criarElementoLigfood("label", "", "CEP");
  rotuloCep.htmlFor = "clienteCep";
  rotuloCep.style.cssText = "display:block;margin:8px 0 4px;font-size:13px;font-weight:700;color:#31533d;";
  const campoCep = criarCampo("clienteCep", "CEP (preenchido automaticamente)", "text", false);
  campoCep.inputMode = "numeric";
  campoCep.autocomplete = "postal-code";
  campoCep.maxLength = 9;
  campoCep.setAttribute("aria-label", "CEP do endereço de entrega");
  campoCep.style.cssText = "width:100%;box-sizing:border-box;padding:13px;margin:0 0 8px;border:1px solid #cbd5ce;border-radius:10px;background:#fff;";
  campoCep.addEventListener("input", () => {
    const numeros = campoCep.value.replace(/\\D/g, "").slice(0, 8);
    campoCep.value = numeros.length > 5 ? numeros.slice(0, 5) + "-" + numeros.slice(5) : numeros;
    window.ligfoodCepEnderecoCheckoutAtual = campoCep.value;
  });
  formulario.append(rotuloCep, campoCep);

  formulario.appendChild(criarCampo("clienteRua", "Rua ou avenida"));
  formulario.appendChild(criarCampo("clienteNumero", "Número do imóvel"));
  const ajudaNumeroMapa = criarElementoLigfood("p", "ajuda-numero-mapa-ligfood", "Informe o número do imóvel. O mapa pode confirmar esse número quando ele estiver cadastrado; se não estiver, o número informado por você será mantido.");
  ajudaNumeroMapa.style.cssText = "margin:-4px 0 10px;font-size:12px;line-height:1.4;color:#52665a;";
  formulario.appendChild(ajudaNumeroMapa);
  formulario.appendChild(criarCampo("clienteBairro", "Bairro"));
  formulario.appendChild(criarCampo("clienteComplemento", "Complemento (opcional)", "text", false));

  const botaoValidarEndereco = criarElementoLigfood("button", "botao-validar-endereco-ligfood", "VALIDAR E SALVAR ENDEREÇO");
  botaoValidarEndereco.type = "button";
  botaoValidarEndereco.style.cssText = "width:100%;min-height:48px;margin:8px 0;padding:12px;border:0;border-radius:10px;background:#168a45;color:#fff;font-weight:800;";
  botaoValidarEndereco.style.display = "none";
  const estadoValidacaoEndereco = criarElementoLigfood("p", "estado-validacao-endereco-ligfood", "Informe rua e número. O bairro é opcional: o mapa do Master identificará a área correta.");
  estadoValidacaoEndereco.setAttribute("role", "status");
  estadoValidacaoEndereco.style.cssText = "margin:8px 0;padding:10px 12px;border:1px solid #dce8df;border-left:4px solid #168a45;border-radius:9px;background:#fff;color:#31533d;font-size:13px;line-height:1.45;";
  formulario.appendChild(estadoValidacaoEndereco);

  // NOVO FLUXO GPS: o cliente autoriza a localização, confere o marcador
  // e confirma o ponto. A área/taxa é decidida no banco pelos polígonos do Master.
  const botaoGps = criarElementoLigfood("button","botao-gps-entrega-ligfood","📍 CORRIGIR LOCALIZAÇÃO NO MAPA");
  botaoGps.type="button";
  botaoGps.style.cssText="display:block;width:100%;min-height:48px;margin:4px 0 8px;padding:12px;border:1px solid #168a45;border-radius:10px;background:#eef8f0;color:#096b35;font-weight:800;";
  formulario.appendChild(botaoGps);
  const areaGps = criarElementoLigfood("div","area-mapa-gps-ligfood");
  areaGps.style.cssText="display:none;margin:8px 0 14px;padding:10px;border:1px solid #dce8df;border-radius:12px;background:#f7fbf8;";
  const mapaGps = criarElementoLigfood("div","mapa-gps-cliente-ligfood");
  mapaGps.style.cssText="height:320px;border-radius:10px;overflow:hidden;background:#e9f0eb;display:flex;align-items:center;justify-content:center;color:#52665a;text-align:center;padding:12px;box-sizing:border-box;";
  mapaGps.textContent="O mapa é opcional. Use-o somente se precisar corrigir o ponto de entrega.";
  const ajudaGps = criarElementoLigfood("p","","Confira se o marcador está no endereço de quem vai receber. Você pode arrastá-lo ou tocar no mapa para ajustar o ponto exato da entrega. O GPS do comprador não define o destino.");
  ajudaGps.style.cssText="font-size:13px;color:#52665a;line-height:1.4;";
  const botaoConfirmarGps = criarElementoLigfood("button","","CONFIRMAR ESTE PONTO");
  botaoConfirmarGps.type="button";
  botaoConfirmarGps.disabled=true;
  botaoConfirmarGps.style.cssText="width:100%;min-height:46px;margin-top:8px;padding:12px;border:0;border-radius:9px;background:#168a45;color:#fff;font-weight:800;";
  areaGps.append(mapaGps,ajudaGps,botaoConfirmarGps);
  formulario.appendChild(areaGps);
  let mapaGpsLigfood=null, marcadorGpsLigfood=null, precisaoGpsLigfood=null, posicaoGpsLigfood=null;
  let enderecoGpsConfirmadoLigfood=null;
  let enderecoGpsEnderecoOriginalId=null;
  let enderecoPontoIdentificadoGps=null;
  let numeroIdentificadoMapaPontoGps=false;
  let sequenciaBuscaEnderecoPontoGps=0;
  let ultimaConsultaEnderecoPontoGps=0;
  let preparandoMapaGpsLigfood=false;
  function solicitarRevisaoNumeroRuaMudouLigfood(ruaAnterior,ruaNova,ruaAlternativa=""){
    return new Promise(resolve=>{
      const normalizarRua=valor=>String(valor||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/^(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\\s+/,"").replace(/\\s+/g," ");
      const camada=document.createElement("div");
      camada.style.cssText="position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(0,0,0,.58);";
      const caixa=document.createElement("section");
      caixa.setAttribute("role","dialog");
      caixa.setAttribute("aria-modal","true");
      caixa.setAttribute("aria-labelledby","titulo-revisao-numero-ligfood");
      caixa.style.cssText="box-sizing:border-box;width:100%;max-width:420px;padding:20px;border-radius:16px;background:#fff;box-shadow:0 12px 40px rgba(0,0,0,.25);";
      const titulo=document.createElement("h3");
      titulo.id="titulo-revisao-numero-ligfood";
      titulo.textContent="Confira a rua do marcador";
      titulo.style.cssText="margin:0 0 10px;color:#9a5700;font-size:19px;";
      const explicacao=document.createElement("p");
      explicacao.textContent=ruaAlternativa
        ?"As duas consultas do mapa podem identificar ruas diferentes, especialmente quando existem vias próximas. Confira visualmente onde o marcador está antes de continuar."
        :"O mapa identificou outra via. Como existem ruas muito próximas, ele pode ter reconhecido uma rua vizinha. Confira visualmente onde o marcador está antes de continuar.";
      explicacao.style.cssText="margin:0 0 12px;color:#34443a;line-height:1.45;";
      const ruas=document.createElement("p");
      ruas.textContent="Rua informada: "+ruaAnterior+"\\nPrimeira consulta do mapa: "+ruaNova+(ruaAlternativa?"\\nSegunda consulta do mapa: "+ruaAlternativa:"");
      ruas.style.cssText="margin:0 0 14px;padding:10px;border-radius:9px;background:#f2f7f3;color:#102b19;font-size:14px;font-weight:800;white-space:pre-line;";
      const pergunta=document.createElement("p");
      pergunta.textContent="Em qual rua o marcador está localizado?";
      pergunta.style.cssText="margin:0 0 10px;color:#263b2d;font-weight:700;";
      const acoes=document.createElement("div");
      acoes.style.cssText="display:flex;flex-direction:column;gap:9px;";
      const voltar=document.createElement("button");
      voltar.type="button";
      voltar.textContent="Voltar ao mapa";
      voltar.style.cssText="width:100%;min-height:42px;padding:9px;border:1px solid #cbd5ce;border-radius:9px;background:#fff;color:#34443a;font-weight:700;";
      const campoArea=document.createElement("div");
      campoArea.style.cssText="display:none;margin-top:8px;";
      const rotulo=document.createElement("label");
      rotulo.textContent="Digite novamente o número do imóvel na rua escolhida:";
      rotulo.style.cssText="display:block;margin-bottom:6px;color:#263b2d;font-weight:700;";
      const campo=document.createElement("input");
      campo.type="text";
      campo.inputMode="text";
      campo.autocomplete="off";
      campo.placeholder="Número do imóvel";
      campo.setAttribute("aria-label","Digite novamente o número do imóvel na rua escolhida");
      campo.style.cssText="box-sizing:border-box;width:100%;min-height:46px;padding:11px;border:1px solid #aebdb2;border-radius:9px;font-size:16px;";
      const erro=document.createElement("p");
      erro.setAttribute("role","alert");
      erro.style.cssText="min-height:18px;margin:5px 0 10px;color:#b42318;font-size:12px;";
      const confirmar=document.createElement("button");
      confirmar.type="button";
      confirmar.textContent="Confirmar novo número";
      confirmar.style.cssText="width:100%;min-height:44px;padding:9px;border:0;border-radius:9px;background:#168a45;color:#fff;font-weight:800;";
      campoArea.append(rotulo,campo,erro,confirmar);
      const opcoes=[{rua:ruaAnterior,anterior:true,texto:"Está na rua informada: "+ruaAnterior}];
      if(normalizarRua(ruaNova)!==normalizarRua(ruaAnterior))opcoes.push({rua:ruaNova,texto:"Está na primeira rua identificada: "+ruaNova});
      if(ruaAlternativa&&![ruaAnterior,ruaNova].some(nome=>normalizarRua(nome)===normalizarRua(ruaAlternativa)))opcoes.push({rua:ruaAlternativa,texto:"Está na segunda rua identificada: "+ruaAlternativa});
      let ruaEscolhida="";
      opcoes.forEach((opcao,i)=>{
        const botao=document.createElement("button");
        botao.type="button";
        botao.textContent=opcao.texto;
        botao.style.cssText="width:100%;min-height:46px;padding:10px;border:1px solid "+(i===0?"#168a45":"#cbd5ce")+";border-radius:9px;background:"+(i===0?"#f2f7f3":"#fff")+";color:"+(i===0?"#075329":"#263b2d")+";font-weight:800;";
        botao.dataset.opcao="1";
        botao.addEventListener("click",()=>{
          if(opcao.anterior){concluir({rua:"anterior"});return;}
          ruaEscolhida=opcao.rua;
          campoArea.style.display="block";
          acoes.querySelectorAll("button[data-opcao]").forEach(x=>x.disabled=true);
          campo.focus();
        });
        acoes.appendChild(botao);
      });
      acoes.append(campoArea,voltar);
      caixa.append(titulo,explicacao,ruas,pergunta,acoes);
      camada.appendChild(caixa);
      document.body.appendChild(camada);
      let finalizado=false;
      const concluir=valor=>{
        if(finalizado)return;
        finalizado=true;
        document.removeEventListener("keydown",teclaEsc);
        camada.remove();
        resolve(valor);
      };
      const teclaEsc=evento=>{if(evento.key==="Escape")concluir(null);};
      confirmar.addEventListener("click",()=>{
        const numero=campo.value.trim();
        if(!numero){erro.textContent="Digite novamente o número do imóvel para continuar.";campo.focus();return;}
        concluir({rua:ruaEscolhida,numero});
      });
      campo.addEventListener("keydown",evento=>{if(evento.key==="Enter"){evento.preventDefault();confirmar.click();}});
      voltar.addEventListener("click",()=>concluir(null));
      document.addEventListener("keydown",teclaEsc);
    });
  }

  async function identificarEnderecoPontoGps(lat,lon){
    const sequencia=++sequenciaBuscaEnderecoPontoGps;
    const ponto={lat:Number(lat),lon:Number(lon)};
    posicaoGpsLigfood=ponto;
    if(enderecoGpsConfirmadoLigfood?.id)enderecoGpsEnderecoOriginalId=String(enderecoGpsConfirmadoLigfood.id);
    enderecoGpsConfirmadoLigfood=null;
    enderecoPontoIdentificadoGps=null;
    numeroIdentificadoMapaPontoGps=false;
    campoEnderecoId.value="";
    const ruaInformadaAntesConsulta=String(document.getElementById("clienteRua").value||"").trim();
    let numeroInformadoPeloCliente=String(document.getElementById("clienteNumero").value||"").trim();
    // Preserva a rua exibida enquanto o novo ponto é consultado.
    // A confirmação permanece bloqueada até identificar as novas coordenadas.
    botaoConfirmarGps.disabled=true;
    botaoConfirmarGps.textContent="IDENTIFICANDO O ENDEREÇO...";
    estadoValidacaoEndereco.textContent="Ponto alterado. Conferindo rua, município e estado...";
    const normalizarLocalidade=(valor)=>String(valor||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const guarulhosValido=(valores)=>{
      const locais=valores.map(normalizarLocalidade).filter(Boolean);
      const estado=locais.some(v=>v==="sao paulo"||v==="sp"||v==="estado de sao paulo");
      const municipio=locais.some(v=>v==="guarulhos");
      return municipio&&estado;
    };
    const ruaValida=(endereco)=>String(endereco?.road||endereco?.pedestrian||endereco?.residential||endereco?.footway||endereco?.street||"").trim();
    const validarNumeroDoMapa=(numeroMapa)=>{
      const informado=String(numeroInformadoPeloCliente||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
      const encontrado=String(numeroMapa||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
      return !encontrado||!informado||encontrado===informado;
    };
    try{
      if(!numeroInformadoPeloCliente)throw new Error("Informe o número do imóvel para concluir o endereço.");
      const espera=Math.max(0,1100-(Date.now()-ultimaConsultaEnderecoPontoGps));
      if(espera)await new Promise(resolve=>setTimeout(resolve,espera));
      if(sequencia!==sequenciaBuscaEnderecoPontoGps)return;
      let ruaNova="",numeroMapa="",localidadeConfirmada=false,erroNominatim=null,fonteRuaNova="";
      const url="https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat="+encodeURIComponent(ponto.lat)+"&lon="+encodeURIComponent(ponto.lon);
      ultimaConsultaEnderecoPontoGps=Date.now();
      try{
        let resposta=await fetch(url,{headers:{"Accept":"application/json","Accept-Language":"pt-BR"}});
        if(resposta.status===429){
          await new Promise(resolve=>setTimeout(resolve,1600));
          if(sequencia!==sequenciaBuscaEnderecoPontoGps)return;
          ultimaConsultaEnderecoPontoGps=Date.now();
          resposta=await fetch(url,{headers:{"Accept":"application/json","Accept-Language":"pt-BR"}});
        }
        if(!resposta.ok)throw new Error("Nominatim: "+resposta.status);
        const resultado=await resposta.json();
        const a=resultado?.address||{};
        const localidades=[a.city,a.town,a.village,a.municipality,a.county,a.state];
        if(!guarulhosValido(localidades))throw new Error("O ponto não foi identificado em Guarulhos-SP.");
        ruaNova=ruaValida(a);
        if(ruaNova)fonteRuaNova="nominatim";
        numeroMapa=String(a.house_number||"").trim();
        localidadeConfirmada=true;
      }catch(e){erroNominatim=e;}
      // Alternativa: Photon reverse. Só aceita o resultado se município e estado forem Guarulhos-SP.
      if(!ruaNova||!localidadeConfirmada){
        const photonUrl="https://photon.komoot.io/reverse?lon="+encodeURIComponent(ponto.lon)+"&lat="+encodeURIComponent(ponto.lat)+"&lang=pt";
        const resposta=await fetch(photonUrl,{headers:{"Accept":"application/json","Accept-Language":"pt-BR"}});
        if(!resposta.ok)throw new Error("A consulta alternativa de endereço respondeu com erro (HTTP "+resposta.status+"). Tente novamente.");
        const dados=await resposta.json();
        const p=dados?.features?.[0]?.properties||{};
        const localidades=[p.city,p.municipality,p.county,p.state];
        if(!guarulhosValido(localidades))throw new Error("O ponto precisa estar identificado em Guarulhos-SP. Ajuste o marcador para o endereço correto.");
        ruaNova=String(p.street||p.name||"").trim();
        if(ruaNova)fonteRuaNova="photon";
        numeroMapa=String(p.housenumber||"").trim();
        localidadeConfirmada=true;
      }
      if(sequencia!==sequenciaBuscaEnderecoPontoGps||!posicaoGpsLigfood||Number(posicaoGpsLigfood.lat)!==ponto.lat||Number(posicaoGpsLigfood.lon)!==ponto.lon)return;
      if(!ruaNova)throw new Error("O mapa não identificou a rua deste ponto. Mova o marcador para a via correta.");
      const normalizarNomeRua=(valor)=>String(valor||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/^(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\s+/,"").replace(/\s+/g," ");
      const ruaMudou=!!ruaInformadaAntesConsulta&&normalizarNomeRua(ruaInformadaAntesConsulta)!==normalizarNomeRua(ruaNova);
      let ruaAlternativa="";
      if(ruaMudou&&fonteRuaNova==="nominatim"){
        // Segunda consulta independente: Nominatim primeiro, Photon como verificação.
        // Se o serviço alternativo falhar, mantém-se o fluxo atual sem bloquear o cliente.
        try{
          const photonUrlRevisao="https://photon.komoot.io/reverse?lon="+encodeURIComponent(ponto.lon)+"&lat="+encodeURIComponent(ponto.lat)+"&lang=pt";
          const respostaPhotonRevisao=await fetch(photonUrlRevisao,{headers:{"Accept":"application/json","Accept-Language":"pt-BR"}});
          if(respostaPhotonRevisao.ok){
            const dadosPhotonRevisao=await respostaPhotonRevisao.json();
            const propriedadesPhotonRevisao=dadosPhotonRevisao?.features?.[0]?.properties||{};
            const localidadesPhotonRevisao=[propriedadesPhotonRevisao.city,propriedadesPhotonRevisao.municipality,propriedadesPhotonRevisao.county,propriedadesPhotonRevisao.state];
            if(guarulhosValido(localidadesPhotonRevisao))ruaAlternativa=String(propriedadesPhotonRevisao.street||propriedadesPhotonRevisao.name||"").trim();
          }
        }catch(_erroPhotonRevisao){}
        if(sequencia!==sequenciaBuscaEnderecoPontoGps)return;
      }
      let ruaFinal=ruaNova;
      let numeroMapaDaRuaFinal=numeroMapa;
      if(ruaMudou){
        botaoConfirmarGps.disabled=true;
        estadoValidacaoEndereco.textContent=ruaAlternativa
          ?"As consultas do mapa identificaram vias para comparar. Confira visualmente onde está o marcador."
          :"O mapa identificou uma via diferente. Confira visualmente em qual rua o marcador está.";
        const escolha=await solicitarRevisaoNumeroRuaMudouLigfood(ruaInformadaAntesConsulta,ruaNova,ruaAlternativa);
        if(sequencia!==sequenciaBuscaEnderecoPontoGps)return;
        if(!escolha)throw new Error("A conferência da rua foi cancelada. Volte ao mapa e confira a posição do marcador.");
        if(escolha.rua==="anterior"){
          ruaFinal=ruaInformadaAntesConsulta;
          numeroMapaDaRuaFinal="";
        }else{
          ruaFinal=String(escolha.rua||"").trim();
          numeroInformadoPeloCliente=String(escolha.numero||"").trim();
          document.getElementById("clienteNumero").value=numeroInformadoPeloCliente;
          if(normalizarNomeRua(ruaFinal)!==normalizarNomeRua(ruaNova))numeroMapaDaRuaFinal="";
        }
      }
      if(!validarNumeroDoMapa(numeroMapaDaRuaFinal))throw new Error("O mapa encontrou o número "+numeroMapaDaRuaFinal+", diferente do número "+numeroInformadoPeloCliente+" informado por você. Confira e corrija o número antes de confirmar.");
      numeroIdentificadoMapaPontoGps=Boolean(numeroMapaDaRuaFinal)&&validarNumeroDoMapa(numeroMapaDaRuaFinal);
      document.getElementById("clienteRua").value=ruaFinal;
      document.getElementById("clienteNumero").value=numeroInformadoPeloCliente;
      enderecoPontoIdentificadoGps={lat:ponto.lat,lon:ponto.lon,rua:ruaFinal,numero:numeroInformadoPeloCliente,numeroIdentificadoMapa:numeroIdentificadoMapaPontoGps};
      estadoValidacaoEndereco.textContent=numeroMapaDaRuaFinal
        ?"Rua e número identificados pelo mapa: "+ruaFinal+", "+numeroMapaDaRuaFinal+". Confira o marcador e confirme o ponto."
        :"Rua considerada: "+ruaFinal+". O mapa não confirmou o número "+numeroInformadoPeloCliente+"; ele foi mantido conforme informado por você. Confira o marcador e confirme o ponto.";
      botaoConfirmarGps.disabled=false;
      botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
    }catch(erro){
      if(sequencia!==sequenciaBuscaEnderecoPontoGps)return;
      estadoValidacaoEndereco.textContent=erro.message||"Não foi possível identificar o endereço deste ponto.";
      botaoConfirmarGps.disabled=true;
      botaoConfirmarGps.textContent="AGUARDANDO ENDEREÇO DO PONTO";
    }
  }
  async function prepararMapaGpsLigfood(lat,lon,precisao){
    const carregarScript=(src)=>new Promise((resolve,reject)=>{
      const existente=Array.from(document.scripts).find(x=>x.src===src);
      if(existente){if(window.L){resolve();return;}existente.addEventListener("load",resolve,{once:true});existente.addEventListener("error",reject,{once:true});return;}
      const el=document.createElement("script");el.src=src;el.onload=resolve;el.onerror=reject;document.head.appendChild(el);
    });
    if(!document.querySelector('link[href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"]')){
      const css=document.createElement("link");css.rel="stylesheet";css.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";document.head.appendChild(css);
    }
    await carregarScript("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js");
    areaGps.style.display="block";
    if(!mapaGpsLigfood){mapaGps.textContent="";mapaGps.style.display="block";mapaGps.style.padding="0";mapaGps.style.textAlign="left";mapaGps.style.alignItems="initial";mapaGps.style.justifyContent="initial";}
    posicaoGpsLigfood={lat:Number(lat),lon:Number(lon)};
    precisaoGpsLigfood=Number(precisao||0);
    if(!mapaGpsLigfood){
      mapaGpsLigfood=L.map(mapaGps,{zoomControl:false}).setView([lat,lon],18);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:20,attribution:"© OpenStreetMap"}).addTo(mapaGpsLigfood);
      L.control.zoom({position:"bottomright"}).addTo(mapaGpsLigfood);
      marcadorGpsLigfood=L.marker([lat,lon],{draggable:true,riseOnHover:true,keyboard:true}).addTo(mapaGpsLigfood);
      marcadorGpsLigfood.on("dragend",()=>{const p=marcadorGpsLigfood.getLatLng();identificarEnderecoPontoGps(p.lat,p.lng);});
      mapaGpsLigfood.on("click",e=>{marcadorGpsLigfood.setLatLng(e.latlng);identificarEnderecoPontoGps(e.latlng.lat,e.latlng.lng);});
    }else{
      mapaGpsLigfood.setView([lat,lon],18);marcadorGpsLigfood.setLatLng([lat,lon]);
    }
    botaoConfirmarGps.disabled=false;
    setTimeout(()=>mapaGpsLigfood.invalidateSize(),200);
  }
  botaoGps.textContent="📍 CORRIGIR LOCALIZAÇÃO NO MAPA";
  botaoGps.addEventListener("click",async()=>{
    const ruaDestino=document.getElementById("clienteRua").value.trim();
    const numeroDestino=document.getElementById("clienteNumero").value.trim();
    const bairroDestino=campoBairroSelect.value.trim();
    if(!ruaDestino||!numeroDestino){
      estadoValidacaoEndereco.textContent="Informe a rua e o número de quem vai receber o pedido. O bairro é opcional.";
      return;
    }
    areaGps.style.display="block";
    const complementoAtual=document.getElementById("clienteComplemento")?.value.trim()||"";
    const pontoConfirmado=enderecoGpsConfirmadoLigfood;
    if(pontoConfirmado &&
       (pontoConfirmado.id===String(campoEnderecoId.value) || pontoConfirmado.id==="entrada-pendente") &&
       pontoConfirmado.rua===ruaDestino && pontoConfirmado.numero===numeroDestino &&
       pontoConfirmado.complemento===complementoAtual &&
       Number.isFinite(pontoConfirmado.latitude) && Number.isFinite(pontoConfirmado.longitude)){
      botaoGps.disabled=true;
      try{
        await prepararMapaGpsLigfood(pontoConfirmado.latitude,pontoConfirmado.longitude,0);
        estadoValidacaoEndereco.textContent="Este é o ponto que você já confirmou. Ele foi mantido no mapa; arraste o marcador somente se quiser alterar a entrega.";
      }catch(e){
        estadoValidacaoEndereco.textContent=e.message||"Não foi possível abrir o ponto confirmado.";
      }finally{botaoGps.disabled=false;}
      return;
    }
    // O checkout não repete a geocodificação: a entrada já validou o endereço.
    estadoValidacaoEndereco.textContent="O endereço e a taxa já foram recuperados. O mapa não é necessário para concluir o pedido.";
    return;
    botaoGps.disabled=true;
    if(campoBairroTexto)campoBairroTexto.value="";
    estadoValidacaoEndereco.textContent="Localizando o endereço. Aguarde...";
    try{
      if(!window.LIGFOODGoogleMaps)throw new Error("O serviço de busca Google não foi carregado. Atualize a página e tente novamente.");
      const resultadoGoogle=await window.LIGFOODGoogleMaps.geocodificarEndereco({
        rua:ruaDestino,
        numero:numeroDestino,
        bairro:bairroDestino
      });
      const enderecoExatoGoogle=resultadoGoogle?.exato||null;
      const enderecoSomenteRuaGoogle=resultadoGoogle?.somenteRua||null;
      const enderecoGoogle=enderecoExatoGoogle||enderecoSomenteRuaGoogle;
      if(!enderecoGoogle){
        const diagnostico=resultadoGoogle?.diagnostico||{aviso:"O serviço não retornou detalhes adicionais."};
        throw new Error("O Google não confirmou esse endereço em Guarulhos-SP. Confira a rua e o número.\n\nDIAGNÓSTICO DA CONSULTA:\n"+JSON.stringify(diagnostico,null,2));
      }
      lat=Number(enderecoGoogle.latitude);
      lon=Number(enderecoGoogle.longitude);
      numeroEncontradoExato=Boolean(enderecoExatoGoogle);
      enderecoEncontradoSomenteRua=!numeroEncontradoExato;
      if(!Number.isFinite(lat)||!Number.isFinite(lon))throw new Error("O Google retornou uma localização inválida para esse endereço.");
      if(enderecoEncontradoSomenteRua){
        await prepararMapaGpsLigfood(lat,lon,0);
        botaoConfirmarGps.disabled=true;
        botaoConfirmarGps.textContent="AJUSTE O MARCADOR";
        botaoGps.textContent="📍 RUA LOCALIZADA — AJUSTE O PIN";
        estadoValidacaoEndereco.textContent="Encontramos a Rua "+ruaDestino+", mas não confirmamos o número "+numeroDestino+". O mapa foi aberto próximo à rua. Arraste o marcador até a entrada do imóvel ou toque no ponto correto; depois confira a rua e confirme o ponto.";
        return;
      }
      await prepararMapaGpsLigfood(lat,lon,0);
      // A busca já confirmou rua + número exatos. Não exigir arrastar o pin
      // nem nova consulta reversa para liberar a confirmação do ponto encontrado.
      numeroIdentificadoMapaPontoGps=numeroEncontradoExato;
      enderecoPontoIdentificadoGps={
        lat:Number(lat),lon:Number(lon),rua:ruaDestino,numero:numeroDestino,numeroIdentificadoMapa:numeroIdentificadoMapaPontoGps
      };
      botaoConfirmarGps.disabled=false;
      botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
      botaoGps.textContent="📍 MAPA ABERTO — CONFIRA O PIN";
      estadoValidacaoEndereco.textContent="Encontramos o número "+numeroDestino+" na "+ruaDestino+". Se o marcador estiver na entrada do imóvel, toque em CONFIRMAR ESTE PONTO. Se estiver deslocado, ajuste o pin primeiro.";
    }catch(e){
      estadoValidacaoEndereco.textContent=e.message||"Não foi possível carregar a busca do endereço. Tente novamente em instantes.";
    }finally{botaoGps.disabled=false;}
  });
  botaoConfirmarGps.addEventListener("click",async()=>{
    estadoValidacaoEndereco.textContent="Toque recebido. Conferindo seus dados e a localização...";
    estadoValidacaoEndereco.setAttribute("aria-live","assertive");
    estadoValidacaoEndereco.style.cssText="display:block!important;min-height:42px;margin:10px 0;padding:10px;border:1px solid #168a45;border-radius:8px;background:#fff;color:#075329;font-size:14px;font-weight:700;line-height:1.4;";
    estadoValidacaoEndereco.scrollIntoView({behavior:"smooth",block:"nearest"});
    botaoConfirmarGps.textContent="CONFERINDO...";
    const nome=document.getElementById("clienteNome")?.value.trim()||"";
    const telefone=document.getElementById("clienteTelefone")?.value.trim()||"";
    let rua=document.getElementById("clienteRua")?.value.trim()||"";
    let numero=document.getElementById("clienteNumero")?.value.trim()||"";
    const restauranteId=Number(window.carrinhoLigfood?.[0]?.restaurante_id);
    if(!nome||!telefone||!restauranteId){
      const faltam=[];
      if(!nome)faltam.push("seu nome");
      if(!telefone)faltam.push("seu telefone");
      if(!restauranteId)faltam.push("restaurante no carrinho");
      estadoValidacaoEndereco.textContent="Não foi possível confirmar. Falta: "+faltam.join(", ")+".";
      botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
      return;
    }
    if(!posicaoGpsLigfood){estadoValidacaoEndereco.textContent="Marque o ponto de entrega no mapa.";botaoConfirmarGps.disabled=false;botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";return;}
    const pontoConsultadoGps={lat:Number(posicaoGpsLigfood.lat),lon:Number(posicaoGpsLigfood.lon)};
    if(!enderecoPontoIdentificadoGps||
       enderecoPontoIdentificadoGps.lat!==pontoConsultadoGps.lat||
       enderecoPontoIdentificadoGps.lon!==pontoConsultadoGps.lon||
       enderecoPontoIdentificadoGps.rua!==rua||
       enderecoPontoIdentificadoGps.numero!==numero){
      estadoValidacaoEndereco.textContent="Aguarde a identificação da rua e do número do ponto atual no mapa.";
      botaoConfirmarGps.disabled=false;
      botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
      return;
    }
    rua=enderecoPontoIdentificadoGps.rua;
    numero=enderecoPontoIdentificadoGps.numero;
    botaoConfirmarGps.disabled=true;botaoConfirmarGps.textContent="CONFIRMANDO LOCALIZAÇÃO...";
    let confirmacaoGpsConcluida=false;
    try{
      estadoValidacaoEndereco.textContent="Endereço atualizado pelo ponto escolhido: "+rua+", número "+numero+". Confirmando a localização e a taxa...";
      if(typeof window.salvarCadastroClienteLigfood==="function") await window.salvarCadastroClienteLigfood({nome,telefone});
      const db=window.bancoClientesLigfood||obterBancoLigfood();
      const {data,error}=await db.functions.invoke("ligfood-validar-endereco",{body:{
        rua,numero,bairro:"Localização pelo mapa",
        complemento:document.getElementById("clienteComplemento")?.value.trim()||"",
        cidade:"Guarulhos",estado:"SP",gps_confirmado:true,
        latitude:pontoConsultadoGps.lat,longitude:pontoConsultadoGps.lon,
        numero_identificado_mapa:enderecoPontoIdentificadoGps.numeroIdentificadoMapa===true,
        precisao_gps:precisaoGpsLigfood,restaurante_id:restauranteId,
        endereco_id:enderecoGpsEnderecoOriginalId?Number(enderecoGpsEnderecoOriginalId):null
      }});
      if(error)throw error;
      if(!data?.success||!data?.endereco?.id)throw new Error(data?.error||"Não foi possível validar esta localização.");
      await aplicarEnderecoValidadoLigfood(data.endereco);
      confirmacaoGpsConcluida=true;
      areaGps.style.display="block";
      botaoConfirmarGps.disabled=true;
      botaoConfirmarGps.textContent="PONTO JÁ CONFIRMADO";
    }catch(e){
      estadoValidacaoEndereco.textContent=e.message||"Não foi possível confirmar a localização.";
    }finally{
      botaoConfirmarGps.disabled=confirmacaoGpsConcluida;
      botaoConfirmarGps.textContent=confirmacaoGpsConcluida?"PONTO JÁ CONFIRMADO":"CONFIRMAR ESTE PONTO";
    }
  });

  // CUPOM OPCIONAL — O BANCO VALIDA O CÓDIGO E CALCULA O DESCONTO.
  const secaoCupom = criarElementoLigfood("section", "secao-cupom-checkout-ligfood");
  secaoCupom.style.cssText = "margin:12px 0;padding:12px;border:1px solid #dce8df;border-radius:12px;background:#f7fbf8;";
  const campoCupom = criarCampo(
    "clienteCupom",
    "Cupom de desconto (opcional)",
    "text",
    false
  );
  campoCupom.maxLength = 40;
  campoCupom.autocomplete = "off";
  campoCupom.autocapitalize = "characters";
  campoCupom.spellcheck = false;
  campoCupom.style.cssText = "display:block;width:100%;box-sizing:border-box;min-height:46px;padding:12px;border:1px solid #dce7de;border-radius:10px;background:#fff;color:#26332b;font-size:14px;text-transform:uppercase;";
  secaoCupom.appendChild(campoCupom);

  const botaoAplicarCupom = criarElementoLigfood("button", "botao-aplicar-cupom-ligfood", "APLICAR CUPOM");
  botaoAplicarCupom.type = "button";
  botaoAplicarCupom.style.cssText = "width:100%;min-height:46px;margin:0 0 8px;padding:12px;border:0;border-radius:10px;background:#168a45;color:#fff;font-weight:800;cursor:pointer;";
  secaoCupom.appendChild(botaoAplicarCupom);

  const avisoCupom = criarElementoLigfood(
    "p",
    "aviso-cupom-ligfood",
    "Digite o cupom e toque em APLICAR CUPOM. O desconto só será confirmado após a consulta ao sistema."
  );
  avisoCupom.setAttribute("role", "status");
  avisoCupom.style.cssText = "margin:4px 0 12px;color:#52665a;font-size:12px;line-height:1.45;";
  secaoCupom.appendChild(avisoCupom);

  const linhaDesconto = criarElementoLigfood("p", "linha-desconto-cupom-carrinho", "Desconto: R$ 0,00");
  linhaDesconto.style.cssText = "display:none;margin:6px 0;color:#168a45;font-weight:700;";
  window.ligfoodLinhaDescontoCupom = linhaDesconto;

  // FORMA DE PAGAMENTO — OPÇÕES VISUAIS DO LIGFOOD, SEM MENU NATIVO DO NAVEGADOR.
  const pagamento = document.createElement("input");
  pagamento.type = "hidden";
  pagamento.id = "clientePagamento";
  pagamento.value = valores.clientePagamento || "";
  pagamento.required = false;

  const opcoesPagamento = criarElementoLigfood("div", "opcoes-pagamento-ligfood");
  opcoesPagamento.setAttribute("role", "group");
  opcoesPagamento.setAttribute("aria-label", "Escolha a forma de pagamento");
  opcoesPagamento.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0;";

  const botoesPagamento = [];
  [
    ["Pix", "PIX", "▣"],
    ["Dinheiro", "DINHEIRO", "R$"],
    ["Cartão na entrega", "CARTÃO", "▤"]
  ].forEach(opcao => {
    const botao = criarElementoLigfood("button", "opcao-pagamento-ligfood");
    botao.type = "button";
    botao.style.cssText = "min-width:0;min-height:76px;padding:10px 5px;border:1px solid #cbd5ce;border-radius:12px;background:#fff;color:#245437;font-weight:700;font-size:12px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;";
    const icone = criarElementoLigfood("span", "", opcao[2]);
    icone.style.cssText = "font-size:20px;line-height:1;";
    const texto = criarElementoLigfood("span", "", opcao[1]);
    texto.style.cssText = "text-align:center;";
    botao.append(icone, texto);
    botao.setAttribute("aria-pressed", pagamento.value === opcao[0] ? "true" : "false");
    botao.addEventListener("click", function() {
      pagamento.value = opcao[0];
      botoesPagamento.forEach(item => {
        const selecionado = item.dataset.valor === pagamento.value;
        item.setAttribute("aria-pressed", selecionado ? "true" : "false");
        item.style.background = selecionado ? "#eaf6ee" : "#fff";
        item.style.borderColor = selecionado ? "#168a45" : "#cbd5ce";
        item.style.color = selecionado ? "#096b35" : "#245437";
        item.style.boxShadow = selecionado ? "0 0 0 1px #168a45" : "none";
      });
      pagamento.dispatchEvent(new Event("change", { bubbles: true }));
    });
    botao.dataset.valor = opcao[0];
    botoesPagamento.push(botao);
    opcoesPagamento.appendChild(botao);
  });

  function atualizarOpcoesPagamentoLigfood() {
    botoesPagamento.forEach(botao => {
      const selecionado = botao.dataset.valor === pagamento.value;
      botao.setAttribute("aria-pressed", selecionado ? "true" : "false");
      botao.style.background = selecionado ? "#eaf6ee" : "#fff";
      botao.style.borderColor = selecionado ? "#168a45" : "#cbd5ce";
      botao.style.color = selecionado ? "#096b35" : "#245437";
      botao.style.boxShadow = selecionado ? "0 0 0 1px #168a45" : "none";
    });
  }

  formulario.append(pagamento, opcoesPagamento);
  atualizarOpcoesPagamentoLigfood();

  // TROCO EM DINHEIRO: MOSTRAR SOMENTE QUANDO A FORMA DE PAGAMENTO FOR DINHEIRO.
  const areaTroco = criarElementoLigfood("div", "area-troco-ligfood");
  areaTroco.style.cssText = "display:none;margin:12px 0;padding:14px;border:1px solid #dcebe0;border-radius:12px;background:#f7fbf8;";
  areaTroco.id = "areaTrocoLigfood";

  const perguntaTroco = criarElementoLigfood("label", "", "Precisa de troco?");
  perguntaTroco.style.cssText = "display:block;margin-bottom:8px;font-weight:700;color:#174d2b;";
  perguntaTroco.htmlFor = "clientePrecisaTroco";

  const precisaTroco = document.createElement("select");
  precisaTroco.id = "clientePrecisaTroco";
  precisaTroco.style.cssText = "width:100%;padding:12px;border:1px solid #cbd5ce;border-radius:9px;background:#fff;";
  [
    ["nao", "Não, tenho o valor certo"],
    ["sim", "Sim, preciso de troco"]
  ].forEach(opcao => {
    const item = document.createElement("option");
    item.value = opcao[0];
    item.textContent = opcao[1];
    precisaTroco.appendChild(item);
  });
  precisaTroco.value = valores.clientePrecisaTroco || "nao";

  const campoValorRecebido = document.createElement("input");
  campoValorRecebido.id = "clienteValorRecebido";
  campoValorRecebido.type = "number";
  campoValorRecebido.inputMode = "decimal";
  campoValorRecebido.min = "0.01";
  campoValorRecebido.step = "0.01";
  campoValorRecebido.placeholder = "Ex.: 50,00";
  campoValorRecebido.value = valores.clienteValorRecebido || "";
  campoValorRecebido.style.cssText = "display:none;width:100%;box-sizing:border-box;margin-top:10px;padding:12px;border:1px solid #cbd5ce;border-radius:9px;background:#fff;";

  const resultadoTroco = criarElementoLigfood("p", "resultado-troco-ligfood", "");
  resultadoTroco.id = "resultadoTrocoLigfood";
  resultadoTroco.style.cssText = "display:none;margin:10px 0 0;color:#168a45;font-weight:700;";

  const avisoTroco = criarElementoLigfood("p", "aviso-troco-ligfood", "");
  avisoTroco.id = "avisoTrocoLigfood";
  avisoTroco.setAttribute("role", "alert");
  avisoTroco.style.cssText = "display:none;margin:8px 0 0;color:#b42318;font-size:13px;";

  let taxaEntregaLigfood = null;

  function atualizarTrocoLigfood() {
    const mostrarValor = precisaTroco.value === "sim";
    campoValorRecebido.style.display = mostrarValor ? "block" : "none";
    resultadoTroco.style.display = "none";
    avisoTroco.style.display = "none";
    if (!mostrarValor) return;

    const recebido = Number(campoValorRecebido.value);
    const descontoTroco = window.ligfoodCupomCheckoutValidado &&
      Number(window.ligfoodCupomCheckoutValidado.subtotal) === Number(subtotal) &&
      Number(window.ligfoodCupomCheckoutValidado.taxa_entrega) === Number(taxaEntregaLigfood || 0)
        ? Number(window.ligfoodCupomCheckoutValidado.desconto || 0) : 0;
    const totalPedidoTroco = Math.max(0, subtotal + Number(taxaEntregaLigfood || 0) - descontoTroco);
    if (!campoValorRecebido.value || !Number.isFinite(recebido)) return;

    if (recebido < totalPedidoTroco) {
      avisoTroco.textContent = "O valor informado precisa ser igual ou maior que " + dinheiroLigfood(totalPedidoTroco) + ".";
      avisoTroco.style.display = "block";
      return;
    }

    resultadoTroco.textContent = "Troco para o cliente: " + dinheiroLigfood(recebido - totalPedidoTroco);
    resultadoTroco.style.display = "block";
  }

  precisaTroco.addEventListener("change", atualizarTrocoLigfood);
  campoValorRecebido.addEventListener("input", atualizarTrocoLigfood);
  areaTroco.append(perguntaTroco, precisaTroco, campoValorRecebido, resultadoTroco, avisoTroco);
  formulario.appendChild(areaTroco);

  const avisoPagamento = criarElementoLigfood("p", "aviso-pagamento-ligfood", "");
  avisoPagamento.id = "avisoPagamentoLigfood";
  avisoPagamento.setAttribute("role", "alert");
  avisoPagamento.style.cssText = "display:none;margin:8px 0 0;padding:10px 12px;border-radius:9px;background:#fff4e5;color:#9a4d00;font-size:13px;font-weight:600;";
  avisoPagamento.textContent = "Escolha Pix, Dinheiro ou Cartão na entrega para continuar.";
  formulario.appendChild(avisoPagamento);

  pagamento.addEventListener("change", function() {
    areaTroco.style.display = pagamento.value === "Dinheiro" ? "block" : "none";
    avisoPagamento.style.display = "none";
    opcoesPagamento.style.borderColor = "";
    atualizarOpcoesPagamentoLigfood();
    atualizarTrocoLigfood();
  });

  areaTroco.style.display = pagamento.value === "Dinheiro" ? "block" : "none";
  atualizarTrocoLigfood();

  // OBSERVAÇÕES
  const observacoes = document.createElement("textarea");

  observacoes.id = "clienteObservacoes";
  observacoes.placeholder = "Observações do pedido (opcional)";
  observacoes.value = valores.clienteObservacoes || "";

  formulario.appendChild(observacoes);
  painel.appendChild(formulario);
  painel.appendChild(secaoCupom);

  // BAIRRO: seleção obrigatória entre os bairros ativos cadastrados pelo Master
  // para o restaurante que está no carrinho. Não aceitar texto livre.
  const campoBairroTexto = document.getElementById("clienteBairro");
  const campoBairroSelect = document.createElement("select");
  campoBairroSelect.id = "clienteBairro";
  campoBairroSelect.required = false;
  campoBairroSelect.setAttribute("aria-label", "Bairro de entrega selecionado");
  campoBairroSelect.style.cssText = "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;";
  if (campoBairroTexto) {
    // O bairro é definido exclusivamente pela validação do ponto no polígono do Master.
    // readonly mantém o valor disponível para o pedido, mas impede edição pelo cliente.
    campoBairroTexto.required = false;
    campoBairroTexto.readOnly = true;
    campoBairroTexto.value = "";
    campoBairroTexto.placeholder = "Bairro identificado automaticamente pelo mapa";
    campoBairroTexto.setAttribute("aria-label", "Bairro identificado automaticamente pelo mapa");
    campoBairroTexto.setAttribute("aria-readonly", "true");
    campoBairroTexto.title = "O LIGFOOD identifica o bairro após a confirmação do ponto no mapa.";
    campoBairroTexto.style.backgroundColor = "#f1f5f2";
    campoBairroTexto.style.cursor = "not-allowed";
  }
  const opcaoInicialBairro = document.createElement("option");
  opcaoInicialBairro.value = "";
  opcaoInicialBairro.textContent = "Selecione seu bairro";
  campoBairroSelect.appendChild(opcaoInicialBairro);

  // Seletor visual próprio do LIGFOOD: substitui a caixa nativa cinza do Android.
  const seletorBairro = criarElementoLigfood("div", "seletor-bairro-ligfood");
  seletorBairro.style.cssText = "position:relative;width:100%;margin:0 0 12px;";
  const botaoBairro = criarElementoLigfood("button", "botao-seletor-bairro-ligfood");
  botaoBairro.type = "button";
  botaoBairro.setAttribute("aria-haspopup", "listbox");
  botaoBairro.setAttribute("aria-expanded", "false");
  botaoBairro.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:54px;padding:0 16px;border:1.5px solid #cfe2d3;border-radius:14px;background:linear-gradient(135deg,#ffffff,#f5fbf6);color:#315440;font:600 15px inherit;text-align:left;box-shadow:0 4px 13px rgba(20,70,35,.07);cursor:pointer;";
  const textoBotaoBairro = criarElementoLigfood("span", "", "📍  Selecione seu bairro");
  const setaBotaoBairro = criarElementoLigfood("span", "", "⌄");
  setaBotaoBairro.style.cssText = "color:#168a45;font-size:23px;font-weight:800;line-height:1;";
  botaoBairro.append(textoBotaoBairro, setaBotaoBairro);

  const listaBairros = criarElementoLigfood("div", "lista-bairros-ligfood");
  listaBairros.hidden = true;
  listaBairros.setAttribute("role", "listbox");
  listaBairros.setAttribute("aria-label", "Bairros disponíveis para entrega");
  listaBairros.style.cssText = "position:absolute;z-index:10020;top:calc(100% + 7px);left:0;right:0;max-height:220px;overflow-y:auto;padding:7px;border:1px solid #d9e9dd;border-radius:14px;background:#fff;box-shadow:0 12px 28px rgba(20,70,35,.16);";

  function atualizarSeletorVisualBairroLigfood() {
    const selecionado = campoBairroSelect.value;
    textoBotaoBairro.textContent = selecionado ? "📍  " + selecionado : "📍  Selecione seu bairro";
    botaoBairro.style.borderColor = selecionado ? "#168a45" : "#cfe2d3";
    botaoBairro.style.color = selecionado ? "#075329" : "#315440";
    botaoBairro.setAttribute("aria-expanded", listaBairros.hidden ? "false" : "true");
  }

  botaoBairro.addEventListener("click", function() {
    if (botaoBairro.disabled) return;
    listaBairros.hidden = !listaBairros.hidden;
    atualizarSeletorVisualBairroLigfood();
  });

  // O cliente digita o bairro livremente; a seleção real fica interna e vem do polígono Master.
  seletorBairro.append(campoBairroSelect, botaoBairro, listaBairros);
  seletorBairro.style.display = "none";
  if (campoBairroTexto?.parentNode) {
    campoBairroTexto.parentNode.insertBefore(campoBairroSelect, campoBairroTexto.nextSibling);
  }

  async function carregarBairrosCheckoutLigfood() {
    const restauranteId = window.carrinhoLigfood?.[0]?.restaurante_id;
    if (!restauranteId) throw new Error("Não foi possível identificar o restaurante para consultar os bairros.");
    const banco = obterBancoLigfood();
    if (!banco) throw new Error("Conexão com o sistema indisponível.");
    // A lista de bairros vem dos bairros ativos cadastrados para ESTE restaurante.
    // A tarifa geral "Todos os bairros" fica somente no cálculo e nunca aparece como bairro do cliente.
    const { data, error } = await banco
      .from("ligfood_taxas_entrega_bairro")
      .select("bairro,taxa,valor_entregador")
      .eq("restaurante_id", restauranteId)
      .eq("ativo", true)
      .order("bairro", { ascending: true });
    if (error) throw error;

    const bairrosUnicos = new Map();
    (data || []).forEach(item => {
      const nome = String(item.bairro || "").trim();
      const chave = normalizarCategoriaLigfood(nome);
      if (nome && chave && !bairrosUnicos.has(chave)) bairrosUnicos.set(chave, nome);
    });

    if (!bairrosUnicos.size) {
      opcaoInicialBairro.textContent = "Nenhum bairro disponível para este restaurante";
      return;
    }

    bairrosUnicos.forEach(nome => {
      const opcao = document.createElement("option");
      opcao.value = nome;
      opcao.textContent = nome;
      campoBairroSelect.appendChild(opcao);

      const itemBairro = criarElementoLigfood("button", "opcao-bairro-ligfood", nome);
      itemBairro.type = "button";
      itemBairro.setAttribute("role", "option");
      itemBairro.style.cssText = "display:block;width:100%;min-height:45px;padding:11px 12px;border:0;border-radius:9px;background:#fff;color:#244b32;font:600 14px inherit;text-align:left;cursor:pointer;";
      itemBairro.addEventListener("click", function() {
        campoBairroSelect.value = nome;
        window.ligfoodBairrosEntrega?.salvar(nome);
        campoBairroSelect.dispatchEvent(new Event("change", { bubbles: true }));
        listaBairros.hidden = true;
        atualizarSeletorVisualBairroLigfood();
      });
      listaBairros.appendChild(itemBairro);
    });

    atualizarSeletorVisualBairroLigfood();
  }

  campoBairroSelect.addEventListener("change", () => {
    atualizarSeletorVisualBairroLigfood();
    if (campoBairroSelect.value) window.ligfoodBairrosEntrega?.salvar(campoBairroSelect.value);
  });

  let chaveUltimoEnderecoLigfood = "";

  async function aplicarEnderecoValidadoLigfood(endereco) {
    numeroIdentificadoMapaPontoGps=endereco.numero_identificado_mapa===true;
    if (!["exata", "aproximada"].includes(endereco.precisao)) {
      throw new Error("A localização deste endereço não foi validada. Confira os dados e tente novamente.");
    }
    document.getElementById("clienteRua").value = endereco.rua || "";
    document.getElementById("clienteNumero").value = endereco.numero || "";
    document.getElementById("clienteComplemento").value = endereco.complemento || "";
    const latitudeSalva=Number(endereco.latitude), longitudeSalva=Number(endereco.longitude);
    const possuiPontoSalvo=Number.isFinite(latitudeSalva)&&Number.isFinite(longitudeSalva);
    enderecoGpsConfirmadoLigfood=endereco.precisao==="exata"&&possuiPontoSalvo
      ? {id:String(endereco.id),rua:String(endereco.rua||""),numero:String(endereco.numero||""),
         complemento:String(endereco.complemento||""),latitude:latitudeSalva,longitude:longitudeSalva}
      : null;
    enderecoGpsEnderecoOriginalId=endereco.id?String(endereco.id):null;
    const enderecoEntradaAtual = window.ligfoodObterEnderecoEntradaPendente?.() ||
      window.ligfoodEnderecoEntregaAtual || {};
    window.ligfoodCepEnderecoCheckoutAtual = String(
      endereco.cep || enderecoEntradaAtual.cep || ""
    ).trim();
    campoCep.value = window.ligfoodCepEnderecoCheckoutAtual;
    if(possuiPontoSalvo && endereco.precisao==="exata"){
      // Coordenadas já validadas: não abrir nem exigir o mapa no checkout.
      // O mapa continua disponível pelo botão opcional para corrigir o ponto.
      areaGps.style.display="none";
      botaoGps.disabled=false;
      botaoGps.textContent="📍 CORRIGIR LOCALIZAÇÃO NO MAPA";
      botaoConfirmarGps.disabled=true;
      botaoConfirmarGps.textContent="PONTO JÁ CONFIRMADO";
    }else if(possuiPontoSalvo){
      // Localização aproximada ainda exige ajuste/validação do ponto.
      areaGps.style.display="block";
      enderecoGpsConfirmadoLigfood=null;
      try{
        await prepararMapaGpsLigfood(latitudeSalva,longitudeSalva,0);
        botaoConfirmarGps.disabled=true;
        botaoConfirmarGps.textContent="IDENTIFICANDO O PONTO...";
        await identificarEnderecoPontoGps(latitudeSalva,longitudeSalva);
      }catch(erroMapa){
        console.warn("LIGFOOD: não foi possível preparar a confirmação do ponto salvo.",erroMapa);
        botaoConfirmarGps.disabled=true;
        botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
      }
    }else{
      enderecoGpsConfirmadoLigfood=null;
      areaGps.style.display="block";
      botaoGps.textContent="📍 LOCALIZAR ENDEREÇO NO MAPA";
      mapaGps.textContent="Este endereço ainda não tem coordenadas confirmadas. Use o mapa para localizar e ajustar o ponto.";
      botaoConfirmarGps.disabled=true;
      botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
    }
    estadoValidacaoEndereco.dataset.bairroEndereco = String(endereco.bairro || "").trim();
    const bairroReconhecido = window.ligfoodBairrosEntrega?.resolver(endereco.bairro) || endereco.bairro;
    if (campoBairroTexto && bairroReconhecido) {
      campoBairroTexto.value = bairroReconhecido;
      campoBairroTexto.dispatchEvent(new Event("input", { bubbles: true }));
      campoBairroTexto.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const opcao = Array.from(campoBairroSelect.options).find(o =>
      normalizarCategoriaLigfood(o.value) === normalizarCategoriaLigfood(bairroReconhecido));
    if (!opcao) {
      campoEnderecoId.value = "";
      throw new Error("Este restaurante ainda não atende ao bairro " + endereco.bairro + ".");
    }

    campoBairroSelect.value = opcao.value;
    if (campoBairroTexto) campoBairroTexto.value = opcao.value;
    window.ligfoodBairrosEntrega?.salvar(opcao.value);
    atualizarSeletorVisualBairroLigfood();

    // Endereço aproximado permanece salvo, mas não libera cotação nem pedido.
    // Só um ponto exato (geocodificação completa ou pin confirmado pelo cliente) pode avançar.
    campoEnderecoId.value = endereco.precisao==="exata" ? String(endereco.id) : "";
    await atualizarTaxaBairroLigfood();

    const restauranteId = String(window.carrinhoLigfood[0]?.restaurante_id || "");
    const tarifa = window.ligfoodTarifaCheckoutAtual;
    if (!tarifa || String(tarifa.restauranteId) !== restauranteId ||
        normalizarCategoriaLigfood(tarifa.bairro) !== normalizarCategoriaLigfood(opcao.value)) {
      campoEnderecoId.value = "";
      throw new Error("Não foi possível confirmar a taxa cadastrada para este bairro.");
    }

    try {
      if (chaveUltimoEnderecoLigfood) localStorage.setItem(chaveUltimoEnderecoLigfood, String(endereco.id));
    } catch (erroStorage) { console.warn("LIGFOOD: não foi possível guardar o último endereço escolhido.", erroStorage); }

    estadoValidacaoEndereco.textContent =
      (endereco.precisao === "aproximada"
        ? "Endereço salvo, mas a localização ainda é aproximada. Confira o marcador e confirme o ponto no mapa antes de continuar. "
        : endereco.numero_identificado_mapa === true
          ? "✓ Número " + (endereco.numero || "") + " identificado pelo mapa. Ponto de entrega confirmado. "
          : "✓ Ponto de entrega confirmado. O número " + (endereco.numero || "") + " foi informado por você e não foi identificado pelo mapa. ") +
      "Bairro do endereço: " + (endereco.bairro || "não identificado") +
      ". Bairro usado para a tarifa: " + tarifa.bairro + ".";
  }

  async function carregarEnderecosSalvosLigfood() {
    const db = window.bancoClientesLigfood;
    if (!db) return;
    const { data: sessao, error: erroSessao } = await db.auth.getSession();
    if (erroSessao) throw erroSessao;
    const usuario = sessao?.session?.user;
    if (!usuario) {
      seletorEnderecoSalvo.innerHTML = '<option value="">Entre na conta para ver endereços salvos</option>';
      return;
    }
    chaveUltimoEnderecoLigfood = "ligfood_ultimo_endereco_checkout_" + String(usuario.id);
    const { data, error } = await db.from("cliente_enderecos")
      .select("id,apelido,cep,rua,numero,bairro,cidade,estado,complemento,latitude,longitude,precisao,numero_identificado_mapa")
      .eq("auth_user_id", usuario.id).eq("ativo", true).order("criado_em", { ascending: false });
    if (error) throw error;

    // APROVEITAR ENDEREÇO JÁ SALVO NO CADASTRO ANTIGO DO CLIENTE.
    // O cliente continua sendo identificado pela sessão autenticada; nenhum dado de outra conta é lido.
    if (!data?.length && !campoEnderecoId.value) {
      const { data: cadastro, error: erroCadastro } = await db
        .from("clientes")
        .select("endereco")
        .eq("auth_user_id", usuario.id)
        .maybeSingle();

      if (erroCadastro) throw erroCadastro;

      const enderecoAntigo = String(cadastro?.endereco || "");
      if (enderecoAntigo) {
        const partes = {};
        enderecoAntigo.split("|").forEach(parte => {
          const separador = parte.indexOf(":");
          if (separador < 0) return;
          const chave = normalizarCategoriaLigfood(parte.slice(0, separador)
            .replace(/n[º°o]/gi, "numero"));
          partes[chave] = parte.slice(separador + 1).trim();
        });

        const ruaAntiga = partes["rua"] || "";
        const numeroAntigo = partes["numero"] || partes["n"] || "";
        const bairroAntigo = partes["bairro"] || "";
        const campoRua = document.getElementById("clienteRua");
        const campoNumero = document.getElementById("clienteNumero");

        if (ruaAntiga && numeroAntigo && bairroAntigo && campoRua && campoNumero) {
          if (!campoRua.value) campoRua.value = ruaAntiga;
          if (!campoNumero.value) campoNumero.value = numeroAntigo;
          const opcaoBairro = Array.from(campoBairroSelect.options).find(op =>
            normalizarCategoriaLigfood(op.value) === normalizarCategoriaLigfood(bairroAntigo)
          );
          if (opcaoBairro && !campoBairroSelect.value) {
            campoBairroSelect.value = opcaoBairro.value;
            campoBairroSelect.dispatchEvent(new Event("change", { bubbles: true }));
          }
          estadoValidacaoEndereco.textContent = opcaoBairro
            ? "Encontramos seu endereço já cadastrado. Confira os dados e toque em VALIDAR E SALVAR ENDEREÇO para localizar no mapa."
            : "Encontramos seu endereço cadastrado (" + bairroAntigo + "). Selecione o bairro na lista e toque em VALIDAR E SALVAR ENDEREÇO.";
        }
      }
    }

    seletorEnderecoSalvo.innerHTML = "";
    const inicio = document.createElement("option");
    inicio.value = "";
    inicio.textContent = data?.length ? "Escolha um endereço salvo ou cadastre outro" : "Nenhum endereço validado salvo";
    seletorEnderecoSalvo.appendChild(inicio);
    (data || []).forEach(endereco => {
      const op = document.createElement("option");
      op.value = String(endereco.id);
      op.textContent = (endereco.apelido || "Endereço") + " — " + endereco.rua + ", " + endereco.numero + " — " + endereco.bairro;
      op.dataset.endereco = JSON.stringify(endereco);
      seletorEnderecoSalvo.appendChild(op);
    });

    // Recupera somente o último endereço escolhido nesta conta, sem selecionar o primeiro por conta própria.
    let ultimoEnderecoId = "";
    try { ultimoEnderecoId = localStorage.getItem(chaveUltimoEnderecoLigfood) || ""; }
    catch (erroStorage) { console.warn("LIGFOOD: não foi possível recuperar o último endereço escolhido.", erroStorage); }
    if (ultimoEnderecoId && !window.ligfoodObterEnderecoEntradaPendente?.()) {
      const opcaoSalva = Array.from(seletorEnderecoSalvo.options).find(op => op.value === ultimoEnderecoId);
      if (opcaoSalva) {
        seletorEnderecoSalvo.value = ultimoEnderecoId;
        try {
          await aplicarEnderecoValidadoLigfood(JSON.parse(opcaoSalva.dataset.endereco || "{}"));
        } catch (erro) {
          campoEnderecoId.value = "";
          estadoValidacaoEndereco.textContent = erro.message || "Não foi possível recuperar o endereço escolhido. Selecione-o novamente.";
          try { localStorage.removeItem(chaveUltimoEnderecoLigfood); } catch (_) {}
          seletorEnderecoSalvo.value = "";
        }
      } else {
        try { localStorage.removeItem(chaveUltimoEnderecoLigfood); } catch (_) {}
      }
    }
  }

  async function aplicarEnderecoEntradaPendenteCheckoutLigfood() {
    const pendente = window.ligfoodObterEnderecoEntradaPendente?.();
    if (!pendente) return false;
    const db = window.bancoClientesLigfood;
    const latitude = Number(pendente.latitude);
    const longitude = Number(pendente.longitude);
    const precisaoGps = Number(pendente.precisaoGps || 0);
    if (!pendente.rua || !pendente.numero || !pendente.bairro ||
        !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error("O endereço escolhido na entrada está incompleto. Escolha-o novamente.");
    }
    if (pendente.origem === "gps" && precisaoGps > 100) {
      throw new Error("A localização do GPS está imprecisa. Ative a localização precisa ou ajuste o ponto no mapa.");
    }

    // Sem login: reaproveita os dados já informados na entrada e consulta a taxa
    // sem tentar gravar/validar o endereço na conta do cliente.
    let usuario = null;
    if (db?.auth?.getSession) {
      const { data: sessao, error: erroSessao } = await db.auth.getSession();
      if (erroSessao) throw erroSessao;
      usuario = sessao?.session?.user || null;
    }
    if (!usuario) {
      window.ligfoodCepEnderecoCheckoutAtual = String(
        pendente.cep || window.ligfoodEnderecoEntregaAtual?.cep || ""
      ).trim();
      campoCep.value = window.ligfoodCepEnderecoCheckoutAtual;
      document.getElementById("clienteRua").value = pendente.rua;
      document.getElementById("clienteNumero").value = pendente.numero;
      document.getElementById("clienteComplemento").value = pendente.complemento || "";
      // Reaproveita o ponto já selecionado na entrada, sem chamar o Google novamente.
      enderecoGpsConfirmadoLigfood = {
        id: "entrada-pendente",
        rua: String(pendente.rua),
        numero: String(pendente.numero),
        complemento: String(pendente.complemento || ""),
        latitude,
        longitude
      };
      enderecoGpsEnderecoOriginalId = null;
      enderecoPontoIdentificadoGps = null;
      numeroIdentificadoMapaPontoGps = false;
      areaGps.style.display = "none";
      botaoGps.disabled = false;
      botaoGps.textContent = "📍 CORRIGIR LOCALIZAÇÃO NO MAPA";
      botaoConfirmarGps.disabled = true;
      botaoConfirmarGps.textContent = "CONFIRMAR ESTE PONTO";
      const bairroReconhecido = window.ligfoodBairrosEntrega?.resolver(pendente.bairro) || pendente.bairro;
      const opcaoBairro = Array.from(campoBairroSelect.options).find(op =>
        normalizarCategoriaLigfood(op.value) === normalizarCategoriaLigfood(bairroReconhecido));
      if (!opcaoBairro) throw new Error("Este restaurante ainda não atende ao bairro " + pendente.bairro + ".");
      campoBairroSelect.value = opcaoBairro.value;
      if (campoBairroTexto) campoBairroTexto.value = opcaoBairro.value;
      window.ligfoodBairrosEntrega?.salvar(opcaoBairro.value);
      atualizarSeletorVisualBairroLigfood();
      campoEnderecoId.value = "";
      await atualizarTaxaBairroLigfood();
      const tarifaSemLogin = window.ligfoodTarifaCheckoutAtual;
      if (!tarifaSemLogin || String(tarifaSemLogin.restauranteId) !== String(window.carrinhoLigfood[0]?.restaurante_id || "")) {
        throw new Error("Não foi possível confirmar a taxa cadastrada para este bairro.");
      }
      estadoValidacaoEndereco.dataset.bairroEndereco = String(pendente.bairro || "").trim();
      estadoValidacaoEndereco.textContent =
        "✓ Endereço e localização recuperados. Bairro do endereço: " + (pendente.bairro || "não identificado") +
        ". Bairro usado para a tarifa: " + tarifaSemLogin.bairro +
        ". Entre ou crie sua conta para concluir o pedido. O mapa só será necessário se precisar corrigir o ponto.";
      return true;
    }

    const perfilAtual = window.obterPerfilClienteLigfood?.();
    if (!perfilAtual?.id && typeof window.salvarCadastroClienteLigfood === "function") {
      const nome = document.getElementById("clienteNome")?.value.trim() || "";
      const telefone = document.getElementById("clienteTelefone")?.value.trim() || "";
      if (!nome || !telefone) {
        throw new Error("Informe seu nome e telefone para concluir seu cadastro. O endereço já está preenchido.");
      }
      await window.salvarCadastroClienteLigfood({ nome, telefone });
    }

    const normalizarEndereco = valor => normalizarCategoriaLigfood(valor)
      .replace(/\b(rua|r|avenida|av|travessa|tv|estrada|rodovia|alameda)\b/g, " ")
      .replace(/\s+/g, " ").trim();
    const chaveEndereco = valor => [
      normalizarEndereco(valor.rua),
      normalizarCategoriaLigfood(valor.numero).replace(/[^a-z0-9]/g, ""),
      normalizarCategoriaLigfood(valor.bairro),
      normalizarCategoriaLigfood(valor.complemento)
    ].join("|");
    const { data: salvos, error: erroSalvos } = await db.from("cliente_enderecos")
      .select("id,rua,numero,bairro,cidade,estado,complemento,latitude,longitude")
      .eq("auth_user_id", usuario.id).eq("ativo", true);
    if (erroSalvos) throw erroSalvos;

    const chaveEscolhida = chaveEndereco(pendente);
    const correspondentes = (salvos || []).filter(item =>
      chaveEndereco(item) === chaveEscolhida &&
      normalizarCategoriaLigfood(item.cidade) === normalizarCategoriaLigfood(pendente.cidade || "Guarulhos") &&
      normalizarCategoriaLigfood(item.estado) === normalizarCategoriaLigfood(pendente.estado || "São Paulo")
    );
    const distanciaAoPonto = item => {
      const lat = Number(item.latitude), lon = Number(item.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return Number.POSITIVE_INFINITY;
      const dLat = (lat - latitude) * Math.PI / 180;
      const dLon = (lon - longitude) * Math.PI / 180;
      const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(latitude * Math.PI / 180) * Math.cos(lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
      return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };
    correspondentes.sort((a, b) => distanciaAoPonto(a) - distanciaAoPonto(b));
    const enderecoExistente = correspondentes[0] || null;

    estadoValidacaoEndereco.textContent = enderecoExistente
      ? "Encontramos este endereço na sua conta. Recuperando a confirmação..."
      : "Confirmando o endereço escolhido na entrada. Aguarde...";
    const { data, error } = await db.functions.invoke("ligfood-validar-endereco", {
      body: {
        rua: pendente.rua,
        numero: pendente.numero,
        bairro: pendente.bairro,
        complemento: pendente.complemento || "",
        cidade: pendente.cidade || "Guarulhos",
        estado: "SP",
        endereco_id: enderecoExistente ? Number(enderecoExistente.id) : null,
        resultado_mapa: {
          latitude, longitude,
          rua: pendente.rua,
          numero: pendente.numero,
          bairro: pendente.bairro,
          cidade: pendente.cidade || "Guarulhos",
          estado: pendente.estado || "São Paulo",
          cep: pendente.cep || null,
          endereco_mapa: pendente.formatado || ""
        }
      }
    });
    if (error) {
      let detalhe = error.message || "Não foi possível validar o endereço escolhido.";
      try {
        const resposta = await error.context?.clone?.().json?.();
        if (resposta?.error) detalhe = resposta.error;
      } catch (_) {}
      throw new Error(detalhe);
    }
    if (!data?.success || !data?.endereco?.id) {
      throw new Error(data?.error || "Não foi possível validar o endereço escolhido.");
    }
    await aplicarEnderecoValidadoLigfood(data.endereco);
    if (enderecoExistente) seletorEnderecoSalvo.value = String(enderecoExistente.id);
    else {
      const opcao = document.createElement("option");
      opcao.value = String(data.endereco.id);
      opcao.textContent = "Endereço desta compra — " + data.endereco.rua + ", " +
        data.endereco.numero + " — " + data.endereco.bairro;
      opcao.dataset.endereco = JSON.stringify(data.endereco);
      seletorEnderecoSalvo.appendChild(opcao);
      seletorEnderecoSalvo.value = String(data.endereco.id);
    }
    estadoValidacaoEndereco.textContent =
      "✓ Endereço escolhido na entrada recuperado. Você não precisa digitá-lo novamente.";
    return true;
  }

  seletorEnderecoSalvo.addEventListener("change", async () => {
    const op = seletorEnderecoSalvo.selectedOptions[0];
    if (!op?.value) {
      campoEnderecoId.value = "";
      enderecoGpsEnderecoOriginalId=null;
      enderecoGpsConfirmadoLigfood=null;
      enderecoPontoIdentificadoGps=null;
      numeroIdentificadoMapaPontoGps=false;
      try { if (chaveUltimoEnderecoLigfood) localStorage.removeItem(chaveUltimoEnderecoLigfood); } catch (_) {}
      return;
    }
    try {
      await aplicarEnderecoValidadoLigfood(JSON.parse(op.dataset.endereco || "{}"));
    } catch (erro) {
      campoEnderecoId.value = "";
      estadoValidacaoEndereco.textContent = erro.message;
    }
  });

  botaoValidarEndereco.textContent = "CONFIRMAR ENDEREÇO E TAXA";
  estadoValidacaoEndereco.textContent = "Informe rua, número e bairro. Toque uma vez em CONFIRMAR ENDEREÇO E TAXA.";
  ["clienteRua", "clienteNumero", "clienteComplemento"].forEach(id => {
    const campo = document.getElementById(id);
    campo?.addEventListener("input", () => {
      campoEnderecoId.value = "";
      seletorEnderecoSalvo.value = "";
      try { if (chaveUltimoEnderecoLigfood) localStorage.removeItem(chaveUltimoEnderecoLigfood); } catch (_) {}
      enderecoGpsConfirmadoLigfood=null;
      enderecoPontoIdentificadoGps=null;
      numeroIdentificadoMapaPontoGps=false;
      botaoConfirmarGps.disabled=true;
      botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
      estadoValidacaoEndereco.textContent = "Endereço alterado. Localize o novo endereço no mapa e confirme o ponto.";
    });
  });
  campoBairroSelect.addEventListener("change", () => {
    campoEnderecoId.value = "";
    });
  botaoValidarEndereco.addEventListener("click", async () => {
    const nome = document.getElementById("clienteNome").value.trim();
    const telefone = document.getElementById("clienteTelefone").value.trim();
    const rua = document.getElementById("clienteRua").value.trim();
    const numero = document.getElementById("clienteNumero").value.trim();
    const bairro = campoBairroSelect.value.trim();
    if (!nome || !telefone) { estadoValidacaoEndereco.textContent = "Informe nome e telefone."; return; }
    if (!rua || !numero || !bairro) { estadoValidacaoEndereco.textContent = "Informe rua, número e selecione o bairro."; return; }
    botaoValidarEndereco.disabled = true;
    botaoValidarEndereco.textContent = "CONFIRMANDO...";
    try {
      if (typeof window.salvarCadastroClienteLigfood === "function") {
        await window.salvarCadastroClienteLigfood({ nome, telefone });
      }
      campoEnderecoId.value = "";
      const endereco = await validarEnderecoCheckoutLigfood(
        rua, numero, bairro,
        document.getElementById("clienteComplemento")?.value.trim() || ""
      );
      await aplicarEnderecoValidadoLigfood(endereco);
    } catch (erro) {
      campoEnderecoId.value = "";
      estadoValidacaoEndereco.textContent = erro?.message || "Não foi possível confirmar os dados.";
    } finally {
      botaoValidarEndereco.disabled = false;
      botaoValidarEndereco.textContent = "CONFIRMAR ENDEREÇO E TAXA";
    }
  });

  // Carregar os bairros antes de recuperar os dados do endereço.
  (async function prepararCheckoutComBairros() {
    try {
      await carregarBairrosCheckoutLigfood();
    } catch (erro) {
      console.error("LIGFOOD: falha real ao carregar bairros do restaurante:", erro);
      opcaoInicialBairro.textContent = "Não foi possível carregar os bairros. Tente novamente.";
      textoBotaoBairro.textContent = "Falha ao carregar bairros";
      botaoBairro.disabled = true;
      botaoBairro.style.opacity = ".6";
      campoBairroSelect.disabled = true;
      estadoValidacaoEndereco.textContent = "Não foi possível consultar os bairros deste restaurante. Verifique sua conexão e tente novamente.";
      return;
    }
    try {
      if (typeof window.preencherCheckoutClienteLigfood === "function") {
        await window.preencherCheckoutClienteLigfood();
      }
      atualizarVisualizacaoDadosEntregaLigfood(formulario);
      campoBairroSelect.dispatchEvent(new Event("change", { bubbles: true }));
      await carregarEnderecosSalvosLigfood();
      if (window.ligfoodObterEnderecoEntradaPendente?.()) {
        await aplicarEnderecoEntradaPendenteCheckoutLigfood();
      }
    } catch (erro) {
      console.error("LIGFOOD: falha ao recuperar endereço/dados do checkout:", erro);
      estadoValidacaoEndereco.textContent =
        "Não foi possível recuperar o endereço automaticamente: " +
        (erro?.message || "verifique os dados e tente novamente.");
    }
  })();

  // RESUMO FINANCEIRO
  const resumo = criarElementoLigfood(
    "div",
    "resumo-carrinho"
  );

  resumo.appendChild(criarElementoLigfood("h3", "", "Resumo do pedido"));
  const linhaSubtotal = criarElementoLigfood("p", "linha-subtotal-carrinho",
    "Subtotal: " + dinheiroLigfood(subtotal));
  const linhaFrete = criarElementoLigfood("p", "linha-frete-carrinho",
    "Entrega: informe seu bairro");
  const linhaTotal = criarElementoLigfood("strong", "total-geral-carrinho",
    "TOTAL: aguardando bairro");
  resumo.append(linhaSubtotal, linhaFrete, linhaDesconto, linhaTotal);
  painel.appendChild(resumo);

  const avisoTaxaBairro = criarElementoLigfood("p", "aviso-taxa-bairro-ligfood",
    "Informe ou confirme seu bairro para calcular a entrega.");
  avisoTaxaBairro.setAttribute("role", "status");
  // Ocultar a caixa de aviso visual; a taxa continua aparecendo no resumo do pedido.
  avisoTaxaBairro.style.cssText = "display:none;margin:8px 0;color:#8a4b08;font-size:13px;font-weight:600;";
  resumo.appendChild(avisoTaxaBairro);

  let sequenciaConsultaTaxaLigfood = 0;

  async function atualizarTaxaBairroLigfood() {
    const sequenciaConsultaAtual = ++sequenciaConsultaTaxaLigfood;
    const bairroAtual = document.getElementById("clienteBairro")?.value.trim() || "";
    const restauranteIdAtual = window.carrinhoLigfood[0]?.restaurante_id;

    taxaEntregaLigfood = null;
    window.ligfoodTarifaCheckoutAtual = null;
    linhaFrete.textContent = "Entrega: consultando bairro...";
    linhaTotal.textContent = "TOTAL: calculando...";
    avisoTaxaBairro.style.color = "#8a4b08";
    avisoTaxaBairro.textContent = "Consultando os valores cadastrados pelo Master...";
    atualizarTrocoLigfood();

    if (!bairroAtual || !restauranteIdAtual) {
      linhaFrete.textContent = "Entrega: selecione seu bairro";
      linhaTotal.textContent = "TOTAL: aguardando bairro";
      avisoTaxaBairro.textContent = "Escolha seu bairro para consultar a entrega.";
      return;
    }

    try {
      const tarifa = await buscarTaxaEntregaBairroLigfood(restauranteIdAtual, bairroAtual);
      if (sequenciaConsultaAtual !== sequenciaConsultaTaxaLigfood) return;
      if (document.getElementById("clienteBairro")?.value.trim() !== bairroAtual) return;
      if (String(window.carrinhoLigfood[0]?.restaurante_id || "") !== String(restauranteIdAtual)) return;
      if (!tarifa) throw new Error("Este restaurante ainda não atende ao bairro selecionado.");
      if (tarifa.valorEntregador === null || !Number.isFinite(tarifa.valorEntregador)) {
        throw new Error("A entrega deste bairro ainda está sendo configurada. Tente novamente mais tarde.");
      }

      taxaEntregaLigfood = tarifa.taxaCliente;
      window.ligfoodTarifaCheckoutAtual = {
        bairro: tarifa.bairro,
        taxaCliente: tarifa.taxaCliente,
        valorEntregador: tarifa.valorEntregador,
        restauranteId: String(restauranteIdAtual)
      };
      linhaFrete.textContent = "Entrega: " + dinheiroLigfood(tarifa.taxaCliente);
      const cupomAtivo = window.ligfoodCupomCheckoutValidado;
      const descontoAtual = cupomAtivo && Number(cupomAtivo.subtotal) === Number(subtotal)
        && Number(cupomAtivo.taxa_entrega) === Number(tarifa.taxaCliente)
        ? Number(cupomAtivo.desconto || 0) : 0;
      linhaDesconto.style.display = descontoAtual > 0 ? "block" : "none";
      linhaDesconto.textContent = "Desconto do cupom: −" + dinheiroLigfood(descontoAtual);
      linhaTotal.textContent = "TOTAL: " + dinheiroLigfood(subtotal + tarifa.taxaCliente - descontoAtual);
      avisoTaxaBairro.style.color = "#168a45";
      avisoTaxaBairro.textContent = "✓ Entrega configurada para " + tarifa.bairro + ".";
      atualizarTrocoLigfood();
    } catch (erroTaxa) {
      if (sequenciaConsultaAtual !== sequenciaConsultaTaxaLigfood) return;
      if (document.getElementById("clienteBairro")?.value.trim() !== bairroAtual ||
          String(window.carrinhoLigfood[0]?.restaurante_id || "") !== String(restauranteIdAtual)) return;
      console.error("LIGFOOD: erro ao consultar tarifa do bairro:", erroTaxa);
      linhaFrete.textContent = "Entrega: indisponível";
      linhaTotal.textContent = "TOTAL: não calculado";
      avisoTaxaBairro.style.color = "#b42318";
      avisoTaxaBairro.textContent = erroTaxa.message || "Não foi possível consultar a entrega.";
      atualizarTrocoLigfood();
    }
  }

  document.getElementById("clienteBairro")?.addEventListener("change", () => {
    const bairroEndereco = String(estadoValidacaoEndereco.dataset.bairroEndereco || "").trim();
    const bairroTarifa = document.getElementById("clienteBairro")?.value.trim() || "";
    if (bairroEndereco && bairroTarifa) {
      estadoValidacaoEndereco.textContent =
        "Bairro do endereço localizado: " + bairroEndereco +
        ". Bairro selecionado para calcular a tarifa: " + bairroTarifa + ".";
    }
    window.ligfoodCupomCheckoutValidado = null;
    linhaDesconto.style.display = "none";
    atualizarTaxaBairroLigfood();
  });
  // O evento change já consulta o novo valor; não repetir a mesma consulta no blur.

  campoCupom.addEventListener("input", () => {
    window.ligfoodCupomCheckoutValidado = null;
    linhaDesconto.style.display = "none";
    linhaTotal.textContent = taxaEntregaLigfood === null
      ? "TOTAL: aguardando bairro"
      : "TOTAL: " + dinheiroLigfood(subtotal + taxaEntregaLigfood);
    avisoCupom.style.color = "#52665a";
    avisoCupom.textContent = "Cupom alterado. Toque em APLICAR CUPOM para conferir novamente.";
  });

  botaoAplicarCupom.addEventListener("click", async () => {
    const codigo = campoCupom.value.trim().toUpperCase();
    const restauranteId = Number(window.carrinhoLigfood[0]?.restaurante_id);
    if (!codigo) {
      avisoCupom.style.color = "#b42318";
      avisoCupom.textContent = "Digite um código de cupom antes de aplicar.";
      campoCupom.focus();
      return;
    }
    if (taxaEntregaLigfood === null || !Number.isFinite(Number(taxaEntregaLigfood))) {
      avisoCupom.style.color = "#b42318";
      avisoCupom.textContent = "Selecione primeiro o bairro para calcular a entrega.";
      document.getElementById("clienteBairro")?.scrollIntoView({behavior:"smooth",block:"center"});
      return;
    }
    const bancoCliente = window.bancoClientesLigfood;
    if (!bancoCliente) {
      avisoCupom.style.color = "#b42318";
      avisoCupom.textContent = "Para usar um cupom, entre ou crie sua conta LIGFOOD. Vamos abrir a tela de acesso.";
      if (typeof window.solicitarAcessoClienteLigfood === "function") window.solicitarAcessoClienteLigfood();
      return;
    }

    // AVISAR ANTES DA CONSULTA: CUPONS SÃO VINCULADOS A UMA CONTA AUTENTICADA.
    // Não basta existir o cliente Supabase; confirmamos que há uma sessão válida.
    try {
      const { data: sessaoCupom, error: erroSessaoCupom } = await bancoCliente.auth.getSession();
      if (erroSessaoCupom) throw erroSessaoCupom;
      if (!sessaoCupom?.session?.user) {
        avisoCupom.style.color = "#b42318";
        avisoCupom.textContent = "Para usar este cupom, entre ou crie sua conta LIGFOOD. Seu carrinho e o cupom foram mantidos.";
        if (typeof window.solicitarAcessoClienteLigfood === "function") {
          window.solicitarAcessoClienteLigfood();
        }
        return;
      }
    } catch (erroSessaoCupom) {
      console.error("LIGFOOD: não foi possível confirmar a sessão do cliente:", erroSessaoCupom);
      avisoCupom.style.color = "#b42318";
      avisoCupom.textContent = "Não conseguimos confirmar sua conexão com a conta. Confira sua internet e tente novamente.";
      return;
    }

    botaoAplicarCupom.disabled = true;
    botaoAplicarCupom.textContent = "CONFERINDO...";
    avisoCupom.style.color = "#52665a";
    avisoCupom.textContent = "Consultando a validade e o desconto no sistema...";
    try {
      const {data, error} = await bancoCliente.rpc("ligfood_prevalidar_cupom", {
        p_codigo: codigo,
        p_restaurante_id: restauranteId,
        p_subtotal: Number(subtotal.toFixed(2)),
        p_taxa_entrega: Number(Number(taxaEntregaLigfood).toFixed(2))
      });
      if (error) throw error;
      const resultado = Array.isArray(data) ? data[0] : data;
      if (!resultado || resultado.ok !== true) {
        window.ligfoodCupomCheckoutValidado = null;
        linhaDesconto.style.display = "none";
        linhaTotal.textContent = "TOTAL: " + dinheiroLigfood(subtotal + taxaEntregaLigfood);
        avisoCupom.style.color = "#b42318";
        avisoCupom.textContent = resultado?.mensagem || "Não foi possível validar este cupom.";
        return;
      }
      window.ligfoodCupomCheckoutValidado = {
        codigo: resultado.codigo,
        restaurante_id: restauranteId,
        subtotal: Number(resultado.subtotal),
        taxa_entrega: Number(resultado.taxa_entrega),
        desconto: Number(resultado.desconto),
        total: Number(resultado.total)
      };
      linhaDesconto.style.display = "block";
      linhaDesconto.textContent = "Desconto do cupom: −" + dinheiroLigfood(resultado.desconto);
      linhaTotal.textContent = "TOTAL: " + dinheiroLigfood(resultado.total);
      avisoCupom.style.color = "#168a45";
      avisoCupom.textContent = "✓ " + (resultado.mensagem || "Cupom validado. Confira o desconto no resumo.");
      atualizarTrocoLigfood();
    } catch (erroCupom) {
      console.error("LIGFOOD: erro ao validar cupom:", erroCupom);
      window.ligfoodCupomCheckoutValidado = null;
      linhaDesconto.style.display = "none";
      avisoCupom.style.color = "#b42318";
      avisoCupom.textContent = "Não foi possível consultar o cupom agora. Tente novamente.";
    } finally {
      botaoAplicarCupom.disabled = false;
      botaoAplicarCupom.textContent = "APLICAR CUPOM";
    }
  });
  if (document.getElementById("clienteBairro")?.value.trim()) {
    atualizarTaxaBairroLigfood();
  }

  // BOTÃO FINALIZAR
  const finalizar = criarElementoLigfood(
    "button",
    "botao-finalizar-pedido",
    "FINALIZAR PEDIDO"
  );

  finalizar.type = "button";
  finalizar.setAttribute("aria-label", "Finalizar pedido");

  // ÚNICO EVENTO DO BOTÃO: NÃO DESABILITAR ANTES DE VERIFICAR A SESSÃO.
  finalizar.onclick = async function(evento) {
    evento.preventDefault();

    if (finalizar.dataset.ligfoodProcessando === "true") return;
    finalizar.dataset.ligfoodProcessando = "true";
    finalizar.textContent = "ABRINDO FINALIZAÇÃO...";

    try {
      await finalizarPedidoLigfood();
    } catch (erroInesperado) {
      console.error("LIGFOOD: falha ao finalizar:", erroInesperado);
      alert("Não foi possível iniciar a finalização. Tente novamente.");
    } finally {
      finalizar.dataset.ligfoodProcessando = "false";
      finalizar.textContent = "FINALIZAR PEDIDO";
    }
  };

  painel.appendChild(finalizar);

  // ATUALIZAR BARRA E POSIÇÃO
  atualizarBarraCarrinhoLigfood();
  painel.scrollTop = posicaoRolagem;
}

// MANTER A ESCOLHA DO ENDEREÇO DE ENTREGA SEMPRE VISÍVEL.
// Nome e telefone podem ficar recolhidos quando já estiverem salvos,
// mas o cliente sempre pode escolher outro destino para este pedido.
async function atualizarVisualizacaoDadosEntregaLigfood(formulario) {
  if (!formulario) return;

  const perfil = typeof window.obterPerfilClienteLigfood === "function"
    ? window.obterPerfilClienteLigfood()
    : null;

  const campoNome = document.getElementById("clienteNome");
  const campoTelefone = document.getElementById("clienteTelefone");
  const nome = campoNome?.value.trim() || "";
  const telefone = campoTelefone?.value.trim() || "";
  const dadosPessoaisSalvos = Boolean(perfil && nome && telefone);

  // Nunca ocultar rua, número, bairro, complemento, seletor de endereço
  // salvo ou botão de validação. O destino pode ser diferente do perfil.
  [ "clienteRua", "clienteNumero", "clienteComplemento" ].forEach(id => {
    const campo = document.getElementById(id);
    if (campo) campo.style.display = "";
  });

  const seletorBairro = formulario.querySelector(".seletor-bairro-ligfood");
  if (seletorBairro) seletorBairro.style.display = "";

  if (campoNome) campoNome.style.display = dadosPessoaisSalvos ? "none" : "";
  if (campoTelefone) campoTelefone.style.display = dadosPessoaisSalvos ? "none" : "";

  const avisoAntigo = formulario.querySelector(".aviso-dados-entrega-salvos");
  if (avisoAntigo) avisoAntigo.remove();

  const titulo = formulario.querySelector("h3");
  if (titulo) titulo.textContent = "Endereço de entrega";
  const subtitulo = formulario.querySelector(".subtitulo-formulario-carrinho");
  if (subtitulo) subtitulo.textContent = "Escolha um endereço salvo ou informe o destino deste pedido. Pode ser diferente do endereço da sua conta.";
}


// DEPOIS DO LOGIN, VOLTAR DIRETAMENTE À FINALIZAÇÃO.
// O CLIENTE NÃO PRECISA PROCURAR O BOTÃO NOVAMENTE.
function mostrarBoasVindasCarrinhoVazioLigfood() {
  const anterior = document.getElementById("boasVindasCarrinhoVazioLigfood");
  if (anterior) anterior.remove();

  const aviso = document.createElement("div");
  aviso.id = "boasVindasCarrinhoVazioLigfood";
  aviso.setAttribute("role", "status");
  aviso.setAttribute("aria-live", "polite");
  Object.assign(aviso.style, {
    position: "fixed",
    top: "18px",
    left: "50%",
    transform: "translateX(-50%)",
    width: "calc(100% - 32px)",
    maxWidth: "420px",
    boxSizing: "border-box",
    padding: "18px 20px",
    background: "#ffffff",
    color: "#173b27",
    border: "1px solid #dceee2",
    borderLeft: "5px solid #168a45",
    borderRadius: "16px",
    boxShadow: "0 8px 28px rgba(0,0,0,0.16)",
    zIndex: "99999",
    fontFamily: "inherit"
  });

  const titulo = document.createElement("div");
  titulo.textContent = "Que bom ter você por aqui! 🧡";
  Object.assign(titulo.style, {
    fontSize: "16px",
    fontWeight: "700",
    marginBottom: "6px"
  });

  const mensagem = document.createElement("div");
  mensagem.textContent = "Explore nossos restaurantes e escolha seus favoritos. Seu próximo pedido começa aqui!";
  Object.assign(mensagem.style, {
    fontSize: "14px",
    lineHeight: "1.5",
    color: "#52665a"
  });

  const fechar = document.createElement("button");
  fechar.type = "button";
  fechar.textContent = "Entendi";
  Object.assign(fechar.style, {
    display: "block",
    marginTop: "12px",
    marginLeft: "auto",
    border: "0",
    borderRadius: "20px",
    padding: "8px 16px",
    background: "#168a45",
    color: "#ffffff",
    fontWeight: "600",
    cursor: "pointer"
  });
  fechar.addEventListener("click", () => aviso.remove());

  aviso.append(titulo, mensagem, fechar);
  document.body.appendChild(aviso);
  window.setTimeout(() => aviso.remove(), 7000);
}

// DEPOIS DO LOGIN, VOLTAR DIRETAMENTE À FINALIZAÇÃO.
// O CLIENTE NÃO PRECISA PROCURAR O BOTÃO NOVAMENTE.
let retomadaCheckoutEmAndamentoLigfood = false;

async function continuarCheckoutLigfood() {
  // O login manual e o evento de autenticação podem chegar quase juntos.
  // Evitar abrir/rolar o checkout duas vezes na mesma retomada.
  if (retomadaCheckoutEmAndamentoLigfood) return;
  retomadaCheckoutEmAndamentoLigfood = true;

  try {
    if (!window.carrinhoLigfood || !window.carrinhoLigfood.length) {
      mostrarBoasVindasCarrinhoVazioLigfood();
      return;
    }

    window.carrinhoAbertoLigfood = true;
    mostrarCarrinhoLigfood();

    if (typeof window.preencherCheckoutClienteLigfood === "function") {
      await window.preencherCheckoutClienteLigfood();
    }

    const painel = document.getElementById("carrinhoLigfood");
    const formulario = painel?.querySelector(".formulario-finalizacao");
    if (formulario) {
      await atualizarVisualizacaoDadosEntregaLigfood(formulario);
      formulario.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    const nome = document.getElementById("clienteNome");
    if (nome && nome.style.display !== "none" && !nome.value) {
      nome.focus({ preventScroll: true });
    }
  } finally {
    retomadaCheckoutEmAndamentoLigfood = false;
  }
}

window.continuarCheckoutLigfood = continuarCheckoutLigfood;

/* =========================================================
   LIGFOOD — CARRINHO PROFISSIONAL
   FIM
   ========================================================= */

/* =========================================================
   BLOCO 5 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 6 — ADICIONAR PRODUTO AO CARRINHO
   INÍCIO
   ========================================================= */

async function abrirPersonalizacaoProdutoLigfood(produto, restaurante) {
  if (restaurante.recebendo_pedidos === false) {
    alert("Este restaurante está temporariamente sem receber novos pedidos.");
    return;
  }

  const banco = obterBancoLigfood();
  if (!banco) {
    alert("Não foi possível conectar ao cardápio. Tente novamente.");
    return;
  }

  const { data: vinculos, error: erroVinculos } = await banco
    .from("ligfood_produtos_grupos_complementos")
    .select("grupo_id")
    .eq("produto_id", produto.id);

  if (erroVinculos) {
    console.error("LIGFOOD: erro ao carregar vínculos de complementos:", erroVinculos);
    alert("Não foi possível carregar as opções deste produto. Tente novamente.");
    return;
  }

  const idsVinculados = (vinculos || []).map(v => v.grupo_id);
  let grupos = [];
  if (idsVinculados.length) {
    const resultadoGrupos = await banco
      .from("ligfood_grupos_opcoes_produto")
      .select("id,titulo,tipo,minimo_escolhas,maximo_escolhas,ordem")
      .in("id", idsVinculados)
      .eq("ativo", true)
      .order("ordem", { ascending: true });
    if (resultadoGrupos.error) {
      console.error("LIGFOOD: erro ao carregar grupos:", resultadoGrupos.error);
      alert("Não foi possível carregar as opções deste produto. Tente novamente.");
      return;
    }
    grupos = resultadoGrupos.data || [];
  }


  if (!grupos || grupos.length === 0) {
    adicionarProdutoLigfood(produto, restaurante, []);
    return;
  }

  const idsGrupos = grupos.map(grupo => grupo.id);
  const { data: opcoes, error: erroOpcoes } = await banco
    .from("ligfood_opcoes_produto")
    .select("id,grupo_id,nome,preco_fisico,preco_app,imagem_url,max_quantidade,ordem")
    .in("grupo_id", idsGrupos)
    .eq("ativo", true)
    .order("ordem", { ascending: true });

  if (erroOpcoes) {
    console.error("LIGFOOD: erro ao carregar opções do produto:", erroOpcoes);
    alert("Não foi possível carregar os complementos. Tente novamente.");
    return;
  }

  const opcoesPorGrupo = new Map();
  (opcoes || []).forEach(opcao => {
    const chave = String(opcao.grupo_id);
    if (!opcoesPorGrupo.has(chave)) opcoesPorGrupo.set(chave, []);
    opcoesPorGrupo.get(chave).push(opcao);
  });

  const overlay = document.createElement("div");
  overlay.className = "ligfood-personalizacao-overlay";
  overlay.style.cssText = "position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto;";
  // O botão flutuante VOLTAR não pode cobrir os controles desta janela.
  const botaoVoltarCardapio = document.querySelector(".botao-voltar-restaurante-flutuante");
  if (botaoVoltarCardapio) botaoVoltarCardapio.style.setProperty("display", "none", "important");
  const fecharPersonalizacao = () => {
    overlay.remove();
    if (botaoVoltarCardapio && botaoVoltarCardapio.isConnected) {
      botaoVoltarCardapio.style.removeProperty("display");
    }
  };
  const painel = document.createElement("section");
  painel.setAttribute("role", "dialog");
  painel.setAttribute("aria-modal", "true");
  painel.setAttribute("aria-label", "Personalizar " + (produto.nome || "produto"));
  painel.style.cssText = "width:100%;max-width:520px;max-height:92vh;overflow:auto;background:#fff;border-radius:18px;padding:20px;box-shadow:0 12px 40px rgba(0,0,0,.25);color:#222;";
  const titulo = criarElementoLigfood("h2", "", produto.nome || "Personalizar produto");
  titulo.style.cssText = "margin:0 0 6px;font-size:21px;";
  painel.appendChild(titulo);
  const base = Number(produto.preco_app ?? produto.preco ?? 0);
  const precoBaseTexto = criarElementoLigfood("p", "", "A partir de " + dinheiroLigfood(base));
  precoBaseTexto.style.cssText = "margin:0 0 16px;color:#555;";
  painel.appendChild(precoBaseTexto);

  let total = null;
  let atualizarTotal = () => {};
  const controles = [];
  grupos.forEach(grupo => {
    const lista = opcoesPorGrupo.get(String(grupo.id)) || [];
    const bloco = document.createElement("fieldset");
    bloco.dataset.grupoId = String(grupo.id);
    bloco.style.cssText = "border:1px solid #e2e2e2;border-radius:12px;padding:12px;margin:12px 0;";
    const legenda = document.createElement("legend");
    legenda.textContent = grupo.titulo + (Number(grupo.minimo_escolhas || 0) > 0 ? " · escolha obrigatória" : " · opcional");
    legenda.style.cssText = "font-weight:700;padding:0 5px;";
    bloco.appendChild(legenda);

    const tipoUnico = Number(grupo.maximo_escolhas) === 1;
    lista.forEach(opcao => {
      const precoOpcao = Number(opcao.preco_app ?? (Number(opcao.preco_fisico || 0) * 1.3));
      const limiteQuantidade = Math.max(1, Math.min(99, Number(opcao.max_quantidade || 1)));
      const entrada = document.createElement("input");
      entrada.type = "checkbox";
      entrada.name = "ligfood-grupo-" + grupo.id;
      entrada.value = String(opcao.id);
      entrada.dataset.nome = opcao.nome;
      entrada.dataset.grupo = grupo.titulo;
      entrada.dataset.preco = String(precoOpcao);
      entrada.style.cssText = "width:19px;height:19px;accent-color:#168a45;flex:0 0 auto;";
      const textoOpcao = document.createElement("span");
      textoOpcao.textContent = opcao.nome + (precoOpcao > 0 ? "  +" + dinheiroLigfood(precoOpcao) + " cada" : "  · Grátis");
      textoOpcao.style.cssText = "flex:1;";
      const linha = document.createElement("div");
      linha.style.cssText = "display:flex;align-items:center;gap:10px;padding:8px 4px;min-height:58px;";
      if(opcao.imagem_url){
        const foto=document.createElement("img");
        foto.src=opcao.imagem_url;
        foto.alt="";
        foto.width=56;foto.height=56;
        foto.loading="lazy";foto.decoding="async";
        foto.style.cssText="width:56px;height:56px;object-fit:cover;border-radius:9px;flex:0 0 56px;background:#f1f1f1;";
        linha.append(entrada,foto,textoOpcao);
      }else{
        linha.append(entrada,textoOpcao);
      }
      const quantidadeBox=document.createElement("div");
      quantidadeBox.style.cssText="display:flex;align-items:center;gap:9px;flex:0 0 auto;";
      const menos=document.createElement("button");menos.type="button";menos.textContent="−";
      menos.setAttribute("aria-label","Diminuir "+opcao.nome);
      menos.style.cssText="width:32px;height:32px;border:1px solid #ccc;border-radius:8px;background:#fff;font-size:19px;";
      const quantidadeTexto=document.createElement("strong");quantidadeTexto.textContent="0";quantidadeTexto.style.minWidth="16px";quantidadeTexto.style.textAlign="center";
      const mais=document.createElement("button");mais.type="button";mais.textContent="+";
      mais.setAttribute("aria-label","Aumentar "+opcao.nome);
      mais.style.cssText="width:32px;height:32px;border:1px solid #168a45;border-radius:8px;background:#eaf6ee;color:#116b3b;font-size:19px;";
      let quantidade=0;
      const definirQuantidade=(valor)=>{
        quantidade=Math.max(0,Math.min(limiteQuantidade,valor));
        quantidadeTexto.textContent=String(quantidade);
        entrada.checked=quantidade>0;
        menos.disabled=quantidade===0;
        mais.disabled=quantidade>=limiteQuantidade;
        menos.style.opacity=menos.disabled?".4":"1";
        mais.style.opacity=mais.disabled?".4":"1";
        atualizarTotal();
      };
      menos.addEventListener("click",()=>definirQuantidade(quantidade-1));
      mais.addEventListener("click",()=>definirQuantidade(quantidade+1));
      entrada.addEventListener("change",()=>definirQuantidade(entrada.checked?1:0));
      definirQuantidade(0);
      quantidadeBox.append(menos,quantidadeTexto,mais);
      linha.appendChild(quantidadeBox);
      bloco.appendChild(linha);
      controles.push({ grupo, entrada, opcao, preco: precoOpcao, getQuantidade:()=>quantidade, limiteQuantidade });
    });

    if (!lista.length) {
      const vazio = criarElementoLigfood("p", "", "Nenhuma opção disponível no momento.");
      vazio.style.color = "#777";
      bloco.appendChild(vazio);
    }
    painel.appendChild(bloco);
  });

  total = criarElementoLigfood("p", "", "Total do produto: " + dinheiroLigfood(base));
  total.style.cssText = "font-size:19px;font-weight:800;text-align:right;margin:18px 0;";
  painel.appendChild(total);

  atualizarTotal = () => {
    const adicional = controles.reduce((soma, item) =>
      soma + (item.getQuantidade() * item.preco), 0);
    if (total) total.textContent = "Total do produto: " + dinheiroLigfood(base + adicional);
  };
  atualizarTotal();

  const avisoObrigatorio = document.createElement("div");
  avisoObrigatorio.setAttribute("role", "alert");
  avisoObrigatorio.setAttribute("aria-live", "polite");
  avisoObrigatorio.style.cssText = "display:none;margin:14px 0;padding:13px 15px;border:1px solid #f0b7b7;border-left:5px solid #d93025;border-radius:10px;background:#fff3f2;color:#8f1d18;font-size:14px;font-weight:600;line-height:1.45;";
  painel.appendChild(avisoObrigatorio);

  const acoes = document.createElement("div");
  acoes.style.cssText = "display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;";
  const fechar = criarElementoLigfood("button", "botao-secundario", "Cancelar");
  fechar.type = "button";
  fechar.style.cssText = "padding:12px 16px;border:1px solid #bbb;border-radius:10px;background:#fff;";
  fechar.addEventListener("click", fecharPersonalizacao);
  const confirmar = criarElementoLigfood("button", "botao-principal", "ADICIONAR AO CARRINHO");
  confirmar.type = "button";
  confirmar.style.cssText = "padding:12px 16px;border:0;border-radius:10px;background:#168a45;color:#fff;font-weight:700;";
  confirmar.addEventListener("click", () => {
    for (const grupo of grupos) {
      const opcoesDisponiveis = controles.filter(item => String(item.grupo.id) === String(grupo.id));
      if (!opcoesDisponiveis.length) continue;
      const selecionadas = opcoesDisponiveis.filter(item => item.getQuantidade() > 0);
      const minimo = Number(grupo.minimo_escolhas || 0);
      const maximo = grupo.maximo_escolhas === null ? Infinity : Number(grupo.maximo_escolhas);
      if (selecionadas.length < minimo) {
        avisoObrigatorio.textContent = "Só falta uma coisa: escolha pelo menos " + minimo + " opção(ões) no grupo “" + grupo.titulo + "” para adicionar este produto ao carrinho.";
        avisoObrigatorio.style.display = "block";
        const blocoComErro = painel.querySelector('[data-grupo-id="' + String(grupo.id) + '"]');
        if (blocoComErro) blocoComErro.scrollIntoView({ behavior: "smooth", block: "center" });
        avisoObrigatorio.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      if (selecionadas.length > maximo) {
        alert("Escolha no máximo " + maximo + " opções diferentes em: " + grupo.titulo + ".");
        return;
      }
    }

    const escolhidas = controles.filter(item => item.getQuantidade() > 0).map(item => ({
      opcao_id: Number(item.opcao.id),
      grupo: item.grupo.titulo,
      nome: item.opcao.nome,
      preco: item.preco,
      quantidade: item.getQuantidade()
    }));
    const adicionou = adicionarProdutoLigfood(produto, restaurante, escolhidas);
    if (adicionou) {
      fecharPersonalizacao();
      abrirCarrinhoLigfood();
    }
  });

  acoes.append(fechar, confirmar);
  painel.appendChild(acoes);
  overlay.addEventListener("click", evento => {
    if (evento.target === overlay) fecharPersonalizacao();
  });
  overlay.appendChild(painel);
  document.body.appendChild(overlay);
}

function adicionarProdutoLigfood(produto, restaurante, opcoesSelecionadas = []) {
  if (restaurante?.recebendo_pedidos === false) {
    alert("Este restaurante está temporariamente sem receber novos pedidos.");
    return false;
  }

  if (!produto || !restaurante) return false;

  // Reidentificar itens antigos do mesmo produto quando o cliente o seleciona novamente.
  if (produto.promocao_cliente_limitada) {
    (window.carrinhoLigfood || []).forEach(item => {
      if (String(item.id) === String(produto.id) &&
          String(item.restaurante_id) === String(restaurante.id)) {
        item.promocao_cliente_limitada = true;
      }
    });
  }

  const restauranteAtual = window.carrinhoLigfood.length
    ? window.carrinhoLigfood[0].restaurante_id
    : null;

  if (
    restauranteAtual !== null &&
    String(restauranteAtual) !== String(restaurante.id)
  ) {
    const confirmar = confirm(
      "Seu carrinho possui produtos de outro restaurante. " +
      "Deseja limpar o carrinho e adicionar este produto?"
    );

    if (!confirmar) return false;

    window.carrinhoLigfood = [];
  }

  if (
    produto.promocao_cliente_limitada &&
    contarUnidadesPromocionaisCarrinhoLigfood(restaurante.id) >= 1
  ) {
    alert(
      "Você já tem 1 unidade promocional deste restaurante no carrinho. " +
      "O limite é de 1 unidade promocional por cliente. Produtos sem promoção podem ser adicionados normalmente."
    );
    return false;
  }

  const idsNovos = opcoesSelecionadas.map(opcao => Number(opcao.opcao_id)).sort((a,b) => a-b);
  const chaveNovasOpcoes = idsNovos.join(",");
  const existente = window.carrinhoLigfood.find(item => {
    const idsExistentes = (item.opcoes || []).map(opcao => Number(opcao.opcao_id)).sort((a,b) => a-b);
    return String(item.id) === String(produto.id) && idsExistentes.join(",") === chaveNovasOpcoes;
  });

  const precoBase = Number(produto.preco_app ?? produto.preco ?? 0);
  const precoOpcoes = opcoesSelecionadas.reduce((soma, opcao) => soma + Number(opcao.preco || 0) * Number(opcao.quantidade || 1), 0);
  const precoFinal = Math.round((precoBase + precoOpcoes) * 100) / 100;

  if (existente) {
    existente.quantidade = Number(existente.quantidade || 1) + 1;
    existente.promocao_cliente_limitada = Boolean(produto.promocao_cliente_limitada);
  } else {
    window.carrinhoLigfood.push({
      id: produto.id,
      restaurante_id: restaurante.id,
      restaurante_nome: restaurante.nome,
      nome: produto.nome,
      descricao: produto.descricao || "",
      preco_base: precoBase,
      preco: precoFinal,
      opcoes: opcoesSelecionadas,
      quantidade: 1,
      imagem_url: produto.imagem_url || "",
      promocao_cliente_limitada: Boolean(produto.promocao_cliente_limitada)
    });
  }

  atualizarBarraCarrinhoLigfood();

  const barra = document.getElementById("barraCarrinhoLigfood");

  if (barra) {
    barra.scrollIntoView({
      behavior: "smooth",
      block: "nearest"
    });
  }

  return true;
}


/* =========================================================
   BLOCO 6 — FIM
   ========================================================= */







/* =========================================================
   FIM DA PARTE 1 DE 4
   NÃO SALVAR AINDA
   ========================================================= */







/* =========================================================
   LIGFOOD MARKETPLACE
   ARQUIVO: js/aplicativo.js
   PARTE 2 DE 4
   ========================================================= */


/* =========================================================
   BLOCO 7 — ENVIAR PEDIDO PARA O SUPABASE
   INÍCIO
   ========================================================= */

async function finalizarPedidoLigfood() {
  const banco = obterBancoLigfood();

  if (!banco) {
    alert("Não foi possível conectar ao sistema.");
    return;
  }

  if (
    !window.carrinhoLigfood ||
    window.carrinhoLigfood.length === 0
  ) {
    alert("Seu carrinho está vazio.");
    return;
  }

  // Conferir a pausa no banco antes de iniciar o checkout.
  const restauranteCarrinhoId = window.carrinhoLigfood[0]?.restaurante_id;
  const {data: restauranteCompra, error: erroRestauranteCompra} = await banco
    .from("restaurantes")
    .select("recebendo_pedidos")
    .eq("id",restauranteCarrinhoId)
    .maybeSingle();
  if (erroRestauranteCompra || !restauranteCompra) {
    alert("Não foi possível confirmar se o restaurante está recebendo pedidos. Tente novamente.");
    return;
  }
  if (restauranteCompra.recebendo_pedidos === false) {
    alert("Este restaurante pausou temporariamente o recebimento de novos pedidos. Seu carrinho foi mantido.");
    return;
  }

  // PRIMEIRO EXIGIR QUE O CLIENTE ENTRE OU CRIE UMA CONTA.
  // ASSIM A TELA DE CADASTRO ABRE ANTES DE PEDIR OS DADOS DA ENTREGA.
  // GARANTIR A INICIALIZAÇÃO DA CONTA DO CLIENTE NO MOMENTO DO CHECKOUT.
  if (
    !window.bancoClientesLigfood &&
    typeof window.iniciarClientesLigfood === "function"
  ) {
    try {
      window.iniciarClientesLigfood();
    } catch (erroInicializacaoCliente) {
      console.error("LIGFOOD: erro ao iniciar a conta do cliente:", erroInicializacaoCliente);
    }
  }

  const bancoAutenticadoCliente = window.bancoClientesLigfood;

  if (!bancoAutenticadoCliente) {
    if (typeof window.solicitarAcessoClienteLigfood === "function") {
      window.solicitarAcessoClienteLigfood();
    }
    alert("A conexão da conta do cliente não foi iniciada. A tela de acesso foi aberta; tente novamente.");
    return;
  }

  let sessaoAtual;
  try {
    const respostaSessao = await bancoAutenticadoCliente.auth.getSession();
    if (respostaSessao.error) throw respostaSessao.error;
    sessaoAtual = respostaSessao.data;
  } catch (erroSessaoAtual) {
    console.error("LIGFOOD: erro ao verificar a conta do cliente:", erroSessaoAtual);
    alert("Não foi possível verificar sua conta. Verifique sua conexão e tente novamente.");
    return;
  }

  if (!sessaoAtual?.session?.user) {
    if (typeof window.solicitarAcessoClienteLigfood === "function") {
      window.solicitarAcessoClienteLigfood();
    } else {
      alert("Para finalizar seu pedido, entre ou crie sua conta LIGFOOD.");
    }
    return;
  }

  // COM A CONTA CONECTADA, CONFERIR OS DADOS PARA ENTREGA.
  const campoNome = document.getElementById("clienteNome");
  const campoTelefone = document.getElementById("clienteTelefone");
  const campoRua = document.getElementById("clienteRua");
  const campoNumero = document.getElementById("clienteNumero");
  const campoBairro = document.getElementById("clienteBairro");
  const campoEnderecoIdPedido = document.getElementById("clienteEnderecoId");
  const campoPagamento = document.getElementById("clientePagamento");

  const nome = campoNome?.value.trim() || "";
  const telefone = campoTelefone?.value.trim() || "";
  const rua = campoRua?.value.trim() || "";
  const numero = campoNumero?.value.trim() || "";
  const bairro = campoBairro?.value.trim() || "";
  const enderecoIdValidado = campoEnderecoIdPedido?.value.trim() || "";
  const complemento = document.getElementById("clienteComplemento")?.value.trim() || "";
  window.ligfoodCepEnderecoCheckoutAtual = String(document.getElementById("clienteCep")?.value || "").trim();
  const pagamento = campoPagamento?.value || "";
  const observacoesDigitadas = document.getElementById("clienteObservacoes")?.value.trim() || "";

  // A finalização exige endereço salvo e taxa ativa cadastrada para o bairro.
  const avisoPagamento = document.getElementById("avisoPagamentoLigfood");
  if (!pagamento) {
    if (avisoPagamento) avisoPagamento.style.display = "block";
    const grupoPagamento = document.querySelector(".opcoes-pagamento-ligfood");
    if (grupoPagamento) {
      grupoPagamento.style.border = "1px solid #d92d20";
      grupoPagamento.style.borderRadius = "12px";
      grupoPagamento.style.padding = "4px";
      grupoPagamento.scrollIntoView({ behavior: "smooth", block: "center" });
      grupoPagamento.querySelector("button")?.focus();
    }
    return;
  }
  if (avisoPagamento) avisoPagamento.style.display = "none";
  if (!enderecoIdValidado || !window.ligfoodTarifaCheckoutAtual) {
    alert("Confirme o endereço e a taxa de entrega do bairro antes de finalizar o pedido.");
    document.getElementById("botao-validar-endereco-ligfood")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  const grupoPagamento = document.querySelector(".opcoes-pagamento-ligfood");
  if (grupoPagamento) {
    grupoPagamento.style.border = "";
    grupoPagamento.style.padding = "";
  }

  const precisaTroco = document.getElementById("clientePrecisaTroco")?.value === "sim";
  const campoValorRecebido = document.getElementById("clienteValorRecebido");
  const valorRecebido = Number(campoValorRecebido?.value || 0);
  const subtotalParaTroco = window.carrinhoLigfood.reduce(
    (soma, produto) => soma + Number(produto.preco || 0) * Number(produto.quantidade || 0),
    0
  );
  const cupomParaTroco = window.ligfoodCupomCheckoutValidado;
  const descontoParaTroco = cupomParaTroco &&
    Number(cupomParaTroco.subtotal) === Number(subtotalParaTroco) &&
    Number(cupomParaTroco.taxa_entrega) === Number(window.ligfoodTarifaCheckoutAtual?.taxaCliente || 0)
      ? Number(cupomParaTroco.desconto || 0) : 0;
  const totalParaTroco = Math.max(0, subtotalParaTroco +
    Number(window.ligfoodTarifaCheckoutAtual?.taxaCliente || 0) - descontoParaTroco);
  const avisoTroco = document.getElementById("avisoTrocoLigfood");

  if (pagamento === "Dinheiro" && precisaTroco &&
      (!campoValorRecebido?.value || !Number.isFinite(valorRecebido) || valorRecebido < totalParaTroco)) {
    if (avisoTroco) {
      avisoTroco.textContent = "Informe um valor igual ou maior que " + dinheiroLigfood(totalParaTroco) + " para calcular o troco.";
      avisoTroco.style.display = "block";
    }
    campoValorRecebido?.focus();
    campoValorRecebido?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  const valorTrocoCalculado = pagamento === "Dinheiro" && precisaTroco
    ? valorRecebido - totalParaTroco
    : 0;
  const observacoes = [
    observacoesDigitadas,
    pagamento === "Dinheiro" && precisaTroco
      ? "Troco: cliente pagará com " + dinheiroLigfood(valorRecebido) +
        "; troco calculado: " + dinheiroLigfood(valorTrocoCalculado)
      : ""
  ].filter(Boolean).join(" | ");

  const camposFaltando = [];
  if (!nome) camposFaltando.push("nome completo");
  if (!telefone) camposFaltando.push("telefone");
  if (!rua) camposFaltando.push("rua ou avenida");
  if (!numero) camposFaltando.push("número");
  if (!bairro) camposFaltando.push("bairro");

  if (camposFaltando.length > 0) {
    alert(
      "Sua conta está conectada. Antes de enviar o pedido, preencha estes campos:\\n\\n• " +
      camposFaltando.join("\\n• ")
    );

    const primeiroCampo = [
      campoNome, campoTelefone, campoRua,
      campoNumero, campoBairro, campoPagamento
    ].find(campo => campo && !campo.value.trim());

    if (primeiroCampo) {
      primeiroCampo.focus();
      primeiroCampo.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return;
  }

  // IDENTIFICAR RESTAURANTE
  const restauranteId = window.carrinhoLigfood[0].restaurante_id;

  if (!restauranteId) {
    alert("Não foi possível identificar o restaurante do pedido.");
    return;
  }

  // MONTAR ENDEREÇO DE ENTREGA
  const endereco = [
    "Rua: " + rua,
    "Nº " + numero,
    "Bairro: " + bairro,
    window.ligfoodCepEnderecoCheckoutAtual ? "CEP: " + window.ligfoodCepEnderecoCheckoutAtual : "",
    complemento ? "Complemento: " + complemento : "",
    "Cidade: Guarulhos",
    "Estado: SP",
    "País: Brasil"
  ].filter(Boolean).join(" | ");

  // ENVIAR SOMENTE ID E QUANTIDADE DOS PRODUTOS
  // O SUPABASE BUSCARÁ OS NOMES E PREÇOS VERDADEIROS
  const itens = window.carrinhoLigfood.map(produto => ({
    produto_id: produto.id,
    quantidade: Number(produto.quantidade),
    opcoes: (produto.opcoes || []).map(opcao => ({
      opcao_id: Number(opcao.opcao_id),
      quantidade: Number(opcao.quantidade || 1)
    }))
  }));

  // GERAR UM CÓDIGO PRIVADO PARA O CLIENTE ACOMPANHAR ESTE PEDIDO
  const codigoAcompanhamento = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : (() => {
        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
        return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" +
          hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
      })();

  // CONFERIR O CUPOM APLICADO E GARANTIR QUE A PRÉVIA CORRESPONDE AO CARRINHO ATUAL.
  const codigoCupomDigitado = document.getElementById("clienteCupom")?.value.trim().toUpperCase() || "";
  const cupomValidadoCheckout = window.ligfoodCupomCheckoutValidado;
  const subtotalConferido = window.carrinhoLigfood.reduce(
    (soma, produto) => soma + Number(produto.preco || 0) * Number(produto.quantidade || 0), 0
  );
  const taxaConferida = Number(window.ligfoodTarifaCheckoutAtual?.taxaCliente || 0);
  if (codigoCupomDigitado && (
    !cupomValidadoCheckout ||
    cupomValidadoCheckout.codigo !== codigoCupomDigitado ||
    Number(cupomValidadoCheckout.restaurante_id) !== Number(restauranteId) ||
    Math.abs(Number(cupomValidadoCheckout.subtotal) - subtotalConferido) > 0.009 ||
    Math.abs(Number(cupomValidadoCheckout.taxa_entrega) - taxaConferida) > 0.009
  )) {
    alert("O cupom ainda não foi conferido para os valores atuais. Toque em APLICAR CUPOM novamente.");
    document.getElementById("clienteCupom")?.scrollIntoView({behavior:"smooth",block:"center"});
    return;
  }

  // CONFERIR A ROTA REAL DE MOTO NO SERVIDOR ANTES DE CONFIRMAR O PEDIDO.
  // A função valida a sessão, o endereço do próprio cliente, a localização do restaurante,
  // o limite configurado pelo Master e a tarifa ativa do bairro. Não usa linha reta nem polígonos.
  window.ligfoodCotacaoEntregaAtual = null;
  try {
    const restauranteParaCotacao = Number(restauranteId);
    const { data: cotacaoEntrega, error: erroCotacaoEntrega } =
      await bancoAutenticadoCliente.functions.invoke("ligfood-calcular-entrega", {
        body: {
          restaurante_id: restauranteParaCotacao,
          endereco_id: Number(enderecoIdValidado)
        }
      });

    if (erroCotacaoEntrega) {
      let mensagemCotacao = erroCotacaoEntrega.message || "Não foi possível calcular a rota de entrega.";
      try {
        const detalheCotacao = await erroCotacaoEntrega.context?.clone?.().json?.();
        if (detalheCotacao?.error) mensagemCotacao = detalheCotacao.error;
      } catch (_) {}
      throw new Error(mensagemCotacao);
    }

    if (!cotacaoEntrega?.success || !cotacaoEntrega?.cotacao_id) {
      throw new Error(cotacaoEntrega?.error || "Não foi possível confirmar a cobertura deste endereço.");
    }

    const distanciaCotacao = Number(cotacaoEntrega.distancia_km);
    const limiteCotacao = Number(cotacaoEntrega.limite_rota_km);
    const taxaCotacao = Number(cotacaoEntrega.taxa_cliente);
    const repasseCotacao = Number(cotacaoEntrega.valor_entregador);

    if (!Number.isFinite(distanciaCotacao) || distanciaCotacao <= 0 ||
        !Number.isFinite(limiteCotacao) || limiteCotacao <= 0 ||
        !Number.isFinite(taxaCotacao) || taxaCotacao < 0 ||
        !Number.isFinite(repasseCotacao) || repasseCotacao < 0 ||
        normalizarCategoriaLigfood(cotacaoEntrega.bairro) !== normalizarCategoriaLigfood(bairro)) {
      throw new Error("A rota ou a tarifa retornada não corresponde ao endereço selecionado. Confira o bairro e tente novamente.");
    }

    // A cotação do servidor deve confirmar o mesmo valor que o cliente já viu no checkout.
    // Se o Master alterou a tarifa durante a compra, exigimos atualização antes de prosseguir.
    if (Math.abs(taxaCotacao - Number(window.ligfoodTarifaCheckoutAtual?.taxaCliente || 0)) > 0.009) {
      window.ligfoodTarifaCheckoutAtual = {
        bairro: cotacaoEntrega.bairro,
        taxaCliente: taxaCotacao,
        valorEntregador: repasseCotacao,
        restauranteId: String(restauranteParaCotacao)
      };
      alert("A taxa de entrega foi atualizada pelo Master. Confira o novo valor e aplique o cupom novamente, se estiver usando.");
      return;
    }

    window.ligfoodTarifaCheckoutAtual = {
      bairro: cotacaoEntrega.bairro,
      taxaCliente: taxaCotacao,
      valorEntregador: repasseCotacao,
      restauranteId: String(restauranteParaCotacao)
    };
    window.ligfoodCotacaoEntregaAtual = {
      id: cotacaoEntrega.cotacao_id,
      distanciaKm: distanciaCotacao,
      limiteKm: limiteCotacao,
      bairro: cotacaoEntrega.bairro
    };
  } catch (erroCotacaoEntrega) {
    console.error("LIGFOOD: validação da rota de entrega:", erroCotacaoEntrega);
    alert(erroCotacaoEntrega.message || "Não foi possível confirmar a rota. O pedido não foi enviado.");
    return;
  }

  // CONFERÊNCIA FINAL: o cliente vê os produtos, endereço, pagamento e valores antes de qualquer gravação do pedido.
  const linhasConferencia = window.carrinhoLigfood.map(produto => {
    const qtd = Math.max(1, Number(produto.quantidade || 1));
    const opcoes = Array.isArray(produto.opcoes) && produto.opcoes.length
      ? " (" + produto.opcoes.map(opcao => opcao.grupo + ": " + opcao.nome).join(", ") + ")" : "";
    return qtd + "x " + (produto.nome || "Produto") + opcoes + " — " +
      dinheiroLigfood(Number(produto.preco || 0) * qtd);
  });
  const descontoConferido = cupomValidadoCheckout && codigoCupomDigitado
    ? Number(cupomValidadoCheckout.desconto || 0) : 0;
  const totalConferido = Math.max(0, subtotalConferido + taxaConferida - descontoConferido);
  // JANELA DE CONFERÊNCIA PERSONALIZADA LIGFOOD (SUBSTITUI O ALERTA PADRÃO DO NAVEGADOR).
  // Nenhum pedido é gravado até o cliente tocar em CONFIRMAR PEDIDO.
  const confirmarPedidoLigfood = await new Promise(resolve => {
    const fundo = document.createElement("div");
    fundo.setAttribute("role", "presentation");
    fundo.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(5,28,16,.76);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;font-family:Arial,sans-serif;";
    const caixa = document.createElement("section");
    caixa.setAttribute("role", "dialog");
    caixa.setAttribute("aria-modal", "true");
    caixa.setAttribute("aria-labelledby", "ligfood-confirmar-titulo");
    caixa.style.cssText = "width:100%;max-width:440px;max-height:92vh;overflow:auto;background:#fff;border-radius:20px;box-shadow:0 18px 55px rgba(0,0,0,.32);padding:0;box-sizing:border-box;color:#183326;";
    const topo = document.createElement("div");
    topo.style.cssText = "padding:20px 20px 16px;background:#075329;border-radius:20px 20px 0 0;color:#fff;";
    const marca = document.createElement("div");
    marca.textContent = "LIGFOOD";
    marca.style.cssText = "font-size:13px;font-weight:800;letter-spacing:2px;color:#ffb04a;margin-bottom:8px;";
    const titulo = document.createElement("h2");
    titulo.id = "ligfood-confirmar-titulo";
    titulo.textContent = "Confirme seu pedido";
    titulo.style.cssText = "margin:0;font-size:23px;line-height:1.2;color:#fff;";
    const subtitulo = document.createElement("p");
    subtitulo.textContent = "Confira os dados e os valores antes de continuar.";
    subtitulo.style.cssText = "margin:7px 0 0;font-size:13px;line-height:1.4;color:#e4f3e9;";
    topo.append(marca, titulo, subtitulo);
    const conteudo = document.createElement("div");
    conteudo.style.cssText = "padding:18px 20px 20px;";
    const secao = rotulo => {
      const bloco = document.createElement("div");
      bloco.style.cssText = "padding:12px 0;border-bottom:1px solid #e8eee9;";
      const h = document.createElement("h3");
      h.textContent = rotulo;
      h.style.cssText = "margin:0 0 9px;font-size:13px;letter-spacing:.5px;text-transform:uppercase;color:#176b39;";
      bloco.appendChild(h);
      return bloco;
    };
    const produtos = secao("Produtos");
    linhasConferencia.forEach(linha => {
      const p = document.createElement("p");
      p.textContent = linha;
      p.style.cssText = "margin:5px 0;font-size:14px;line-height:1.4;color:#263b2e;overflow-wrap:anywhere;";
      produtos.appendChild(p);
    });
    const valores = secao("Resumo dos valores");
    const linhaValor = (rotulo, valor, destaque = false) => {
      const linha = document.createElement("div");
      linha.style.cssText = "display:flex;justify-content:space-between;gap:12px;margin:8px 0;font-size:" + (destaque ? "17px" : "14px") + ";font-weight:" + (destaque ? "800" : "500") + ";color:" + (destaque ? "#075329" : "#35483b") + ";";
      const nomeLinha = document.createElement("span");
      nomeLinha.textContent = rotulo;
      const valorLinha = document.createElement("strong");
      valorLinha.textContent = valor;
      valorLinha.style.cssText = "white-space:nowrap;";
      linha.append(nomeLinha, valorLinha);
      valores.appendChild(linha);
    };
    linhaValor("Subtotal", dinheiroLigfood(subtotalConferido));
    linhaValor("Entrega", dinheiroLigfood(taxaConferida));
    if (descontoConferido > 0) linhaValor("Desconto" + (codigoCupomDigitado ? " (" + codigoCupomDigitado + ")" : ""), "−" + dinheiroLigfood(descontoConferido));
    linhaValor("TOTAL A PAGAR", dinheiroLigfood(totalConferido), true);
    const entrega = secao("Dados da entrega");
    const cotacaoResumo = window.ligfoodCotacaoEntregaAtual;
    const dadosEntregaConferencia = [nome, telefone, endereco];
    if (cotacaoResumo) {
      dadosEntregaConferencia.push(
        "Percurso real de moto: " +
        Number(cotacaoResumo.distanciaKm).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) +
        " km (limite do Master: " +
        Number(cotacaoResumo.limiteKm).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) +
        " km)"
      );
    }
    dadosEntregaConferencia.forEach(dado => {
      const p = document.createElement("p");
      p.textContent = dado;
      p.style.cssText = "margin:5px 0;font-size:14px;line-height:1.4;color:#263b2e;overflow-wrap:anywhere;";
      entrega.appendChild(p);
    });
    const forma = secao("Pagamento");
    const pagamentoTexto = document.createElement("p");
    pagamentoTexto.textContent = pagamento;
    pagamentoTexto.style.cssText = "margin:0;font-size:15px;font-weight:700;color:#263b2e;";
    forma.appendChild(pagamentoTexto);
    const aviso = document.createElement("p");
    aviso.textContent = "Toque em CONFIRMAR PEDIDO somente se todos os dados estiverem corretos.";
    aviso.style.cssText = "margin:15px 0 14px;font-size:12px;line-height:1.45;color:#65766a;text-align:center;";
    const acoes = document.createElement("div");
    acoes.style.cssText = "display:flex;flex-direction:column;gap:9px;";
    const voltar = document.createElement("button");
    voltar.type = "button";
    voltar.textContent = "VOLTAR E CORRIGIR";
    voltar.style.cssText = "width:100%;min-height:46px;border:1px solid #168a45;border-radius:11px;background:#fff;color:#176b39;font-size:14px;font-weight:800;";
    const confirmar = document.createElement("button");
    confirmar.type = "button";
    confirmar.textContent = "CONFIRMAR PEDIDO";
    confirmar.style.cssText = "width:100%;min-height:50px;border:0;border-radius:11px;background:#168a45;color:#fff;font-size:15px;font-weight:800;box-shadow:0 4px 10px rgba(22,138,69,.2);";
    const teclaEsc = evento => {
      if (evento.key === "Escape") finalizar(false);
    };
    const finalizar = valor => {
      fundo.remove();
      document.removeEventListener("keydown", teclaEsc);
      resolve(valor);
    };
    voltar.addEventListener("click", () => finalizar(false));
    confirmar.addEventListener("click", () => finalizar(true));
    fundo.addEventListener("click", evento => {
      if (evento.target === fundo) finalizar(false);
    });
    document.addEventListener("keydown", teclaEsc);
    acoes.append(voltar, confirmar);
    conteudo.append(produtos, valores, entrega, forma, aviso, acoes);
    caixa.append(topo, conteudo);
    fundo.appendChild(caixa);
    document.body.appendChild(fundo);
    confirmar.focus();
  });
  if (!confirmarPedidoLigfood) return;

  // SALVAR/ATUALIZAR SOMENTE OS DADOS PESSOAIS. O ENDEREÇO INFORMADO AQUI É DESTE PEDIDO E NÃO SOBRESCREVE O ENDEREÇO PRINCIPAL DO PERFIL.
  let clienteId = null;

  try {
    if (typeof window.salvarCadastroClienteLigfood !== "function") {
      throw new Error("O módulo de contas de clientes não foi carregado.");
    }

    clienteId = await window.salvarCadastroClienteLigfood({
      nome,
      telefone
    });
  } catch (erroCadastro) {
    console.error("LIGFOOD: não foi possível salvar o perfil:", erroCadastro);
    alert(erroCadastro.message || "Entre na sua conta para finalizar o pedido.");
    return;
  }

  // COPIAR AS COORDENADAS DO ENDEREÇO VALIDADO PARA O PEDIDO.
  // Isso cria um snapshot: alterações futuras no endereço salvo não mudam entregas já feitas.
  const { data: localizacaoEntrega, error: erroLocalizacaoEntrega } = await bancoAutenticadoCliente
    .from("cliente_enderecos")
    .select("latitude,longitude")
    .eq("id", Number(enderecoIdValidado))
    .maybeSingle();
  if (erroLocalizacaoEntrega || !localizacaoEntrega) {
    console.error("LIGFOOD: não foi possível recuperar o ponto confirmado do endereço:", erroLocalizacaoEntrega);
    alert("Não conseguimos confirmar o ponto de entrega salvo. Selecione novamente seu endereço antes de finalizar.");
    return;
  }
  const latitudeEntrega = Number(localizacaoEntrega.latitude);
  const longitudeEntrega = Number(localizacaoEntrega.longitude);
  if (!Number.isFinite(latitudeEntrega) || !Number.isFinite(longitudeEntrega)) {
    alert("Este endereço ainda não possui um ponto de entrega confirmado no mapa. Selecione ou confirme o endereço novamente.");
    return;
  }

  // MONTAR PEDIDO
  // OS VALORES FINANCEIROS SERÃO RECALCULADOS NO SUPABASE
  if (!window.ligfoodCotacaoEntregaAtual?.id) {
    alert("A rota de entrega ainda não foi confirmada. Confira o endereço e calcule novamente.");
    return;
  }
  const pedido = {
    codigo_acompanhamento: codigoAcompanhamento,
    cliente_id: clienteId,
    restaurante_id: restauranteId,
    nome_cliente: nome,
    telefone_cliente: telefone,
    endereco_entrega: endereco,
    endereco_id: enderecoIdValidado ? Number(enderecoIdValidado) : null,
    latitude_entrega: latitudeEntrega,
    longitude_entrega: longitudeEntrega,
    cotacao_entrega_id: window.ligfoodCotacaoEntregaAtual?.id || null,
    itens: itens,
    cupom_codigo: codigoCupomDigitado ? cupomValidadoCheckout.codigo : null,
    subtotal: 0,
    taxa_entrega: 0,
    desconto: 0,
    total: 0,
    forma_pagamento: pagamento,
    observacoes: observacoes || "",
    status: "pending"
  };

  // EVITAR ENVIO DUPLICADO
  const botao = document.querySelector(".botao-finalizar-pedido");

  if (botao && botao.disabled) {
    return;
  }

  if (botao) {
    botao.disabled = true;
    botao.textContent = "ENVIANDO PEDIDO...";
  }

  try {
    // O GATILHO DO SUPABASE VALIDARÁ OS PRODUTOS
    // E RECALCULARÁ TODOS OS VALORES
    // USAR A SESSÃO AUTENTICADA DO CLIENTE PARA RESPEITAR A POLÍTICA DE ACESSO.
    const { error } = await bancoAutenticadoCliente
      .from("pedidos")
      .insert([pedido]);

    if (error) {
      throw error;
    }

    // Recuperar, sem bloquear a confirmação, os valores finais recalculados pelo Supabase.
    // Se a política de leitura não permitir, o pedido continua confirmado normalmente.
    let resumoPedidoConfirmado = null;
    try {
      const { data: pedidoLido, error: erroLeituraPedido } = await bancoAutenticadoCliente
        .from("pedidos")
        .select("id,codigo_acompanhamento,subtotal,taxa_entrega,desconto,total")
        .eq("codigo_acompanhamento", codigoAcompanhamento)
        .maybeSingle();
      if (!erroLeituraPedido && pedidoLido) resumoPedidoConfirmado = pedidoLido;
    } catch (erroLeituraPedido) {
      console.warn("LIGFOOD: pedido enviado; não foi possível carregar o resumo final.", erroLeituraPedido);
    }

    // JANELA PERSONALIZADA LIGFOOD APÓS O ENVIO DO PEDIDO.
    // Mantém o acompanhamento e a confirmação do cupom sem usar confirm() do navegador.
    const acompanharAgora = await new Promise(resolve => {
      const fundo = document.createElement("div");
      fundo.setAttribute("role", "presentation");
      fundo.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(7,35,20,.68);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;";
      const caixa = document.createElement("section");
      caixa.setAttribute("role", "dialog");
      caixa.setAttribute("aria-modal", "true");
      caixa.style.cssText = "width:100%;max-width:390px;background:#fff;border-radius:22px;padding:26px 22px 20px;box-sizing:border-box;text-align:center;box-shadow:0 18px 55px rgba(0,0,0,.28);font-family:Arial,sans-serif;";
      const icone = document.createElement("div");
      icone.textContent = "✓";
      icone.style.cssText = "width:64px;height:64px;margin:0 auto 14px;border-radius:50%;background:#e8f6ed;color:#168a45;font-size:42px;font-weight:700;line-height:64px;";
      const titulo = document.createElement("h2");
      titulo.textContent = "Pedido enviado com sucesso!";
      titulo.style.cssText = "margin:0 0 10px;color:#075329;font-size:23px;line-height:1.2;";
      const mensagem = document.createElement("p");
      mensagem.textContent = pedido.cupom_codigo
        ? "Seu pedido já foi encaminhado ao restaurante. Seu cupom foi validado novamente no envio e o desconto foi registrado. Quer acompanhar seu pedido agora?"
        : "Seu pedido já foi encaminhado ao restaurante. Agora você pode acompanhar cada etapa da entrega.";
      mensagem.style.cssText = "margin:0 0 16px;color:#52645a;font-size:15px;line-height:1.55;";

      const resumo = document.createElement("div");
      resumo.style.cssText = "margin:0 0 20px;padding:14px;text-align:left;border:1px solid #dcebe0;border-radius:14px;background:#f6fbf7;";
      const identificacao = document.createElement("p");
      identificacao.textContent = resumoPedidoConfirmado?.id
        ? "Pedido nº " + resumoPedidoConfirmado.id
        : "Código de acompanhamento: " + codigoAcompanhamento;
      identificacao.style.cssText = "margin:0 0 8px;color:#075329;font-size:14px;font-weight:800;overflow-wrap:anywhere;";
      resumo.appendChild(identificacao);

      const enderecoResumo = document.createElement("p");
      enderecoResumo.textContent = "Entrega: " + endereco;
      enderecoResumo.style.cssText = "margin:0 0 8px;color:#405348;font-size:12px;line-height:1.45;overflow-wrap:anywhere;";
      resumo.appendChild(enderecoResumo);

      const totalFinal = Number(resumoPedidoConfirmado?.total);
      if (resumoPedidoConfirmado && Number.isFinite(totalFinal) && totalFinal >= 0) {
        const valorFinal = document.createElement("p");
        valorFinal.textContent = "Total confirmado: " + dinheiroLigfood(totalFinal);
        valorFinal.style.cssText = "margin:0;color:#075329;font-size:17px;font-weight:800;";
        resumo.appendChild(valorFinal);
      } else {
        const avisoValor = document.createElement("p");
        avisoValor.textContent = "O resumo financeiro final pode ser consultado no acompanhamento do pedido.";
        avisoValor.style.cssText = "margin:0;color:#52645a;font-size:12px;line-height:1.4;";
        resumo.appendChild(avisoValor);
      }

      const acompanhar = document.createElement("button");
      acompanhar.type = "button";
      acompanhar.textContent = "ACOMPANHAR MEU PEDIDO";
      acompanhar.style.cssText = "width:100%;border:0;border-radius:12px;padding:15px 12px;background:#168a45;color:#fff;font-size:14px;font-weight:700;letter-spacing:.2px;cursor:pointer;";
      const continuar = document.createElement("button");
      continuar.type = "button";
      continuar.textContent = "CONTINUAR COMPRANDO";
      continuar.style.cssText = "width:100%;border:0;background:transparent;color:#096b35;font-size:13px;font-weight:700;padding:15px 8px 5px;cursor:pointer;";
      const fechar = resultado => { fundo.remove(); resolve(resultado); };
      acompanhar.addEventListener("click", () => fechar(true));
      continuar.addEventListener("click", () => fechar(false));
      fundo.addEventListener("click", evento => { if (evento.target === fundo) fechar(false); });
      caixa.append(icone, titulo, mensagem, resumo, acompanhar, continuar);
      fundo.appendChild(caixa);
      document.body.appendChild(fundo);
      acompanhar.focus();
    });
    if (acompanharAgora) {
      window.location.href = "acompanhar.html?v=3";
    }

    // O pedido foi confirmado: encerrar o endereço temporário desta compra.
    if (typeof window.ligfoodLimparEnderecoEntradaPendente === "function") {
      window.ligfoodLimparEnderecoEntradaPendente();
    }

    // LIMPAR CARRINHO APÓS CONFIRMAÇÃO
    window.carrinhoLigfood = [];
    salvarCarrinhoLigfood();

    fecharCarrinhoLigfood();
    atualizarBarraCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao enviar pedido:", erro);

    const mensagemErro = String(erro?.message || "");
    if (mensagemErro.startsWith("CUPOM:")) {
      alert(mensagemErro.replace(/^CUPOM:\s*/, ""));
    } else {
      alert(
        "Não foi possível enviar o pedido. Verifique sua conexão e tente novamente."
      );
    }

    // LIBERAR BOTÃO PARA NOVA TENTATIVA
    if (botao) {
      botao.disabled = false;
      botao.textContent = "FINALIZAR PEDIDO";
    }
  }
}
/* =========================================================
   LIGFOOD — FINALIZAÇÃO SEGURA DO PEDIDO
   FIM
   ========================================================= */


/* =========================================================
   BLOCO 7 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 8 — CARREGAR RESTAURANTES E PRODUTOS
   INÍCIO
   ========================================================= */

// VERIFICAR SE O RESTAURANTE ESTÁ DENTRO DO HORÁRIO
function verificarFuncionamentoRestauranteLigfood(restaurante) {
  const diasSemana=["domingo","segunda","terca","quarta","quinta","sexta","sabado"];
  const partes=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
  const obter=tipo=>partes.find(p=>p.type===tipo)?.value||"";
  const mapaDia={Sun:"domingo",Mon:"segunda",Tue:"terca",Wed:"quarta",Thu:"quinta",Fri:"sexta",Sat:"sabado"};
  const diaHoje=mapaDia[obter("weekday")],indice=diasSemana.indexOf(diaHoje),diaAnterior=diasSemana[(indice+6)%7];
  const dias=Array.isArray(restaurante.dias_funcionamento)?restaurante.dias_funcionamento:[];
  const abertura=(restaurante.horario_abertura||"").slice(0,5),fechamento=(restaurante.horario_fechamento||"").slice(0,5);
  if(!abertura||!fechamento||abertura===fechamento||!dias.length)return {aberto:false,mensagem:"HORÁRIO NÃO CADASTRADO"};
  const horarioAtual=obter("hour")+":"+obter("minute");
  if(abertura<fechamento){const aberto=dias.includes(diaHoje)&&horarioAtual>=abertura&&horarioAtual<fechamento;return {aberto,mensagem:aberto?"ABERTO":"FECHADO"};}
  const abertoHoje=dias.includes(diaHoje)&&horarioAtual>=abertura,abertoOntem=dias.includes(diaAnterior)&&horarioAtual<fechamento,aberto=abertoHoje||abertoOntem;
  return {aberto,mensagem:aberto?"ABERTO":"FECHADO"};
}


// ATUALIZAR STATUS DOS CARTÕES SEM RECARREGAR A PÁGINA
function iniciarAtualizacaoStatusRestaurantesLigfood() {
  if (window.intervaloStatusRestaurantesLigfood) return;

  window.intervaloStatusRestaurantesLigfood = setInterval(() => {
    document.querySelectorAll(".cartao-restaurante").forEach(cartao => {
      if (typeof cartao._atualizarStatusLigfood === "function") {
        cartao._atualizarStatusLigfood();
      }
    });
  }, 60000);
}


function renderizarVitrineOfertasLigfood(ofertas) {
  const secao = document.getElementById("secao-ofertas-especiais-ligfood");
  if (!secao) return;

  secao.innerHTML = "";
  if (!ofertas || !ofertas.length) {
    secao.hidden = true;
    return;
  }

  // Alterna os restaurantes para evitar que uma única loja domine a vitrine.
  const grupos = new Map();
  ofertas.forEach(item => {
    const chave = String(item.restaurante.id);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(item);
  });
  const equilibradas = [];
  const filas = Array.from(grupos.values());
  let indice = 0;
  while (filas.some(fila => fila.length)) {
    filas.forEach(fila => {
      if (fila.length) equilibradas.push(fila.shift());
    });
    indice++;
  }

  secao.hidden = false;
  secao.appendChild(criarElementoLigfood("div", "cabecalho-ofertas-ligfood"));
  const cabecalho = secao.querySelector(".cabecalho-ofertas-ligfood");
  cabecalho.appendChild(criarElementoLigfood("h2", "titulo-ofertas-especiais-ligfood", "🔥 Ofertas especiais LIGFOOD"));
  cabecalho.appendChild(criarElementoLigfood("p", "subtitulo-ofertas-especiais-ligfood", "Boas oportunidades dos nossos restaurantes parceiros."));
  const linkTodas = criarElementoLigfood("a", "link-todas-ofertas-ligfood", "Ver todas as ofertas →");
  linkTodas.href = "ofertas.html";
  cabecalho.appendChild(linkTodas);

  const grade = criarElementoLigfood("div", "grade-ofertas-especiais-ligfood");
  secao.appendChild(grade);
  const botaoMais = criarElementoLigfood("button", "botao-ver-mais-ofertas-ligfood", "CARREGAR MAIS OFERTAS");
  botaoMais.type = "button";
  secao.appendChild(botaoMais);

  let exibidas = 0;
  const adicionarLote = () => {
    const lote = equilibradas.slice(exibidas, exibidas + 6);
    lote.forEach(({ produto, oferta, restaurante }) => {
      const item = criarElementoLigfood("article", "card-oferta-especial-ligfood");
      if (produto.imagem_url) item.appendChild(criarImagemLigfood(produto.imagem_url, produto.nome, "produto"));
      item.appendChild(criarElementoLigfood("small", "oferta-restaurante-nome", restaurante.nome || "Restaurante parceiro"));
      item.appendChild(criarElementoLigfood("h3", "oferta-produto-nome", produto.nome || "Produto"));
      const percentual = oferta.precoNormal > 0
        ? Math.round(((oferta.precoNormal - oferta.precoApp) / oferta.precoNormal) * 100)
        : 0;
      item.appendChild(criarElementoLigfood("span", "oferta-selo-percentual-home", percentual > 0 ? percentual + "% OFF" : "OFERTA"));
      item.appendChild(criarElementoLigfood("s", "oferta-preco-antigo", dinheiroLigfood(oferta.precoNormal)));
      item.appendChild(criarElementoLigfood("strong", "oferta-preco-atual", dinheiroLigfood(oferta.precoApp)));
      const limite = produto.promocao_limite_unidades == null ? null : Number(produto.promocao_limite_unidades);
      const vendidas = Number(produto.promocao_unidades_vendidas || 0);
      const restantes = limite == null ? null : Math.max(0, limite - vendidas);
      if (restantes !== null && restantes > 0 && (restantes <= 5 || restantes <= Math.max(1, Math.ceil(limite * 0.2)))) {
        item.appendChild(criarElementoLigfood("small", "oferta-urgencia-home", restantes === 1 ? "Última unidade!" : "Últimas " + restantes + " unidades!"));
      }
      if (produto.promocao_fim) {
        item.appendChild(criarElementoLigfood("small", "oferta-validade-home", "Válida até " + new Date(produto.promocao_fim).toLocaleDateString("pt-BR")));
      }
      const botao = criarElementoLigfood("button", "botao-principal botao-oferta-especial", "VER OFERTA");
      botao.type = "button";
      botao.addEventListener("click", () => {
        const situacao = verificarFuncionamentoRestauranteLigfood(restaurante);
        if (!situacao.aberto || restaurante.recebendo_pedidos === false) {
          alert("Este restaurante não está recebendo pedidos neste momento.");
          return;
        }
        abrirPersonalizacaoProdutoLigfood(produtoComPrecoPromocionalLigfood(produto), restaurante);
      });
      item.appendChild(botao);
      grade.appendChild(item);
      window.registrarVisualizacaoOfertaLigfood?.(item,produto);
    });
    exibidas += lote.length;
    botaoMais.hidden = exibidas >= equilibradas.length;
  };
  botaoMais.addEventListener("click", adicionarLote);
  adicionarLote();
}

function produtoComPrecoPromocionalLigfood(produto) {
  const oferta = obterOfertaAtivaLigfood(produto);
  return oferta
    ? {
        ...produto,
        preco_app: oferta.precoApp,
        preco: oferta.precoFisico,
        promocao_cliente_limitada: true
      }
    : produto;
}

let promessaCarregamentoVitrineLigfood = null;

async function carregarRestaurantesInternoLigfood() {
  const lista = document.getElementById("listaRestaurantes");
  const banco = obterBancoLigfood();

  if (!lista) return;

  // A vitrine pública só consulta lojas depois da confirmação da prévia de entrega.
  if (!window.ligfoodEnderecoConfirmado) {
    lista.textContent = "Informe seu endereço para ver os restaurantes que entregam na sua região.";
    return;
  }

  if (!banco) {
    lista.textContent = "Conexão com o sistema indisponível.";
    return;
  }

  lista.innerHTML = "<p>Carregando restaurantes...</p>";

  try {
    const consultaRestaurantes = banco
      .from("restaurantes")
      .select("id,nome,categoria,descricao,capa_url,imagem_url,logo_url,horario_abertura,horario_fechamento,dias_funcionamento,recebendo_pedidos,tempo_preparo_minimo_minutos,tempo_preparo_maximo_minutos,ordem_exibicao")
      .eq("ativo", true)
      .order("ordem_exibicao", { ascending: true })
      .order("nome", { ascending: true });

    const resultadoRestaurantes = await Promise.race([
      consultaRestaurantes,
      new Promise((_, reject) => setTimeout(
        () => reject(new Error("Tempo limite ao consultar restaurantes.")),
        10000
      ))
    ]);
    let { data: restaurantes, error } = resultadoRestaurantes;

    if (error) throw error;

    const idsPermitidos = new Set(
      (window.ligfoodPreviaRestaurantesDisponiveis || []).map(item =>
        String(typeof item === "object" ? item.restaurante_id : item)
      )
    );
    restaurantes = (restaurantes || []).filter(restaurante =>
      idsPermitidos.has(String(restaurante.id))
    );

    lista.innerHTML = "";
    lista.classList.add("grade-cartoes");

    if (!restaurantes || restaurantes.length === 0) {
      document.getElementById("secao-ofertas-especiais-ligfood")?.setAttribute("hidden", "");
      lista.appendChild(criarElementoLigfood(
        "p",
        "mensagem-sem-restaurantes",
        "Nenhum restaurante disponível no momento."
      ));
      return;
    }

    // Uma única consulta de produtos atende todos os restaurantes ativos.
    // Isso evita repetir a mesma consulta individualmente para cada loja.
    const idsRestaurantesAtivos = restaurantes.map(restaurante => restaurante.id);
    const consultaTodosProdutos = banco
      .from("produtos")
      .select("id,restaurante_id,categoria,categoria_id,descricao,imagem_url,nome,preco_app")
      .in("restaurante_id", idsRestaurantesAtivos)
      .eq("ativo", true)
      .order("nome");

    // A vitrine não fica presa se a consulta do cardápio demorar.
    const resultadoTodosProdutos = await Promise.race([
      consultaTodosProdutos,
      new Promise(resolve => setTimeout(() => {
        console.warn("LIGFOOD: consulta de produtos excedeu 6 segundos; exibindo lojas sem produtos temporariamente.");
        resolve({ data: [], error: null });
      }, 6000))
    ]);
    const { data: todosProdutos, error: erroTodosProdutos } = resultadoTodosProdutos;

    if (erroTodosProdutos) {
      console.error("LIGFOOD: falha ao carregar produtos; exibindo os restaurantes:", erroTodosProdutos);
    }

    const produtosPorRestaurante = new Map();
    (todosProdutos || []).forEach(produto => {
      const chave = String(produto.restaurante_id);
      if (!produtosPorRestaurante.has(chave)) produtosPorRestaurante.set(chave, []);
      produtosPorRestaurante.get(chave).push(produto);
    });

    const ofertasDestaque = [];
    restaurantes.forEach(restaurante => {
      (produtosPorRestaurante.get(String(restaurante.id)) || []).forEach(produto => {
        const oferta = obterOfertaAtivaLigfood(produto);
        if (oferta) ofertasDestaque.push({ produto, oferta, restaurante });
      });
    });
    renderizarVitrineOfertasLigfood(ofertasDestaque);

    // Consultas auxiliares não podem bloquear a exibição da vitrine.
    // Se avaliações/categorias demorarem ou falharem, os cartões aparecem
    // normalmente com os dados básicos e sem avaliações/categorias extras.
    const consultasAuxiliares = Promise.all(
      restaurantes.map(async restaurante => {
        const [respostaAvaliacoes, respostaCategorias] = await Promise.all([
          banco.rpc("ligfood_listar_avaliacoes_publicas", {
            p_restaurante_id: restaurante.id
          }),
          banco
            .from("ligfood_categorias")
            .select("id,nome,ordem")
            .eq("restaurante_id", restaurante.id)
            .eq("ativo", true)
            .order("ordem", { ascending: true })
            .order("nome", { ascending: true })
        ]);

        return {
          id: String(restaurante.id),
          avaliacoes: respostaAvaliacoes.data || [],
          erroAvaliacoes: respostaAvaliacoes.error,
          categorias: respostaCategorias.data || [],
          erroCategorias: respostaCategorias.error
        };
      })
    ).catch(erro => {
      console.error("LIGFOOD: consultas auxiliares indisponíveis; exibindo vitrine sem esses dados:", erro);
      return [];
    });

    const dadosAuxiliaresRestaurantes = await Promise.race([
      consultasAuxiliares,
      new Promise(resolve => setTimeout(() => {
        console.warn("LIGFOOD: tempo limite das consultas auxiliares; exibindo vitrine sem avaliações/categorias.");
        resolve([]);
      }, 4000))
    ]);

    const dadosAuxiliaresPorRestaurante = new Map(
      dadosAuxiliaresRestaurantes.map(dados => [dados.id, dados])
    );

    for (const restaurante of restaurantes) {
      const produtosRestaurante = produtosPorRestaurante.get(String(restaurante.id)) || [];
      const dadosAuxiliares = dadosAuxiliaresPorRestaurante.get(String(restaurante.id));

      // Avaliações públicas por função segura: retorna somente o primeiro nome.
      const avaliacoesPublicas = dadosAuxiliares?.avaliacoes || [];
      if (dadosAuxiliares?.erroAvaliacoes) {
        console.error("Erro ao carregar avaliações públicas:", dadosAuxiliares.erroAvaliacoes);
      }
      const avaliacoesRestaurante = avaliacoesPublicas || [];
      const quantidadeAvaliacoes = avaliacoesRestaurante.length;
      const mediaAvaliacoes = quantidadeAvaliacoes
        ? avaliacoesRestaurante.reduce((soma, item) => soma + Number(item.nota || 0), 0) / quantidadeAvaliacoes
        : 0;

      const cartao = criarElementoLigfood(
        "article",
        "cartao-restaurante"
      );

      cartao.dataset.restaurante = restaurante.nome || "";
      cartao.dataset.restauranteId = String(restaurante.id);
      cartao.dataset.categoria = restaurante.categoria || "";
      cartao._produtosLigfood = produtosRestaurante;


      // =====================================================
      // CAPA DO RESTAURANTE — PARTE SUPERIOR DO CARTÃO
      // INÍCIO
      // =====================================================

      const capaUrl =
        restaurante.capa_url ||
        restaurante.imagem_url ||
        "";

      if (capaUrl) {
        const imagemCapa = criarImagemLigfood(
          capaUrl,
          "Capa de " + restaurante.nome,
          "capa"
        );

        cartao.appendChild(imagemCapa);
      } else {
        const capaSemImagem = criarElementoLigfood(
          "div",
          "capa-restaurante capa-sem-imagem",
          "🍽️"
        );
        capaSemImagem.setAttribute(
          "aria-label",
          "Foto do restaurante ainda não cadastrada"
        );
        cartao.appendChild(capaSemImagem);
      }

      // FIM — CAPA DO RESTAURANTE


      const conteudo = criarElementoLigfood(
        "div",
        "cartao-conteudo"
      );


      // LOGOTIPO REDONDO
      // Usar somente o logotipo próprio, quando cadastrado.
      // Não repetir a foto de capa como imagem pequena.
      const logoUrl = restaurante.logo_url || "";

      if (logoUrl) {
        const imagemLogo = criarImagemLigfood(
          logoUrl,
          "Logo de " + restaurante.nome,
          "logo"
        );

        conteudo.appendChild(imagemLogo);

      } else {
        const logoVazio = criarElementoLigfood(
          "div",
          "logo-restaurante logo-sem-imagem",
          "🍽️"
        );

        logoVazio.style.width = "66px";
        logoVazio.style.height = "66px";
        logoVazio.style.borderRadius = "50%";
        logoVazio.style.display = "flex";
        logoVazio.style.alignItems = "center";
        logoVazio.style.justifyContent = "center";
        logoVazio.style.margin = "0 0 9px";

        conteudo.appendChild(logoVazio);
      }


      // NOME DO RESTAURANTE
      conteudo.appendChild(criarElementoLigfood(
        "h2",
        "cartao-titulo",
        restaurante.nome
      ));

      // CATEGORIA
      conteudo.appendChild(criarElementoLigfood(
        "p",
        "categoria-restaurante",
        restaurante.categoria || "Restaurante"
      ));


      const resumoAvaliacoes = criarElementoLigfood(
        "p", "avaliacao-restaurante",
        quantidadeAvaliacoes
          ? "★ " + mediaAvaliacoes.toFixed(1).replace(".", ",") + " · (" + quantidadeAvaliacoes + ") Ver Avaliação"
          : "☆☆☆☆☆ · Ainda sem avaliações"
      );
      resumoAvaliacoes.setAttribute("aria-label", quantidadeAvaliacoes
        ? "Média " + mediaAvaliacoes.toFixed(1) + " de 5, com " + quantidadeAvaliacoes + " avaliações. Toque para ver avaliações."
        : "Este restaurante ainda não recebeu avaliações. Toque para ver avaliações.");
      resumoAvaliacoes.style.cssText = "display:block!important;visibility:visible!important;opacity:1!important;width:100%;padding:12px 10px;margin:10px 0 14px;background:#edf8f0;border:1px solid #b9dfc4;border-radius:12px;color:#075329!important;font-weight:800;text-align:center;cursor:pointer;position:relative;z-index:5;";
      resumoAvaliacoes.title = "Toque para ver as avaliações deste restaurante";
      resumoAvaliacoes.addEventListener("click", () => {
        window.location.href = "avaliacoes.html?restaurante=" + encodeURIComponent(restaurante.id);
      });
      conteudo.appendChild(resumoAvaliacoes);

      // TEMPO DE PREPARO — CONFIGURADO PELO RESTAURANTE
      const tempoPreparoMinimo = Number(restaurante.tempo_preparo_minimo_minutos);
      const tempoPreparoMaximo = Number(restaurante.tempo_preparo_maximo_minutos);
      const tempoPreparoValido =
        restaurante.tempo_preparo_minimo_minutos !== null &&
        restaurante.tempo_preparo_minimo_minutos !== undefined &&
        restaurante.tempo_preparo_minimo_minutos !== "" &&
        restaurante.tempo_preparo_maximo_minutos !== null &&
        restaurante.tempo_preparo_maximo_minutos !== undefined &&
        restaurante.tempo_preparo_maximo_minutos !== "" &&
        Number.isInteger(tempoPreparoMinimo) &&
        Number.isInteger(tempoPreparoMaximo) &&
        tempoPreparoMinimo >= 5 &&
        tempoPreparoMaximo <= 240 &&
        tempoPreparoMaximo >= tempoPreparoMinimo;

      if (tempoPreparoValido) {
        conteudo.appendChild(criarElementoLigfood(
          "p",
          "tempo-entrega-restaurante",
          "🕒 Preparo: " + tempoPreparoMinimo + " a " + tempoPreparoMaximo + " min"
        ));
      }


      // TAXA DE ENTREGA — usa o mesmo cadastro de tarifas do checkout.
      const linhaTaxaEntrega = criarElementoLigfood("p", "taxa-entrega-cartao-ligfood");
      linhaTaxaEntrega.style.cssText = "margin:7px 0 10px;padding:8px 10px;border-radius:9px;background:#f0f8f2;color:#075329;font-size:13px;font-weight:800;";
      const atualizarTaxaCartao = async () => {
        const previa = window.ligfoodPreviaPorRestaurante?.[String(restaurante.id)];
        if (previa?.disponivel === true && Number.isFinite(Number(previa.taxa_cliente))) {
          linhaTaxaEntrega.textContent = "🛵 Entrega: " + dinheiroLigfood(previa.taxa_cliente);
          return;
        }
        const bairros = window.ligfoodBairrosEntrega;
        if (bairros?.temLocalizacao?.()) {
          // A posição GPS não é comparada com os polígonos antigos.
          // A disponibilidade será confirmada no checkout pela rota real de moto
          // e pelo limite configurável do Master.
          linhaTaxaEntrega.textContent = "📍 Localização recebida. Taxa e disponibilidade serão confirmadas no carrinho pela rota real de moto.";
          return;
        }
        const bairroSelecionado = bairros?.atual() || "";
        if (!bairroSelecionado) {
          linhaTaxaEntrega.textContent = "📍 Use sua localização ou informe seu bairro";
          return;
        }
        const taxa = bairros?.taxa(restaurante.id, bairroSelecionado);
        linhaTaxaEntrega.textContent = taxa == null
          ? "Entrega não disponível para " + bairroSelecionado
          : "🛵 Entrega: " + dinheiroLigfood(taxa);
      };
      atualizarTaxaCartao();
      window.addEventListener("ligfood:bairro-alterado", atualizarTaxaCartao);
      window.addEventListener("ligfood:localizacao-alterada", atualizarTaxaCartao);
      conteudo.appendChild(linhaTaxaEntrega);

      // INDICADOR DE ABERTO OU FECHADO
      const statusRestaurante = criarElementoLigfood(
        "p",
        "status-funcionamento-restaurante"
      );

      statusRestaurante.style.display = "inline-block";
      statusRestaurante.style.padding = "7px 12px";
      statusRestaurante.style.borderRadius = "20px";
      statusRestaurante.style.fontWeight = "bold";
      statusRestaurante.style.fontSize = "13px";
      statusRestaurante.style.margin = "10px 0";

      conteudo.appendChild(statusRestaurante);


      const avisoPausa = criarElementoLigfood("p","status-recebimento-restaurante",
        restaurante.recebendo_pedidos === false ? "⏸️ TEMPORARIAMENTE PAUSADO" : "");
      avisoPausa.hidden = restaurante.recebendo_pedidos !== false;
      avisoPausa.style.cssText = "display:"+(restaurante.recebendo_pedidos===false?"inline-block":"none")+";padding:7px 12px;border-radius:20px;font-weight:800;font-size:12px;margin:4px 0 8px;background:#fff1df;color:#9a4d00;";
      conteudo.appendChild(avisoPausa);

      // HORÁRIOS CADASTRADOS
      const horarioTexto =
        (restaurante.horario_abertura || "--:--").slice(0, 5) +
        " às " +
        (restaurante.horario_fechamento || "--:--").slice(0, 5);

      conteudo.appendChild(criarElementoLigfood(
        "p",
        "horario-restaurante",
        "🕒 " + horarioTexto
      ));


      // BOTÃO VER CARDÁPIO
      const botaoCardapio = criarElementoLigfood(
        "button",
        "botao-principal",
        "VER CARDÁPIO"
      );

      botaoCardapio.type = "button";
      botaoCardapio.textContent = "VER CARDÁPIO";
      botaoCardapio.hidden = false;
      botaoCardapio.style.cssText = "display:block!important;visibility:visible!important;opacity:1!important;width:100%;min-height:48px;margin:8px 0 14px;padding:13px 16px;background:#168a45;color:#fff;border:0;border-radius:12px;font-size:14px;font-weight:800;letter-spacing:.3px;cursor:pointer;position:relative;z-index:5;";
      conteudo.appendChild(botaoCardapio);

      cartao.appendChild(conteudo);


      // =====================================================
      // CARDÁPIO DO RESTAURANTE
      // INÍCIO
      // =====================================================

      const cardapio = criarElementoLigfood(
        "div",
        "cardapio"
      );

      cardapio.hidden = true;

      cardapio.appendChild(criarElementoLigfood(
        "h3",
        "titulo-cardapio",
        "Cardápio de " + restaurante.nome
      ));

      // A descrição continua disponível, mas dentro do cardápio,
      // sem aumentar a altura do cartão na vitrine.
      if (restaurante.descricao) {
        cardapio.appendChild(criarElementoLigfood(
          "p",
          "descricao-restaurante-cardapio",
          restaurante.descricao
        ));
      }

      const gradeProdutos = criarElementoLigfood(
        "div",
        "grade-produtos"
      );

      // Usar as categorias já carregadas em paralelo.
      const categoriasCardapio = dadosAuxiliares?.categorias || [];
      if (dadosAuxiliares?.erroCategorias) {
        console.error("Erro ao carregar categorias do cardápio:", dadosAuxiliares.erroCategorias);
      }

      // VERIFICAR SE EXISTEM PRODUTOS
      if (produtosRestaurante.length === 0) {
        gradeProdutos.appendChild(criarElementoLigfood(
          "p",
          "",
          "Este restaurante ainda não possui produtos cadastrados."
        ));

      } else {
        let categoriaAnterior = null;

        const categoriasOrdenadas = new Map(
          (categoriasCardapio || []).map((categoria, indice) => [
            String(categoria.id),
            {
              nome: categoria.nome,
              ordem: Number.isFinite(Number(categoria.ordem))
                ? Number(categoria.ordem)
                : indice
            }
          ])
        );

        const produtosOrdenados = [...produtosRestaurante].sort((a, b) => {
          const categoriaA = categoriasOrdenadas.get(String(a.categoria_id));
          const categoriaB = categoriasOrdenadas.get(String(b.categoria_id));

          const ordemA = categoriaA ? categoriaA.ordem : Number.MAX_SAFE_INTEGER;
          const ordemB = categoriaB ? categoriaB.ordem : Number.MAX_SAFE_INTEGER;

          if (ordemA !== ordemB) return ordemA - ordemB;

          const nomeA = categoriaA?.nome || a.categoria || "Sem categoria";
          const nomeB = categoriaB?.nome || b.categoria || "Sem categoria";
          const comparacaoCategoria = nomeA.localeCompare(nomeB, "pt-BR");

          return comparacaoCategoria ||
            (a.nome || "").localeCompare(b.nome || "", "pt-BR");
        });

        produtosOrdenados.forEach(produto => {
          const categoriaProduto = categoriasOrdenadas.get(String(produto.categoria_id));
          const nomeCategoria =
            categoriaProduto?.nome ||
            produto.categoria ||
            "Sem categoria";

          if (nomeCategoria !== categoriaAnterior) {
            gradeProdutos.appendChild(criarElementoLigfood(
              "h3",
              "titulo-categoria-cardapio",
              nomeCategoria
            ));
            categoriaAnterior = nomeCategoria;
          }

          const produtoCard = criarElementoLigfood(
            "article",
            "produto"
          );

          if (produto.imagem_url) {
            produtoCard.appendChild(criarImagemLigfood(
              produto.imagem_url,
              produto.nome,
              "produto"
            ));
          }

          produtoCard.appendChild(criarElementoLigfood(
            "h4",
            "produto-titulo",
            produto.nome
          ));

          if (produto.descricao && String(produto.descricao).trim()) {
            produtoCard.appendChild(criarElementoLigfood(
              "p",
              "descricao-produto",
              String(produto.descricao).trim()
            ));
          }

          produtoCard.appendChild(criarElementoLigfood(
            "strong",
            "cartao-preco",
            dinheiroLigfood(obterOfertaAtivaLigfood(produto)?.precoApp ?? produto.preco_app)
          ));
          const ofertaProduto = obterOfertaAtivaLigfood(produto);
          if (ofertaProduto) {
            const precoAntigo = criarElementoLigfood("small", "preco-antigo-promocao", dinheiroLigfood(ofertaProduto.precoNormal));
            precoAntigo.style.cssText = "display:block;color:#777;text-decoration:line-through;font-size:13px;margin:0 11px;";
            produtoCard.insertBefore(precoAntigo, produtoCard.querySelector(".cartao-preco"));
            const selo = criarElementoLigfood("span", "selo-oferta-ligfood", "OFERTA ESPECIAL");
            selo.style.cssText = "display:inline-block;margin:8px 11px 0;padding:5px 9px;border-radius:20px;background:#fff0df;color:#a64b00;font-size:11px;font-weight:800;";
            produtoCard.insertBefore(selo, produtoCard.querySelector(".cartao-preco"));
          }

          const adicionar = criarElementoLigfood(
            "button",
            "botao-principal botao-adicionar",
            "ADICIONAR AO CARRINHO"
          );

          adicionar.type = "button";

          adicionar.addEventListener("click", () => {

            const situacao =
              verificarFuncionamentoRestauranteLigfood(restaurante);

            if (!situacao.aberto) {
              alert("Este restaurante está fechado no momento.");
              cartao._atualizarStatusLigfood();
              return;
            }

            abrirPersonalizacaoProdutoLigfood(produtoComPrecoPromocionalLigfood(produto), restaurante);
          });

          produtoCard.appendChild(adicionar);
          gradeProdutos.appendChild(produtoCard);

        });
      }

      cardapio.appendChild(gradeProdutos);

      cartao.appendChild(cardapio);

      // FIM — CARDÁPIO DO RESTAURANTE


      // =====================================================
      // ABRIR CARDÁPIO E ESCONDER OUTROS RESTAURANTES
      // =====================================================

      botaoCardapio.addEventListener("click", () => {

        // ATIVAR MODO CARDÁPIO EXCLUSIVO DO CLIENTE
        document.body.classList.add("ligfood-cardapio-aberto");

        // MODO EXCLUSIVO: ocultar os outros cartões e seus cardápios.
        // O CSS antigo usa regras display: ... !important, que podem
        // sobrepor o atributo hidden. Por isso, controlar display com
        // prioridade inline neste ponto da navegação.
        document.querySelectorAll(".cartao-restaurante").forEach(outroCartao => {
          const selecionado = outroCartao === cartao;
          outroCartao.style.setProperty("display", selecionado ? "block" : "none", "important");

          outroCartao.querySelectorAll(".cardapio").forEach(outroCardapio => {
            outroCardapio.style.setProperty(
              "display",
              selecionado && outroCardapio === cardapio ? "block" : "none",
              "important"
            );
          });

          const cabecalhoOutro = outroCartao.querySelector(".cartao-conteudo");
          if (cabecalhoOutro) {
            cabecalhoOutro.style.setProperty(
              "display",
              selecionado ? "none" : "none",
              "important"
            );
          }
        });

        // Mostrar apenas o cardápio da loja escolhida.
        // Preserva produtos, complementos e avaliações dessa loja.
        conteudo.hidden = true;
        conteudo.style.setProperty("display", "none", "important");
        cardapio.hidden = false;
        cardapio.style.setProperty("display", "block", "important");
        botaoCardapio.hidden = true;

        cardapio.scrollIntoView({
          behavior: "auto",
          block: "start"
       });

        // BOTÃO FLUTUANTE: fica diretamente na tela, fora do cartão do restaurante.
        document.querySelectorAll(".botao-voltar-restaurante-flutuante").forEach(botao => botao.remove());

        const botaoVoltar = criarElementoLigfood(
          "button",
          "botao-voltar-restaurante-flutuante",
          "← VOLTAR"
        );

        botaoVoltar.type = "button";
        botaoVoltar.setAttribute("aria-label", "Voltar à página inicial do LIGFOOD");
        botaoVoltar.style.cssText = "position:fixed;right:16px;bottom:18px;z-index:10060;max-width:calc(100vw - 32px);padding:13px 18px;border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.28);";

        // Limpa o cardápio salvo para a página inicial não reabri-lo.
        botaoVoltar.addEventListener("click", () => {
          try {
            localStorage.removeItem("ligfood-cardapio-restaurante-v1");
          } catch (erro) {
            console.warn("LIGFOOD: não foi possível limpar o cardápio salvo.", erro);
          }

          window.location.href = "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/";
        });

        document.body.appendChild(botaoVoltar);
        atualizarPosicaoBotaoVoltarLigfood();
        

      });


      // =====================================================
      // ATUALIZAR STATUS E BOTÕES DE COMPRA
      // =====================================================

      cartao._atualizarStatusLigfood = () => {

        const situacao =
          verificarFuncionamentoRestauranteLigfood(restaurante);
        const recebendo = restaurante.recebendo_pedidos !== false;

        statusRestaurante.textContent = situacao.mensagem;

        statusRestaurante.style.color = "#ffffff";

        statusRestaurante.style.backgroundColor =
          situacao.aberto ? "#168a45" : "#c62828";

        cartao.querySelectorAll(".botao-adicionar").forEach(botao => {

          botao.disabled = !situacao.aberto || !recebendo;

          botao.textContent = !recebendo
            ? "INDISPONÍVEL — PAUSADO"
            : (situacao.aberto ? "ADICIONAR AO CARRINHO" : "INDISPONÍVEL — FECHADO");

          botao.style.opacity = (situacao.aberto && recebendo) ? "1" : "0.55";
          botao.style.cursor = (situacao.aberto && recebendo) ? "pointer" : "not-allowed";
          avisoPausa.hidden = recebendo;
          avisoPausa.style.display = recebendo ? "none" : "inline-block";

        });
      };

      cartao._atualizarStatusLigfood();

      lista.appendChild(cartao);

    }

    // Liberar a página após a restauração (ou após uma falha/ID inválido).
    document.documentElement.classList.remove("ligfood-restaurando-cardapio");

    iniciarAtualizacaoStatusRestaurantesLigfood();

    aplicarFiltroCategoriaLigfood();
    aplicarBuscaLigfood();

  } catch (erro) {

    console.error("Erro ao carregar restaurantes:", erro);

    lista.innerHTML =
      "<p>Não foi possível carregar os restaurantes. Atualize a página.</p>";

  }
}


/* =========================================================
   BLOCO 8 — FIM
   ========================================================= */




/* =========================================================
   BLOCO 9 — FILTRO DE CATEGORIAS
   INÍCIO
   ========================================================= */

function aplicarFiltroCategoriaLigfood() {
  const lista = document.getElementById("listaRestaurantes");
  if (!lista) return;

  const botaoAtivo = document.querySelector(
    ".categoria-item[data-categoria].ativa"
  );

  const categoriaSelecionada = botaoAtivo
    ? botaoAtivo.dataset.categoria
    : "TODOS";

  const restaurantes = lista.querySelectorAll(".cartao-restaurante");

  restaurantes.forEach(restaurante => {
    if (normalizarCategoriaLigfood(categoriaSelecionada) === "todos") {
      restaurante.dataset.filtroCategoria = "sim";
      return;
    }

    const produtos = restaurante._produtosLigfood || [];

    const encontrou = produtos.some(produto =>
      categoriaCorrespondeLigfood(
        produto.categoria,
        categoriaSelecionada
      )
    );

    restaurante.dataset.filtroCategoria = encontrou ? "sim" : "nao";
  });

  aplicarBuscaLigfood();
}

function iniciarFiltrosCategoriaLigfood() {
  const botoes = document.querySelectorAll(
    ".categoria-item[data-categoria]"
  );

  botoes.forEach(botao => {
    botao.addEventListener("click", () => {
      botoes.forEach(item => {
        item.classList.remove("ativa");
        item.setAttribute("aria-pressed", "false");
      });
      botao.classList.add("ativa");
      botao.setAttribute("aria-pressed", "true");
      aplicarFiltroCategoriaLigfood();
    });
  });
}


/* =========================================================
   BLOCO 9 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 10 — BUSCA DE RESTAURANTES E PRODUTOS
   INÍCIO
   ========================================================= */


  
  
function aplicarBuscaLigfood() {
  const lista = document.getElementById("listaRestaurantes");
  const campo = document.getElementById("campo-busca");

  if (!lista) return;

  const buscaDigitada = campo?.value.trim() || "";
  const termo = normalizarCategoriaLigfood(buscaDigitada);

  const restaurantes = lista.querySelectorAll(".cartao-restaurante");
  let quantidadeVisivel = 0;

  restaurantes.forEach(restaurante => {
    const nome = normalizarCategoriaLigfood(
      restaurante.dataset.restaurante
    );

    const categoria = normalizarCategoriaLigfood(
      restaurante.dataset.categoria
    );

    const produtos = restaurante._produtosLigfood || [];

    const encontrouProduto = produtos.some(produto => {
      const nomeProduto = normalizarCategoriaLigfood(produto.nome);
      const descricao = normalizarCategoriaLigfood(produto.descricao);
      const categoriaProduto = normalizarCategoriaLigfood(produto.categoria);

      return (
        nomeProduto.includes(termo) ||
        descricao.includes(termo) ||
        categoriaProduto.includes(termo)
      );
    });

    const encontrouBusca =
      !termo ||
      nome.includes(termo) ||
      categoria.includes(termo) ||
      encontrouProduto;

    const encontrouCategoria =
      restaurante.dataset.filtroCategoria !== "nao";

    const mostrar = encontrouBusca && encontrouCategoria;

    restaurante.style.display = mostrar ? "" : "none";

    if (mostrar) quantidadeVisivel++;
  });

  let estado = lista.querySelector("#estado-busca-vazio");

  if (!estado) {
    estado = document.createElement("div");
    estado.id = "estado-busca-vazio";
    estado.setAttribute("role", "status");
    estado.setAttribute("aria-live", "polite");
    lista.appendChild(estado);
  }

  if (quantidadeVisivel === 0) {
    const botaoCategoria = document.querySelector(
      ".categoria-item[data-categoria].ativa"
    );

    const categoriaAtual = normalizarCategoriaLigfood(
      botaoCategoria?.dataset.categoria || "TODOS"
    );

    if (termo) {
      estado.textContent =
        `Não encontramos resultados para "${buscaDigitada}". Tente outro nome ou alimento.`;
    } else if (categoriaAtual !== "todos") {
      estado.textContent =
        "Não encontramos restaurantes nesta categoria. Experimente outra categoria.";
    } else {
      estado.textContent =
        "Ainda não há restaurantes disponíveis. Volte em breve!";
    }

    estado.style.display = "block";
  } else {
    estado.style.display = "none";
    estado.textContent = "";
  }
}


function iniciarBuscaLigfood() {
  const campo = document.getElementById("campo-busca");
  if (!campo) return;

  campo.addEventListener("input", aplicarBuscaLigfood);
}


/* =========================================================
   BLOCO 10 — FIM
   ========================================================= */


/* =========================================================
   FIM DA PARTE 2 DE 4
   NÃO SALVAR AINDA
   ========================================================= */




/* =========================================================
   LIGFOOD MARKETPLACE
   ARQUIVO: js/aplicativo.js
   PARTE 3 DE 4



   ========================================================= */
























/* =========================================================
   BLOCO 22.5 — ACOMPANHAMENTO PRIVADO DE PEDIDOS
   INÍCIO
   ========================================================= */

const CHAVE_PEDIDOS_ACOMPANHAMENTO_LIGFOOD = "ligfood_pedidos_acompanhamento";
let intervaloAcompanhamentoLigfood = null;

function lerPedidosAcompanhamentoLigfood() {
  try {
    const dados = JSON.parse(
      localStorage.getItem(CHAVE_PEDIDOS_ACOMPANHAMENTO_LIGFOOD) || "[]"
    );
    return Array.isArray(dados) ? dados : [];
  } catch (erro) {
    console.error("Não foi possível ler os pedidos salvos neste celular:", erro);
    return [];
  }
}

function guardarPedidoAcompanhamentoLigfood(codigo) {
  try {
    const pedidos = lerPedidosAcompanhamentoLigfood()
      .filter(item => item.codigo !== codigo);

    pedidos.unshift({
      codigo: codigo,
      criadoEm: new Date().toISOString()
    });

    // Guardar somente os 10 pedidos mais recentes neste aparelho.
    localStorage.setItem(
      CHAVE_PEDIDOS_ACOMPANHAMENTO_LIGFOOD,
      JSON.stringify(pedidos.slice(0, 10))
    );
  } catch (erro) {
    console.error("Não foi possível salvar o acompanhamento neste celular:", erro);
  }
}

function textoStatusAcompanhamentoLigfood(status) {
  const estados = {
    pending: "Pedido recebido",
    received: "Pedido recebido",
    preparing: "Em preparação",
    ready: "Pronto para entrega",
    out_for_delivery: "Saiu para entrega",
    delivered: "Pedido entregue",
    cancelled: "Pedido cancelado"
  };

  return estados[String(status || "").toLowerCase()] || "Aguardando atualização";
}

function mostrarAcompanhamentoPedidosLigfood() {
  let secao = document.getElementById("acompanhamento-pedidos-ligfood");

  if (!secao) {
    secao = document.createElement("section");
    secao.id = "acompanhamento-pedidos-ligfood";
    secao.setAttribute("aria-live", "polite");
    secao.style.cssText =
      "max-width:1000px;margin:24px auto;padding:18px;background:#fff;" +
      "border:1px solid #dcebe0;border-radius:16px;box-shadow:0 4px 18px rgba(0,0,0,.06);";

    const titulo = document.createElement("h2");
    titulo.textContent = "📦 Acompanhamento do Pedido";
    titulo.style.cssText = "margin:0 0 6px;color:#168a45;";

    const explicacao = document.createElement("p");
    explicacao.textContent =
      "Veja aqui as atualizações dos seus pedidos neste celular.";
    explicacao.style.cssText = "margin:0 0 16px;color:#667085;";

    const lista = document.createElement("div");
    lista.id = "lista-acompanhamento-pedidos-ligfood";

    secao.append(titulo, explicacao, lista);

    const principal = document.querySelector("main#inicio");
    if (principal) {
      principal.insertAdjacentElement("afterend", secao);
    } else {
      document.body.appendChild(secao);
    }
  }

  return secao;
}

async function atualizarAcompanhamentoPedidosLigfood() {
  const pedidos = lerPedidosAcompanhamentoLigfood();
  if (!pedidos.length) return;

  const secao = mostrarAcompanhamentoPedidosLigfood();
  const lista = secao.querySelector("#lista-acompanhamento-pedidos-ligfood");
  if (!lista) return;

  lista.replaceChildren();

  const banco = obterBancoLigfood();

  for (const pedido of pedidos) {
    const cartao = document.createElement("article");
    cartao.style.cssText =
      "padding:14px;margin:12px 0;border:1px solid #e4e7ec;" +
      "border-left:5px solid #168a45;border-radius:12px;background:#fbfdfb;";

    const data = document.createElement("p");
    data.style.cssText = "margin:0 0 8px;color:#667085;font-size:13px;";
    data.textContent = "Pedido realizado em " +
      new Date(pedido.criadoEm).toLocaleString("pt-BR");

    const status = document.createElement("strong");
    status.style.cssText = "display:block;color:#168a45;font-size:17px;";
    status.textContent = "Consultando andamento...";

    const detalhe = document.createElement("p");
    detalhe.style.cssText = "margin:8px 0 0;color:#667085;font-size:13px;";

    cartao.append(data, status, detalhe);
    lista.appendChild(cartao);

    if (!banco) {
      status.textContent = "Não foi possível conectar ao acompanhamento.";
      detalhe.textContent = "Verifique sua conexão e tente novamente.";
      continue;
    }

    try {
      const { data: resultado, error } = await banco.rpc(
        "consultar_status_pedido",
        { p_codigo: pedido.codigo }
      );

      if (error) throw error;

      const registro = Array.isArray(resultado) ? resultado[0] : resultado;

      if (!registro) {
        status.textContent = "Pedido não localizado";
        detalhe.textContent = "Este código não retornou um pedido. Entre em contato com o LIGFOOD.";
        continue;
      }

      status.textContent = textoStatusAcompanhamentoLigfood(registro.status);
      detalhe.textContent = String(registro.status).toLowerCase() === "cancelled"
        ? "Se precisar, entre em contato com o restaurante."
        : "O status será atualizado automaticamente.";

      const etapa = String(registro.status || "").toLowerCase();
      const etapas = ["received", "preparing", "ready", "out_for_delivery", "delivered"];
      const posicao = etapa === "pending" ? 0 : etapas.indexOf(etapa);

      if (etapa !== "cancelled" && posicao >= 0) {
        const progresso = document.createElement("div");
        progresso.style.cssText =
          "display:flex;gap:5px;margin-top:12px;height:7px;";
        etapas.forEach((nomeEtapa, indice) => {
          const parte = document.createElement("span");
          parte.style.cssText =
            "flex:1;border-radius:8px;background:" +
            (indice <= posicao ? "#168a45" : "#e4e7ec") + ";";
          progresso.appendChild(parte);
        });
        cartao.appendChild(progresso);
      }
    } catch (erro) {
      console.error("Erro ao consultar acompanhamento do pedido:", erro);
      status.textContent = "Não foi possível atualizar agora";
      detalhe.textContent = "Vamos tentar novamente automaticamente.";
    }
  }
}

function iniciarAcompanhamentoPedidosLigfood() {
  const pedidos = lerPedidosAcompanhamentoLigfood();
  if (!pedidos.length) return;

  mostrarAcompanhamentoPedidosLigfood();
  atualizarAcompanhamentoPedidosLigfood();

  if (intervaloAcompanhamentoLigfood) {
    clearInterval(intervaloAcompanhamentoLigfood);
  }

  // Consultar a cada 15 segundos, sem exigir que o cliente atualize a página.
  intervaloAcompanhamentoLigfood = setInterval(
    atualizarAcompanhamentoPedidosLigfood,
    15000
  );
}
 
// Evita consultas simultâneas à vitrine quando endereço, restauração de sessão
// e inicialização chamam o carregamento quase ao mesmo tempo.
function carregarRestaurantes() {
  if (promessaCarregamentoVitrineLigfood) {
    return promessaCarregamentoVitrineLigfood;
  }

  promessaCarregamentoVitrineLigfood = carregarRestaurantesInternoLigfood()
    .finally(() => {
      promessaCarregamentoVitrineLigfood = null;
    });

  return promessaCarregamentoVitrineLigfood;
}


/* =========================================================
   BLOCO 22.5 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 23 — INICIALIZAÇÃO GERAL
   INÍCIO
   ========================================================= */

window.ligfoodCarregarRestaurantes = carregarRestaurantes;

function iniciarAplicativoLigfood() {
  if (window.ligfoodAplicativoIniciado) return;

  window.ligfoodAplicativoIniciado = true;

  // A página Master compartilha serviços, mas não inicia a experiência do cliente.
  // A presença da vitrine identifica a página pública sem depender da URL.
  const possuiVitrineCliente = Boolean(document.getElementById("listaRestaurantes"));
  if (!possuiVitrineCliente) {
    console.log("LIGFOOD: página administrativa; inicialização do cliente ignorada.");
    return;
  }

  // A vitrine é prioridade: iniciar antes dos módulos auxiliares.
  // Assim, uma falha em clientes, filtros ou notificações não deixa
  // a mensagem "Carregando restaurantes..." presa na página.
  try {
    const carregamentoVitrine = carregarRestaurantes();
    if (carregamentoVitrine && typeof carregamentoVitrine.catch === "function") {
      carregamentoVitrine.catch(erro => {
        console.error("LIGFOOD: falha ao iniciar a vitrine:", erro);
        const lista = document.getElementById("listaRestaurantes");
        if (lista) lista.textContent = "Não foi possível carregar os restaurantes. Atualize a página.";
      });
    }
  } catch (erro) {
    console.error("LIGFOOD: não foi possível iniciar a vitrine:", erro);
    const lista = document.getElementById("listaRestaurantes");
    if (lista) lista.textContent = "Não foi possível carregar os restaurantes. Atualize a página.";
  }

  // Cada módulo auxiliar é isolado para não impedir os demais.
  const iniciarModulo = (nome, iniciar) => {
    try {
      const resultado = iniciar();
      if (resultado && typeof resultado.catch === "function") {
        resultado.catch(erro => console.error("LIGFOOD: falha no módulo " + nome + ":", erro));
      }
    } catch (erro) {
      console.error("LIGFOOD: falha no módulo " + nome + ":", erro);
    }
  };

  if (typeof window.iniciarClientesLigfood === "function") {
    iniciarModulo("clientes", () => window.iniciarClientesLigfood());
  }

  iniciarModulo("carrinho", prepararCarrinhoLigfood);
  iniciarModulo("filtros", iniciarFiltrosCategoriaLigfood);
  iniciarModulo("busca", iniciarBuscaLigfood);

  console.log("LIGFOOD Marketplace iniciado.");
}

// A finalização é tratada exclusivamente pelo evento direto do botão.
if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    iniciarAplicativoLigfood
  );
} else {
  iniciarAplicativoLigfood();
}


/* =========================================================
   BLOCO 23 — FIM
   ========================================================= */


/* =========================================================
   FIM DO ARQUIVO aplicativo.js
   LIGFOOD MARKETPLACE
   ========================================================= */
