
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
    .toLowerCase();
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
  const botaoGps = criarElementoLigfood("button","botao-gps-entrega-ligfood","📍 LOCALIZAR ENDEREÇO NO MAPA");
  botaoGps.type="button";
  botaoGps.style.cssText="display:block;width:100%;min-height:48px;margin:4px 0 8px;padding:12px;border:1px solid #168a45;border-radius:10px;background:#eef8f0;color:#096b35;font-weight:800;";
  formulario.appendChild(botaoGps);
  const areaGps = criarElementoLigfood("div","area-mapa-gps-ligfood");
  areaGps.style.cssText="display:block;margin:8px 0 14px;padding:10px;border:1px solid #dce8df;border-radius:12px;background:#f7fbf8;";
  const mapaGps = criarElementoLigfood("div","mapa-gps-cliente-ligfood");
  mapaGps.style.cssText="height:320px;border-radius:10px;overflow:hidden;background:#e9f0eb;display:flex;align-items:center;justify-content:center;color:#52665a;text-align:center;padding:12px;box-sizing:border-box;";
  mapaGps.textContent="O mapa mostrará aqui o endereço escolhido. Se ainda não houver um ponto salvo, toque em LOCALIZAR ENDEREÇO NO MAPA.";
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
  botaoGps.textContent="📍 LOCALIZAR ENDEREÇO NO MAPA";
  botaoGps.addEventListener("click",async()=>{
    const ruaDestino=document.getElementById("clienteRua").value.trim();
    const numeroDestino=document.getElementById("clienteNumero").value.trim();
    const bairroDestino=campoBairroSelect.value.trim();
    if(!ruaDestino||!numeroDestino){
      estadoValidacaoEndereco.textContent="Informe a rua e o número de quem vai receber o pedido. O bairro é opcional.";
      return;
    }
    const complementoAtual=document.getElementById("clienteComplemento")?.value.trim()||"";
    const pontoConfirmado=enderecoGpsConfirmadoLigfood;
    if(pontoConfirmado && pontoConfirmado.id===String(campoEnderecoId.value) &&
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
    botaoGps.disabled=true;
    if(campoBairroTexto)campoBairroTexto.value="";
    estadoValidacaoEndereco.textContent="Localizando o endereço. Aguarde...";
    try{
      const normalizarTexto=(valor)=>String(valor||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
      const limparVia=(valor)=>normalizarTexto(String(valor||"").replace(/^(rua|avenida|av\.?|travessa|estrada|rodovia)\s+/i,""));
      const normalizarNumero=(valor)=>normalizarTexto(valor).replace(/[^a-z0-9]/g,"");
      const viaInformada=limparVia(ruaDestino),numeroNormalizado=normalizarNumero(numeroDestino);
      const dentroDeGuarulhos=(la,lo)=>Number.isFinite(la)&&Number.isFinite(lo)&&la>=-23.60&&la<=-23.30&&lo>=-46.60&&lo<=-46.30;
      let lat=NaN,lon=NaN,numeroEncontradoExato=false,enderecoEncontradoSomenteRua=false;
      const aceitarNominatim=(itens,exigirNumero)=>{
        if(!Array.isArray(itens))return null;
        return itens.find(item=>{
          const ad=item.address||{};
          const via=limparVia(ad.road||ad.pedestrian||ad.residential||ad.street||"");
          const numero=normalizarNumero(ad.house_number||"");
          return via===viaInformada&&(!exigirNumero||numero===numeroNormalizado)&&dentroDeGuarulhos(Number(item.lat),Number(item.lon));
        })||null;
      };
      const consultarNominatim=async(params)=>{
        const url="https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=30&countrycodes=br&"+new URLSearchParams(params).toString();
        const resposta=await fetch(url,{headers:{"Accept":"application/json","Accept-Language":"pt-BR"}});
        if(!resposta.ok)throw new Error("Busca Nominatim indisponível: "+resposta.status);
        return await resposta.json();
      };
      // 1) Pesquisa estruturada: número e rua vão juntos no campo street.
      try{
        const itens=await consultarNominatim({street:numeroDestino+" "+ruaDestino,city:"Guarulhos",state:"São Paulo",country:"Brasil"});
        const exato=aceitarNominatim(itens,true);
        if(exato){lat=Number(exato.lat);lon=Number(exato.lon);numeroEncontradoExato=true;}
      }catch(_erro){}
      // 2) Photon estruturado: procura o número exato dentro da rua informada.
      // Só aceita coordenadas quando rua E número conferem.
      if(!numeroEncontradoExato){
        try{
          const parametros=new URLSearchParams({
            street:ruaDestino,
            housenumber:numeroDestino,
            district:bairroDestino,
            city:"Guarulhos",
            state:"São Paulo",
            countrycode:"br",
            limit:"30",
            lang:"pt"
          });
          const resposta=await fetch("https://photon.komoot.io/structured?"+parametros.toString(),{
            headers:{"Accept":"application/json","Accept-Language":"pt-BR"}
          });
          if(resposta.ok){
            const dados=await resposta.json();
            const features=Array.isArray(dados?.features)?dados.features:[];
            const exato=features.find(feature=>{
              const p=feature.properties||{},coords=feature.geometry?.coordinates||[];
              return limparVia(p.street||p.road||"")===viaInformada&&
                normalizarNumero(p.housenumber||"")===numeroNormalizado&&
                dentroDeGuarulhos(Number(coords[1]),Number(coords[0]));
            });
            if(exato){const c=exato.geometry.coordinates;lon=Number(c[0]);lat=Number(c[1]);numeroEncontradoExato=true;}
          }
        }catch(_erro){}
      }
      // Se o número exato não existir nos mapas, procurar a RUA informada
      // para abrir o mapa perto dela. Não usar a localização atual do celular
      // como substituta do endereço digitado.
      if(!Number.isFinite(lat)||!Number.isFinite(lon)){
        try{
          const itensRua=await consultarNominatim({street:ruaDestino,city:"Guarulhos",state:"São Paulo",country:"Brasil"});
          const resultadoRua=aceitarNominatim(itensRua,false);
          if(resultadoRua){
            lat=Number(resultadoRua.lat);lon=Number(resultadoRua.lon);
            enderecoEncontradoSomenteRua=dentroDeGuarulhos(lat,lon);
          }
        }catch(_erro){}
      }
      if(!Number.isFinite(lat)||!Number.isFinite(lon)){
        try{
          const parametrosRua=new URLSearchParams({
            street:ruaDestino,district:bairroDestino,city:"Guarulhos",
            state:"São Paulo",countrycode:"br",limit:"30",lang:"pt"
          });
          const respostaRua=await fetch("https://photon.komoot.io/structured?"+parametrosRua.toString(),{
            headers:{"Accept":"application/json","Accept-Language":"pt-BR"}
          });
          if(respostaRua.ok){
            const dadosRua=await respostaRua.json();
            const featuresRua=Array.isArray(dadosRua?.features)?dadosRua.features:[];
            const resultadoRua=featuresRua.find(feature=>{
              const p=feature.properties||{},coords=feature.geometry?.coordinates||[];
              return limparVia(p.street||p.road||p.name||"")===viaInformada&&
                dentroDeGuarulhos(Number(coords[1]),Number(coords[0]));
            });
            if(resultadoRua){
              const coords=resultadoRua.geometry.coordinates;
              lon=Number(coords[0]);lat=Number(coords[1]);
              enderecoEncontradoSomenteRua=true;
            }
          }
        }catch(_erro){}
      }
      if(Number.isFinite(lat)&&Number.isFinite(lon)&&!numeroEncontradoExato){
        enderecoEncontradoSomenteRua=true;
      }
      // Não aceitar o centro da rua como se fosse o endereço do imóvel.
      // Sem número exato, abrir próximo à rua e exigir que o cliente ajuste o pin.
      if(!Number.isFinite(lat)||!Number.isFinite(lon)){
        throw new Error("Não encontramos a Rua "+ruaDestino+" em Guarulhos para abrir o mapa. Confira a escrita do endereço e tente novamente. A localização atual do celular não será usada como substituta.");
      }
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
    if(possuiPontoSalvo){
      try{
        await prepararMapaGpsLigfood(latitudeSalva,longitudeSalva,0);
        if(endereco.precisao==="aproximada"){
          botaoConfirmarGps.disabled=true;
          botaoConfirmarGps.textContent="IDENTIFICANDO O PONTO...";
          await identificarEnderecoPontoGps(latitudeSalva,longitudeSalva);
        }else{
          botaoConfirmarGps.disabled=true;
          botaoConfirmarGps.textContent="PONTO JÁ CONFIRMADO";
        }
      }catch(erroMapa){
        console.warn("LIGFOOD: não foi possível preparar a confirmação do ponto salvo.",erroMapa);
        enderecoGpsConfirmadoLigfood=null;
        botaoConfirmarGps.disabled=true;
        botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
      }
    }else{
      enderecoGpsConfirmadoLigfood=null;
      mapaGps.textContent="Este endereço ainda não tem um ponto salvo. Toque em LOCALIZAR ENDEREÇO NO MAPA para posicionar o marcador.";
      botaoConfirmarGps.disabled=true;
      botaoConfirmarGps.textContent="CONFIRMAR ESTE PONTO";
    }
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
      "Taxa de entrega confirmada para " + tarifa.bairro + ".";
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
    if (ultimoEnderecoId) {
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

  // Carregar os bairros antes de preencher/ocultar os dados salvos do cliente.
  (async function prepararCheckoutComBairros() {
    try {
      await carregarBairrosCheckoutLigfood();
      if (typeof window.preencherCheckoutClienteLigfood === "function") {
        await window.preencherCheckoutClienteLigfood();
      }
      atualizarVisualizacaoDadosEntregaLigfood(formulario);
      campoBairroSelect.dispatchEvent(new Event("change", { bubbles: true }));
      await carregarEnderecosSalvosLigfood();
    } catch (erro) {
      console.error("LIGFOOD: erro ao preparar bairros e dados da entrega:", erro);
      opcaoInicialBairro.textContent = "Não foi possível carregar os bairros. Tente novamente.";
      textoBotaoBairro.textContent = "Não foi possível carregar os bairros";
      botaoBairro.disabled = true;
      botaoBairro.style.opacity = ".6";
      campoBairroSelect.disabled = true;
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

  async function atualizarTaxaBairroLigfood() {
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
      if (document.getElementById("clienteBairro")?.value.trim() !== bairroAtual) return;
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
      console.error("LIGFOOD: erro ao consultar tarifa do bairro:", erroTaxa);
      linhaFrete.textContent = "Entrega: indisponível";
      linhaTotal.textContent = "TOTAL: não calculado";
      avisoTaxaBairro.style.color = "#b42318";
      avisoTaxaBairro.textContent = erroTaxa.message || "Não foi possível consultar a entrega.";
      atualizarTrocoLigfood();
    }
  }

  document.getElementById("clienteBairro")?.addEventListener("change", () => {
    window.ligfoodCupomCheckoutValidado = null;
    linhaDesconto.style.display = "none";
    atualizarTaxaBairroLigfood();
  });
  document.getElementById("clienteBairro")?.addEventListener("blur", atualizarTaxaBairroLigfood);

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
async function continuarCheckoutLigfood() {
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
      mensagem.style.cssText = "margin:0 0 22px;color:#52645a;font-size:15px;line-height:1.55;";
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
      caixa.append(icone, titulo, mensagem, acompanhar, continuar);
      fundo.appendChild(caixa);
      document.body.appendChild(fundo);
      acompanhar.focus();
    });
    if (acompanharAgora) {
      window.location.href = "acompanhar.html?v=3";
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

async function carregarRestaurantes() {
  const lista = document.getElementById("listaRestaurantes");
  const banco = obterBancoLigfood();

  if (!lista) return;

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
    const { data: restaurantes, error } = resultadoRestaurantes;

    if (error) throw error;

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
   BLOCO 11 — VERIFICAR ACESSO MASTER
   INÍCIO
   ========================================================= */

async function verificarMasterLigfood(usuario) {
  const banco = obterBancoLigfood();

  if (!banco || !usuario) return false;

  if (
    String(usuario.email || "").toLowerCase() !==
    EMAIL_MASTER_LIGFOOD.toLowerCase()
  ) {
    return false;
  }

  const { data, error } = await banco
    .from("admin_users")
    .select("user_id")
    .eq("user_id", usuario.id)
    .maybeSingle();

  if (error) {
    console.error("Erro ao verificar administrador:", error);
    return false;
  }

  return Boolean(data);
}

function mostrarPainelMasterLigfood(autorizado) {
  const login = document.getElementById("master-login");
  const painel = document.getElementById("master-painel");
  const identificacao = document.getElementById("master-identificacao");

  if (login) login.style.display = autorizado ? "none" : "block";
  if (painel) painel.style.display = autorizado ? "block" : "none";

  document.body.classList.toggle("master-aberto", autorizado);

  if (autorizado) {
    atualizarIndicadorVisualMasterLigfood(true);
  } else {
    atualizarBarraCarrinhoLigfood();
  }

  // Não abrir a tela de login Master automaticamente.
  // O login só é exibido pelo link "Área Master" do menu.
  if (autorizado) {
    document.body.classList.remove("master-login-aberto");
  }

  if (autorizado && identificacao) {
    identificacao.textContent = "Administrador LIGFOOD";
  }

   if (autorizado) {
  carregarHistoricoRelatoriosLigfood();
}


  if (!autorizado) {
    pararSomPedidosLigfood();
    pararAtualizacaoPedidosLigfood();
  }
}

async function restaurarSessaoMasterLigfood() {
  const banco = obterBancoLigfood();
  if (!banco) {
    atualizarIndicadorVisualMasterLigfood(false);
    mostrarPainelMasterLigfood(false);
    return;
  }

  try {
    const { data, error } = await banco.auth.getSession();

    if (error) throw error;

    const usuario = data?.session?.user;

    if (usuario && await verificarMasterLigfood(usuario)) {
      mostrarPainelMasterLigfood(true);
      iniciarPainelMasterLigfood();

      // APÓS ATUALIZAR A PÁGINA, VOLTAR VISUALMENTE PARA A ÁREA MASTER.
      // O navegador normalmente reinicia a rolagem no topo da página.
      requestAnimationFrame(() => {
        document.getElementById("area-master")?.scrollIntoView({
          behavior: "auto",
          block: "start"
        });
      });
    } else {
      atualizarIndicadorVisualMasterLigfood(false);
      mostrarPainelMasterLigfood(false);
    }
  } catch (erro) {
    console.error("Erro ao restaurar sessão Master:", erro);
    atualizarIndicadorVisualMasterLigfood(false);
    mostrarPainelMasterLigfood(false);
  }
}

function iniciarLoginMasterLigfood() {
  const banco = obterBancoLigfood();
  const botao = document.getElementById("master-entrar");

  if (!banco || !botao) return;

  botao.addEventListener("click", async () => {
    const email = document.getElementById("master-email")?.value.trim();
    const senha = document.getElementById("master-senha")?.value;

    if (!email || !senha) {
      informarMasterLigfood("Informe seu e-mail e sua senha.", true);
      return;
    }

    botao.disabled = true;
    botao.textContent = "VERIFICANDO...";

    try {
      const { data, error } = await banco.auth.signInWithPassword({
        email,
        password: senha
      });

      if (error) throw error;

      const autorizado = await verificarMasterLigfood(data.user);

      if (!autorizado) {
        await banco.auth.signOut({ scope: "local" });
        mostrarPainelMasterLigfood(false);
        document.body.classList.add("master-login-aberto");
        informarMasterLigfood(
          "Este usuário não possui autorização para acessar o painel Master.",
          true
        );
        return;
      }

      mostrarPainelMasterLigfood(true);
      informarMasterLigfood("Acesso autorizado. Bem-vindo ao painel Master!");
      iniciarPainelMasterLigfood();

    } catch (erro) {
      console.error("Erro no login Master:", erro);
      informarMasterLigfood(
        "Não foi possível entrar. Confira seu e-mail e sua senha.",
        true
      );
    } finally {
      botao.disabled = false;
      botao.textContent = "Entrar no Painel Master";
    }
  });

  document.getElementById("master-senha")?.addEventListener("keydown", evento => {
    if (evento.key === "Enter") botao.click();
  });

  banco.auth.onAuthStateChange((evento, sessao) => {
    if (evento === "SIGNED_OUT" || (!sessao && evento === "TOKEN_REFRESHED")) {
      atualizarIndicadorVisualMasterLigfood(false);
      if (document.body.classList.contains("master-aberto")) {
        mostrarPainelMasterLigfood(false);
      }
    }
  });
}

async function sairMasterLigfood() {
  const banco = obterBancoLigfood();

  pararSomPedidosLigfood();
  pararAtualizacaoPedidosLigfood();

  if (banco) {
    const { error } = await banco.auth.signOut({ scope: "local" });

    if (error) {
      console.error("Erro ao sair:", error);
    }
  }

  atualizarIndicadorVisualMasterLigfood(false);
  mostrarPainelMasterLigfood(false);
  document.body.classList.remove("master-login-aberto");
  // Voltar diretamente à página principal, sem abrir a sessão do cliente.
  window.location.hash = "#inicio";
  document.getElementById("inicio")?.scrollIntoView({ behavior: "auto", block: "start" });
}


/* =========================================================
   BLOCO 11 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 12 — MENU DA ÁREA MASTER
   INÍCIO
   ========================================================= */

  
/* =========================================================
   LIGFOOD — MENU MASTER COM MEMÓRIA DA ÚLTIMA SEÇÃO
   INÍCIO
   ========================================================= */

function prepararMenuMasterLigfood() {
  const painel = document.getElementById("master-painel");
  if (!painel || document.getElementById("master-menu-principal")) return;

  const chaveMemoria = "ligfoodMasterSecaoAtiva";
  function salvarSecao(secao) {
    try { localStorage.setItem(chaveMemoria, secao); }
    catch (erro) { console.warn("Não foi possível salvar a seção Master:", erro); }
  }
  function recuperarSecao() {
    try { return localStorage.getItem(chaveMemoria) || "menu"; }
    catch (erro) { return "menu"; }
  }

  const menu = criarElementoLigfood("div", "master-menu-principal");
  menu.id = "master-menu-principal";
  const titulo = criarElementoLigfood("h3", "", "Central de administração");
  const descricao = criarElementoLigfood("p", "", "Escolha a área que deseja administrar.");
  const botoes = criarElementoLigfood("div", "master-menu-botoes");

  const botaoVisaoGeral = criarElementoLigfood("button", "botao-principal", "📊 Visão geral");
  const botaoPedidos = criarElementoLigfood("button", "botao-principal", "📦 Pedidos");
  const botaoRestaurantes = criarElementoLigfood("button", "botao-principal", "🏪 Restaurantes e cardápios");
  const botaoFinanceiro = criarElementoLigfood("button", "botao-principal", "💰 Financeiro");
  const botaoFundoCentral = criarElementoLigfood("button", "botao-principal", "🏦 Fundo Central");
  const botaoCampanhas = criarElementoLigfood("button", "botao-principal", "🎯 Campanhas");
  const botaoTaxasBairro = criarElementoLigfood("button", "botao-principal", "🛵 Taxas por bairro");
  const botaoCoberturaEntrega = criarElementoLigfood("button", "botao-principal", "📍 Limite de cobertura");
  const botaoPagamentosEntregadores = criarElementoLigfood("button", "botao-principal", "💸 Pagamentos dos entregadores");
  const botaoIndicacoes = criarElementoLigfood("button", "botao-principal", "🤝 Indicações");
  const botaoCarteiras = criarElementoLigfood("button", "botao-principal", "🎁 Carteiras");
  const botaoComunicados = criarElementoLigfood("button", "botao-principal", "📣 Comunicados e Push");
  const botaoEntregadores = criarElementoLigfood("button", "botao-principal", "🛵 Entregadores");
  const botaoMapaEntregadores = criarElementoLigfood("button", "botao-principal", "📍 Mapa dos entregadores");
  [botaoVisaoGeral, botaoPedidos, botaoRestaurantes, botaoEntregadores, botaoMapaEntregadores, botaoFinanceiro, botaoFundoCentral, botaoCampanhas, botaoTaxasBairro, botaoCoberturaEntrega, botaoPagamentosEntregadores, botaoIndicacoes, botaoCarteiras, botaoComunicados].forEach(botao => {
    botao.type = "button";
    botao.style.margin = "5px";
    botao.style.minHeight = "46px";
  });
  botoes.append(botaoVisaoGeral, botaoPedidos, botaoRestaurantes, botaoEntregadores, botaoMapaEntregadores, botaoFinanceiro, botaoFundoCentral, botaoCampanhas, botaoTaxasBairro, botaoCoberturaEntrega, botaoPagamentosEntregadores, botaoIndicacoes, botaoCarteiras, botaoComunicados);
  menu.append(titulo, descricao, botoes);

  const areaPedidos = criarElementoLigfood("div", "master-subarea");
  areaPedidos.id = "master-area-pedidos";
  const areaRestaurantes = criarElementoLigfood("div", "master-subarea");
  areaRestaurantes.id = "master-area-restaurantes";
  const areaEntregadores = criarElementoLigfood("div", "master-subarea");
  areaEntregadores.id = "master-area-entregadores";
  const areaMapaEntregadores = criarElementoLigfood("div", "master-subarea");
  areaMapaEntregadores.id = "master-area-mapa-entregadores";
  const areaVisaoGeral = criarElementoLigfood("div", "master-subarea");
  areaVisaoGeral.id = "master-area-visao-geral";
  const areaFinanceiro = criarElementoLigfood("div", "master-subarea");
  areaFinanceiro.id = "master-area-financeiro";
  const areaFundoCentral = criarElementoLigfood("div", "master-subarea");
  areaFundoCentral.id = "master-area-fundo-central";
  const areaCampanhas = criarElementoLigfood("div", "master-subarea");
  areaCampanhas.id = "master-area-campanhas";
  const areaTaxasBairro = criarElementoLigfood("div", "master-subarea");
  areaTaxasBairro.id = "master-area-taxas-bairro";
  const areaCoberturaEntrega = criarElementoLigfood("div", "master-subarea");
  areaCoberturaEntrega.id = "master-area-cobertura-entrega";
  const areaPagamentosEntregadores = criarElementoLigfood("div", "master-subarea");
  areaPagamentosEntregadores.id = "master-area-pagamentos-entregadores";
  const areaIndicacoes = criarElementoLigfood("div", "master-subarea");
  areaIndicacoes.id = "master-area-indicacoes";
  const areaCarteiras = criarElementoLigfood("div", "master-subarea");
  areaCarteiras.id = "master-area-carteiras";
  const areaComunicados = criarElementoLigfood("div", "master-subarea");
  areaComunicados.id = "master-area-comunicados";

  const botaoVoltarPedidos = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
  const botaoVoltarRestaurantes = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
  const botaoVoltarEntregadores = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
  const botaoVoltarMapaEntregadores = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
  const botaoVoltarVisaoGeral = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
  const botaoVoltarFinanceiro = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
  [botaoVoltarPedidos, botaoVoltarRestaurantes, botaoVoltarEntregadores, botaoVoltarMapaEntregadores, botaoVoltarVisaoGeral, botaoVoltarFinanceiro].forEach(botao => {
    botao.type = "button";
    // Estilo explícito para o botão ficar visível também em celulares.
    botao.style.display = "block";
    botao.style.width = "100%";
    botao.style.minHeight = "48px";
    botao.style.margin = "0 0 14px 0";
    botao.style.padding = "12px 16px";
    botao.style.background = "#e8f5ec";
    botao.style.color = "#126b36";
    botao.style.border = "2px solid #168a45";
    botao.style.borderRadius = "10px";
    botao.style.fontSize = "16px";
    botao.style.fontWeight = "700";
    botao.style.cursor = "pointer";
  });

  // NOVOS MÓDULOS DE GESTÃO — estrutura visual e navegação, sem gravação de dados nesta etapa.
  function prepararModuloGestao(area, tituloTexto, descricaoTexto, itens) {
    const voltar = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
    voltar.type = "button";
    voltar.style.cssText = "display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
    voltar.addEventListener("click", mostrarMenu);

    const tituloModulo = criarElementoLigfood("h2", "", tituloTexto);
    tituloModulo.style.cssText = "margin:8px 0;color:#126b36;";
    const descricaoModulo = criarElementoLigfood("p", "", descricaoTexto);
    descricaoModulo.style.cssText = "line-height:1.6;color:#58665d;";

    const aviso = criarElementoLigfood("div", "");
    aviso.style.cssText = "padding:13px 15px;margin:14px 0;border:1px solid #d8e9dc;border-radius:12px;background:#f2f8f3;color:#245c35;font-weight:700;line-height:1.5;";
    aviso.textContent = "ESTRUTURA PREPARADA — a conexão com o banco e as operações serão ativadas na próxima etapa. Nenhum dado está sendo alterado.";

    const grade = criarElementoLigfood("div", "");
    grade.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:18px 0;";

    itens.forEach(item => {
      const cartao = criarElementoLigfood("section", "");
      cartao.style.cssText = "min-width:0;padding:16px;border:1px solid #e0e9e2;border-radius:14px;background:#fff;box-shadow:0 4px 14px rgba(20,70,35,.06);";
      const nome = criarElementoLigfood("h3", "", item.titulo);
      nome.style.cssText = "margin:0 0 7px;color:#176b39;font-size:17px;";
      const detalhe = criarElementoLigfood("p", "", item.descricao);
      detalhe.style.cssText = "margin:0;color:#68766d;line-height:1.5;font-size:14px;";
      const estado = criarElementoLigfood("small", "", "Aguardando integração");
      estado.style.cssText = "display:block;margin-top:12px;color:#7a6500;font-weight:700;";
      cartao.append(nome, detalhe, estado);
      grade.appendChild(cartao);
    });

    area.append(voltar, tituloModulo, descricaoModulo, aviso, grade);
  }

  // Fundo Central — painel visual próprio. Nesta etapa, não consulta nem grava dados.
  function prepararPainelFundoCentral(area) {
    const voltar = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
    voltar.type = "button";
    voltar.style.cssText = "display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
    voltar.addEventListener("click", mostrarMenu);

    const titulo = criarElementoLigfood("h2", "", "🏦 Fundo Central LIGFOOD");
    titulo.style.cssText = "margin:8px 0;color:#126b36;";
    const descricao = criarElementoLigfood("p", "", "Visão administrativa das movimentações, com rastreabilidade da origem ao destino.");
    descricao.style.cssText = "line-height:1.6;color:#58665d;";

    const aviso = criarElementoLigfood("div", "");
    aviso.style.cssText = "padding:13px 15px;margin:14px 0;border:1px solid #ead9a8;border-radius:12px;background:#fff9e8;color:#765b13;font-weight:700;line-height:1.5;";
    aviso.textContent = "MODO DE PREPARAÇÃO — os dados ainda não estão conectados. Nenhum saldo ou movimentação está sendo apresentado como real.";

    const saldo = criarElementoLigfood("section", "");
    saldo.style.cssText = "padding:20px;margin:16px 0;border-radius:16px;background:linear-gradient(135deg,#126b36,#168a45);color:#fff;box-shadow:0 6px 18px rgba(18,107,54,.14);";
    const rotuloSaldo = criarElementoLigfood("p", "", "SALDO DISPONÍVEL");
    rotuloSaldo.style.cssText = "margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:1px;opacity:.9;";
    const valorSaldo = criarElementoLigfood("div", "", "Aguardando conexão");
    valorSaldo.style.cssText = "font-size:clamp(22px,5vw,30px);font-weight:800;line-height:1.25;overflow-wrap:anywhere;";
    const detalheSaldo = criarElementoLigfood("p", "", "O saldo será calculado a partir do histórico validado de entradas, saídas e estornos.");
    detalheSaldo.style.cssText = "margin:10px 0 0;font-size:13px;line-height:1.5;opacity:.92;";
    saldo.append(rotuloSaldo, valorSaldo, detalheSaldo);

    const grade = criarElementoLigfood("div", "");
    grade.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px;margin:16px 0;";
    [
      ["Entradas", "Aguardando conexão", "Valores recebidos pelo Fundo Central."],
      ["Saídas", "Aguardando conexão", "Valores destinados a campanhas e benefícios."],
      ["Estornos", "Aguardando conexão", "Correções registradas sem apagar o histórico."]
    ].forEach(item => {
      const cartao = criarElementoLigfood("section", "");
      cartao.style.cssText = "min-width:0;padding:16px;border:1px solid #e0e9e2;border-radius:14px;background:#fff;box-shadow:0 3px 12px rgba(20,70,35,.05);";
      const nome = criarElementoLigfood("h3", "", item[0]);
      nome.style.cssText = "margin:0 0 8px;color:#176b39;font-size:16px;";
      const valor = criarElementoLigfood("strong", "", item[1]);
      valor.style.cssText = "display:block;font-size:17px;color:#37483c;overflow-wrap:anywhere;";
      const texto = criarElementoLigfood("p", "", item[2]);
      texto.style.cssText = "margin:8px 0 0;color:#68766d;font-size:13px;line-height:1.5;";
      cartao.append(nome, valor, texto);
      grade.appendChild(cartao);
    });

    const tituloRastreio = criarElementoLigfood("h3", "", "🔎 Rastreabilidade das movimentações");
    tituloRastreio.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const gradeRastreio = criarElementoLigfood("div", "");
    gradeRastreio.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px;";
    [
      ["Origem", "Identifica de onde veio o valor."],
      ["Destino", "Identifica quem ou qual campanha recebeu o recurso."],
      ["Referência", "Vincula a movimentação ao pedido ou operação correspondente."],
      ["Histórico", "Mantém consulta cronológica e registro de estornos."]
    ].forEach(item => {
      const cartao = criarElementoLigfood("section", "");
      cartao.style.cssText = "padding:14px;border:1px solid #e0e9e2;border-radius:12px;background:#f8fbf8;";
      const nome = criarElementoLigfood("strong", "", item[0]);
      nome.style.cssText = "display:block;margin-bottom:6px;color:#176b39;";
      const texto = criarElementoLigfood("p", "", item[1]);
      texto.style.cssText = "margin:0;color:#68766d;font-size:13px;line-height:1.5;";
      cartao.append(nome, texto);
      gradeRastreio.appendChild(cartao);
    });

    const tituloHistorico = criarElementoLigfood("h3", "", "📋 Histórico de movimentações");
    tituloHistorico.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const tabelaArea = criarElementoLigfood("div", "");
    tabelaArea.style.cssText = "width:100%;overflow-x:auto;border:1px solid #e0e9e2;border-radius:12px;background:#fff;";
    const tabela = document.createElement("table");
    tabela.style.cssText = "width:100%;min-width:680px;border-collapse:collapse;";
    const cabecalho = document.createElement("thead");
    const linhaCabecalho = document.createElement("tr");
    ["Data", "Tipo", "Categoria", "Origem", "Destino", "Valor"].forEach(texto => {
      const th = document.createElement("th");
      th.textContent = texto;
      th.style.cssText = "padding:12px;text-align:left;background:#f2f8f3;color:#176b39;border-bottom:1px solid #dce8df;";
      linhaCabecalho.appendChild(th);
    });
    cabecalho.appendChild(linhaCabecalho);
    const corpo = document.createElement("tbody");
    const linhaVazia = document.createElement("tr");
    const celulaVazia = document.createElement("td");
    celulaVazia.colSpan = 6;
    celulaVazia.textContent = "Histórico aguardando consulta...";
    celulaVazia.style.cssText = "padding:18px;text-align:center;color:#68766d;";
    linhaVazia.appendChild(celulaVazia);
    corpo.appendChild(linhaVazia);
    tabela.append(cabecalho, corpo);
    tabelaArea.appendChild(tabela);

    area.append(voltar, titulo, descricao, aviso, saldo, grade, tituloRastreio, gradeRastreio, tituloHistorico, tabelaArea);

    // Consulta somente leitura: não cria, altera ou exclui movimentações.
    return async function atualizarSaldoFundoCentral() {
      const banco = obterBancoLigfood();

      if (!banco) {
        valorSaldo.textContent = "Indisponível";
        aviso.textContent = "Não foi possível conectar ao banco de dados.";
        return;
      }

      aviso.textContent = "Verificando autorização e consultando o saldo...";
      valorSaldo.textContent = "Consultando...";

      try {
        const { data: sessao, error: erroSessao } = await banco.auth.getUser();
        const usuario = sessao && sessao.user;

        if (erroSessao || !usuario || !(await verificarMasterLigfood(usuario))) {
          valorSaldo.textContent = "Acesso não autorizado";
          aviso.textContent = "Somente o administrador Master autorizado pode consultar este saldo.";
          return;
        }

        const { data, error } = await banco.rpc("ligfood_consultar_saldo_fundo");
        if (error) throw error;

        const saldoNumerico = Number(data ?? 0);
        if (!Number.isFinite(saldoNumerico)) {
          throw new Error("O banco retornou um saldo inválido.");
        }

        valorSaldo.textContent = saldoNumerico.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL"
        });
        aviso.textContent = "Saldo consultado. Carregando histórico em modo somente leitura...";

        // Consulta limitada às 50 movimentações mais recentes; nenhuma escrita é realizada.
        try {
          const { data: movimentacoes, error: erroHistorico } = await banco
            .from("ligfood_movimentacoes_fundo")
            .select("id,tipo,categoria,valor,origem_tipo,origem_id,destino_tipo,destino_id,descricao,pedido_id,estorna_movimentacao_id,criado_em")
            .order("criado_em", { ascending: false })
            .limit(50);

          if (erroHistorico) throw erroHistorico;

          corpo.replaceChildren();
          if (!movimentacoes || movimentacoes.length === 0) {
            const linha = document.createElement("tr");
            const celula = document.createElement("td");
            celula.colSpan = 6;
            celula.textContent = "Nenhuma movimentação registrada até o momento.";
            celula.style.cssText = "padding:18px;text-align:center;color:#68766d;";
            linha.appendChild(celula);
            corpo.appendChild(linha);
          } else {
            movimentacoes.forEach(movimento => {
              const linha = document.createElement("tr");
              const dataMovimento = movimento.criado_em
                ? new Date(movimento.criado_em).toLocaleString("pt-BR")
                : "—";
              const origem = [movimento.origem_tipo, movimento.origem_id ? "#" + movimento.origem_id : ""].filter(Boolean).join(" ");
              const destino = [movimento.destino_tipo, movimento.destino_id ? "#" + movimento.destino_id : ""].filter(Boolean).join(" ");
              const valor = Number(movimento.valor);
              const valorFormatado = Number.isFinite(valor)
                ? valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
                : "—";
              const valores = [
                dataMovimento,
                movimento.tipo || "—",
                movimento.categoria || "—",
                origem || "—",
                destino || "—",
                valorFormatado
              ];

              valores.forEach((texto, indice) => {
                const celula = document.createElement("td");
                celula.textContent = String(texto);
                celula.style.cssText = "padding:12px;border-bottom:1px solid #edf2ee;color:#46534a;vertical-align:top;";
                if (indice === 5) celula.style.fontWeight = "700";
                if (indice === 1 && movimento.estorna_movimentacao_id) {
                  celula.title = "Estorno vinculado à movimentação #" + movimento.estorna_movimentacao_id;
                }
                if (indice === 2 && movimento.descricao) celula.title = movimento.descricao;
                linha.appendChild(celula);
              });
              corpo.appendChild(linha);
            });
          }
          aviso.textContent = "Saldo e histórico consultados. Exibindo até 50 movimentações recentes; painel somente leitura.";
        } catch (erroHistorico) {
          console.error("LIGFOOD: erro ao consultar histórico do Fundo Central:", erroHistorico);
          corpo.replaceChildren();
          const linha = document.createElement("tr");
          const celula = document.createElement("td");
          celula.colSpan = 6;
          celula.textContent = "Não foi possível carregar o histórico. O saldo foi consultado separadamente.";
          celula.style.cssText = "padding:18px;text-align:center;color:#9a5a18;";
          linha.appendChild(celula);
          corpo.appendChild(linha);
          aviso.textContent = "Saldo consultado, mas o histórico está indisponível. Nenhuma movimentação foi alterada.";
        }
      } catch (erro) {
        console.error("LIGFOOD: erro ao consultar saldo do Fundo Central:", erro);
        valorSaldo.textContent = "Indisponível";
        aviso.textContent = "Não foi possível consultar o saldo. Nenhuma movimentação foi alterada.";
      }
    };
  }

  const atualizarSaldoFundoCentral = prepararPainelFundoCentral(areaFundoCentral);

  // Limite máximo de rota: configuração independente das tarifas por bairro.
  function prepararPainelCoberturaEntrega(area) {
    const voltar = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
    voltar.type = "button";
    voltar.style.cssText = "display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
    voltar.addEventListener("click", mostrarMenu);

    const titulo = criarElementoLigfood("h2", "", "📍 Limite máximo de rota de entrega");
    titulo.style.cssText = "margin:8px 0;color:#126b36;";
    const descricao = criarElementoLigfood("p", "", "Defina a distância máxima permitida para a rota real de motocicleta entre o restaurante e o endereço do cliente. O padrão inicial do LIGFOOD é 5 km.");
    descricao.style.cssText = "line-height:1.6;color:#58665d;";
    const aviso = criarElementoLigfood("div", "");
    aviso.style.cssText = "padding:13px 15px;margin:14px 0;border:1px solid #cfe5d5;border-radius:12px;background:#f0f8f2;color:#245c36;line-height:1.5;";
    aviso.textContent = "O checkout já calcula a rota real de motocicleta e aplica automaticamente este limite. As tarifas continuam sendo definidas por bairro; os polígonos do mapa não substituem a verificação da rota.";

    const formulario = criarElementoLigfood("form", "");
    formulario.style.cssText = "display:grid;gap:12px;padding:16px;border:1px solid #dce8df;border-radius:14px;background:#fff;";
    const rotulo = criarElementoLigfood("label", "", "Limite máximo da rota (km)");
    rotulo.style.cssText = "display:grid;gap:7px;color:#33483a;font-weight:700;";
    const campo = document.createElement("input");
    campo.type = "number";
    campo.min = "1";
    campo.max = "50";
    campo.step = "0.5";
    campo.inputMode = "decimal";
    campo.required = true;
    campo.style.cssText = "box-sizing:border-box;width:100%;min-height:48px;padding:12px;border:1px solid #bdcfc1;border-radius:9px;background:#fff;font-size:18px;";
    rotulo.appendChild(campo);
    const mensagem = criarElementoLigfood("p", "");
    mensagem.setAttribute("role", "status");
    mensagem.setAttribute("aria-live", "polite");
    mensagem.style.cssText = "margin:0;line-height:1.5;font-weight:700;";
    const botaoSalvar = criarElementoLigfood("button", "botao-principal", "Salvar limite de cobertura");
    botaoSalvar.type = "submit";
    botaoSalvar.style.cssText = "min-height:48px;width:100%;";
    const botaoAtualizar = criarElementoLigfood("button", "botao-secundario", "↻ Recarregar configuração");
    botaoAtualizar.type = "button";
    botaoAtualizar.style.cssText = "min-height:44px;width:100%;";
    formulario.append(rotulo, botaoSalvar, botaoAtualizar, mensagem);

    async function carregar() {
      const banco = obterBancoLigfood();
      if (!banco) throw new Error("Conexão com o sistema indisponível.");
      const { data: authData, error: authError } = await banco.auth.getUser();
      if (authError || !authData?.user || !(await verificarMasterLigfood(authData.user))) {
        throw new Error("Acesso não autorizado. Entre novamente no painel Master.");
      }
      const { data, error } = await banco
        .from("ligfood_configuracao_cobertura_entrega")
        .select("limite_rota_km,atualizado_em")
        .eq("id", 1)
        .single();
      if (error) throw error;
      campo.value = Number(data.limite_rota_km).toString();
      mensagem.style.color = "#176b39";
      mensagem.textContent = "Limite atual salvo: " + Number(data.limite_rota_km).toLocaleString("pt-BR") + " km.";
    }

    formulario.addEventListener("submit", async evento => {
      evento.preventDefault();
      const limite = Number(campo.value);
      if (!Number.isFinite(limite) || limite < 1 || limite > 50 || Math.round(limite * 2) !== limite * 2) {
        mensagem.style.color = "#b42318";
        mensagem.textContent = "Informe um limite entre 1 e 50 km, em passos de 0,5 km.";
        return;
      }
      const banco = obterBancoLigfood();
      botaoSalvar.disabled = true;
      mensagem.style.color = "#52665a";
      mensagem.textContent = "Salvando configuração...";
      try {
        const { data: authData, error: authError } = await banco.auth.getUser();
        if (authError || !authData?.user || !(await verificarMasterLigfood(authData.user))) {
          throw new Error("Acesso não autorizado. Entre novamente no painel Master.");
        }
        const { data, error } = await banco
          .from("ligfood_configuracao_cobertura_entrega")
          .update({
            limite_rota_km: limite,
            atualizado_em: new Date().toISOString(),
            atualizado_por: authData.user.id
          })
          .eq("id", 1)
          .select("limite_rota_km")
          .single();
        if (error) throw error;
        campo.value = Number(data.limite_rota_km).toString();
        mensagem.style.color = "#176b39";
        mensagem.textContent = "✓ Limite salvo: " + Number(data.limite_rota_km).toLocaleString("pt-BR") + " km. O checkout já aplica este limite à rota real de moto.";
      } catch (erro) {
        mensagem.style.color = "#b42318";
        mensagem.textContent = erro.message || "Não foi possível salvar o limite.";
      } finally {
        botaoSalvar.disabled = false;
      }
    });
    botaoAtualizar.addEventListener("click", () => {
      botaoAtualizar.disabled = true;
      carregar().catch(erro => {
        mensagem.style.color = "#b42318";
        mensagem.textContent = erro.message || "Não foi possível carregar a configuração.";
      }).finally(() => { botaoAtualizar.disabled = false; });
    });

    area.append(voltar, titulo, descricao, aviso, formulario);
    carregar().catch(erro => {
      mensagem.style.color = "#b42318";
      mensagem.textContent = erro.message || "Não foi possível carregar a configuração.";
    });
  }
  prepararPainelCoberturaEntrega(areaCoberturaEntrega);

  // Campanhas — gestão integrada ao banco principal, exclusiva do Master.
  function prepararPainelCampanhas(area) {
    const banco = obterBancoLigfood();
    const voltar = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
    voltar.type = "button";
    voltar.style.cssText = "display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
    voltar.addEventListener("click", mostrarMenu);

    const titulo = criarElementoLigfood("h2", "", "🎯 Gestão de Campanhas e Cupons");
    titulo.style.cssText = "margin:8px 0;color:#126b36;";
    const descricao = criarElementoLigfood("p", "", "Crie campanhas, defina quem financia o desconto e escolha os restaurantes participantes. Toda campanha começa em rascunho e só fica disponível após ativação pelo Master.");
    descricao.style.cssText = "line-height:1.6;color:#58665d;";
    const aviso = criarElementoLigfood("div", "");
    aviso.style.cssText = "padding:13px 15px;margin:14px 0;border:1px solid #b9d9c2;border-radius:12px;background:#f0faf2;color:#245b35;font-weight:600;line-height:1.5;";
    aviso.textContent = "CONTROLE MASTER — campanhas e cupons são cadastrados aqui. O cupom fica pausado até o Master ativar a campanha.";

    const formulario = criarElementoLigfood("form", "");
    formulario.style.cssText = "display:grid;gap:12px;padding:16px;border:1px solid #dce8df;border-radius:14px;background:#fff;";
    const tituloForm = criarElementoLigfood("h3", "", "➕ Nova campanha");
    tituloForm.style.cssText = "margin:0;color:#176b39;";
    const ajuda = criarElementoLigfood("p", "", "Preencha os dados abaixo. O orçamento será dividido igualmente entre os restaurantes selecionados; a divisão de financiamento será aplicada a cada participante.");
    ajuda.style.cssText = "margin:0;color:#68766d;font-size:13px;line-height:1.5;";

    function campo(rotulo, tipo, opcoes) {
      const grupo = criarElementoLigfood("label", "");
      grupo.style.cssText = "display:grid;gap:6px;color:#33483a;font-weight:700;font-size:14px;";
      const nome = criarElementoLigfood("span", "", rotulo);
      let entrada;
      if (tipo === "select") {
        entrada = document.createElement("select");
        (opcoes || []).forEach(op => {
          const option = document.createElement("option");
          option.value = op.value;
          option.textContent = op.label;
          entrada.appendChild(option);
        });
      } else {
        entrada = document.createElement("input");
        entrada.type = tipo;
      }
      entrada.style.cssText = "box-sizing:border-box;width:100%;min-height:44px;padding:10px 12px;border:1px solid #bdcfc1;border-radius:9px;background:#fff;color:#24352a;font-size:16px;";
      grupo.append(nome, entrada);
      return { grupo, entrada };
    }

    const nomeCampanha = campo("Nome da campanha", "text");
    nomeCampanha.entrada.maxLength = 100;
    nomeCampanha.entrada.placeholder = "Ex.: Boas-vindas LIGFOOD";
    nomeCampanha.entrada.required = true;
    const descricaoCampanha = campo("Descrição (opcional)", "text");
    descricaoCampanha.entrada.maxLength = 240;
    descricaoCampanha.entrada.placeholder = "Explique o objetivo da promoção";
    const codigoCupom = campo("Código do cupom", "text");
    codigoCupom.entrada.maxLength = 40;
    codigoCupom.entrada.minLength = 3;
    codigoCupom.entrada.placeholder = "EX.: BEMVINDO10";
    codigoCupom.entrada.autocapitalize = "characters";
    codigoCupom.entrada.autocomplete = "off";
    codigoCupom.entrada.required = true;
    const tipoBeneficio = campo("Tipo de desconto", "select", [
      { value: "percentual", label: "Desconto em percentual (%)" },
      { value: "valor_fixo", label: "Desconto em reais (R$)" },
      { value: "entrega_gratis", label: "Entrega grátis" }
    ]);
    const valorBeneficio = campo("Valor do desconto", "number");
    tipoBeneficio.entrada.addEventListener("change", () => {
      const rotulo = valorBeneficio.grupo.querySelector("span");
      if (rotulo) {
        rotulo.textContent = tipoBeneficio.entrada.value === "entrega_gratis"
          ? "Valor máximo da taxa de entrega coberta (R$)"
          : tipoBeneficio.entrada.value === "percentual"
            ? "Percentual de desconto (%)"
            : "Valor do desconto (R$)";
      }
    });
    valorBeneficio.entrada.min = "0.01";
    valorBeneficio.entrada.step = "0.01";
    valorBeneficio.entrada.required = true;
    const pedidoMinimo = campo("Pedido mínimo (R$)", "number");
    pedidoMinimo.entrada.min = "0";
    pedidoMinimo.entrada.step = "0.01";
    pedidoMinimo.entrada.value = "0";
    const descontoMaximo = campo("Desconto máximo (R$) — opcional, para percentual", "number");
    descontoMaximo.entrada.min = "0.01";
    descontoMaximo.entrada.step = "0.01";
    const orcamento = campo("Orçamento total da campanha (R$)", "number");
    orcamento.entrada.min = "0.01";
    orcamento.entrada.step = "0.01";
    orcamento.entrada.required = true;
    const financiamento = campo("Quem financia o desconto?", "select", [
      { value: "ligfood", label: "100% LIGFOOD" },
      { value: "restaurante", label: "100% restaurante" },
      { value: "compartilhado", label: "Compartilhado entre LIGFOOD e restaurante" },
      { value: "master", label: "100% patrocínio do Master (compromisso a pagar)" }
    ]);
    const percentualLigfood = campo("Parte do orçamento paga pelo LIGFOOD (%)", "number");
    percentualLigfood.entrada.min = "0";
    percentualLigfood.entrada.max = "100";
    percentualLigfood.entrada.step = "1";
    percentualLigfood.entrada.value = "50";
    const inicio = campo("Início da campanha", "datetime-local");
    inicio.entrada.required = true;
    const encerramento = campo("Encerramento da campanha", "datetime-local");
    encerramento.entrada.required = true;
    const limite = campo("Limite total de utilizações (opcional)", "number");
    limite.entrada.min = "1";
    limite.entrada.step = "1";

    const restaurantesTitulo = criarElementoLigfood("strong", "", "Restaurantes participantes");
    restaurantesTitulo.style.cssText = "color:#176b39;margin-top:4px;";
    const restaurantesAjuda = criarElementoLigfood("p", "", "Selecione pelo menos um restaurante ativo. O orçamento será repartido igualmente entre os selecionados.");
    restaurantesAjuda.style.cssText = "margin:0;color:#68766d;font-size:13px;";
    const listaRestaurantes = criarElementoLigfood("div", "");
    listaRestaurantes.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:8px;padding:10px;border:1px solid #e0e9e2;border-radius:10px;max-height:260px;overflow:auto;";
    const estadoRestaurantes = criarElementoLigfood("p", "", "Carregando restaurantes...");
    estadoRestaurantes.style.cssText = "margin:0;color:#68766d;font-size:13px;";
    const mensagem = criarElementoLigfood("p", "");
    mensagem.style.cssText = "margin:0;font-weight:700;line-height:1.5;";
    const botaoSalvar = criarElementoLigfood("button", "botao-principal", "Salvar campanha em rascunho");
    botaoSalvar.type = "submit";
    botaoSalvar.style.cssText = "min-height:48px;width:100%;font-weight:700;";
    [
      nomeCampanha.grupo, descricaoCampanha.grupo, codigoCupom.grupo,
      tipoBeneficio.grupo, valorBeneficio.grupo, pedidoMinimo.grupo,
      descontoMaximo.grupo, orcamento.grupo, financiamento.grupo,
      percentualLigfood.grupo, inicio.grupo, encerramento.grupo,
      limite.grupo
    ].forEach(el => formulario.appendChild(el));
    formulario.append(restaurantesTitulo, restaurantesAjuda, estadoRestaurantes, listaRestaurantes, mensagem, botaoSalvar);

    function atualizarCamposFinanciamento() {
      percentualLigfood.grupo.style.display = financiamento.entrada.value === "compartilhado" ? "grid" : "none";
    }
    financiamento.entrada.addEventListener("change", atualizarCamposFinanciamento);
    atualizarCamposFinanciamento();

    function reaisParaCentavos(valor) {
      return Math.round(Number(valor || 0) * 100);
    }
    function formatarReais(valor) {
      return Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    }
    function textoStatus(status) {
      return ({ rascunho: "Rascunho", ativa: "Ativa", pausada: "Pausada", encerrada: "Encerrada", cancelada: "Cancelada" })[status] || status;
    }

    async function carregarRestaurantesCampanha() {
      if (!banco) {
        estadoRestaurantes.textContent = "Conexão com o banco indisponível.";
        return;
      }
      try {
        const { data, error } = await banco.from("restaurantes")
          .select("id,nome").eq("ativo", true).is("arquivado_em", null).order("nome");
        if (error) throw error;
        listaRestaurantes.replaceChildren();
        if (!data?.length) {
          estadoRestaurantes.textContent = "Nenhum restaurante ativo disponível.";
          return;
        }
        estadoRestaurantes.textContent = "Marque os restaurantes que participarão:";
        data.forEach(restaurante => {
          const label = document.createElement("label");
          label.style.cssText = "display:flex;align-items:center;gap:9px;padding:9px;border:1px solid #e0e9e2;border-radius:9px;font-size:14px;color:#33483a;";
          const check = document.createElement("input");
          check.type = "checkbox";
          check.value = String(restaurante.id);
          check.style.cssText = "width:18px;height:18px;flex:0 0 auto;";
          const texto = document.createElement("span");
          texto.textContent = restaurante.nome || ("Restaurante #" + restaurante.id);
          label.append(check, texto);
          listaRestaurantes.appendChild(label);
        });
      } catch (erro) {
        console.error("Erro ao carregar restaurantes para campanhas:", erro);
        estadoRestaurantes.textContent = "Não foi possível carregar os restaurantes. Atualize a tela e tente novamente.";
      }
    }

    async function carregarCampanhas() {
      if (!banco) return;
      tabelaCorpo.replaceChildren();
      const carregando = document.createElement("tr");
      const celulaCarregando = document.createElement("td");
      celulaCarregando.colSpan = 7;
      celulaCarregando.textContent = "Carregando campanhas...";
      celulaCarregando.style.cssText = "padding:18px;text-align:center;color:#68766d;";
      carregando.appendChild(celulaCarregando);
      tabelaCorpo.appendChild(carregando);
      try {
        const { data: campanhas, error } = await banco.from("ligfood_campanhas")
          .select("*").order("criado_em", { ascending: false });
        if (error) throw error;
        const ids = (campanhas || []).map(c => c.id);
        const [cuponsResp, destinosResp] = ids.length ? await Promise.all([
          banco.from("ligfood_cupons").select("id,campanha_id,codigo,status,utilizacoes,limite_utilizacoes").in("campanha_id", ids),
          banco.from("ligfood_campanhas_destinos").select("campanha_id,restaurante_id,orcamento_destinado").in("campanha_id", ids)
        ]) : [{ data: [], error: null }, { data: [], error: null }];
        if (cuponsResp.error) throw cuponsResp.error;
        if (destinosResp.error) throw destinosResp.error;
        const [cupons, destinos] = [cuponsResp.data || [], destinosResp.data || []];
        tabelaCorpo.replaceChildren();
        if (!campanhas?.length) {
          const tr = document.createElement("tr");
          const td = document.createElement("td");
          td.colSpan = 7;
          td.textContent = "Nenhuma campanha cadastrada ainda.";
          td.style.cssText = "padding:18px;text-align:center;color:#68766d;";
          tr.appendChild(td);
          tabelaCorpo.appendChild(tr);
          resumoCampanhas.textContent = "Nenhuma campanha cadastrada.";
          return;
        }
        const ativas = campanhas.filter(c => c.status === "ativa").length;
        resumoCampanhas.textContent = campanhas.length + " campanha(s) · " + ativas + " ativa(s)";
        campanhas.forEach(campanha => {
          const cupom = cupons.find(c => c.campanha_id === campanha.id);
          const participantes = destinos.filter(d => d.campanha_id === campanha.id).length;
          const tr = document.createElement("tr");
          const valores = [
            (campanha.nome || "Campanha") + (cupom ? "\nCupom: " + cupom.codigo : ""),
            (campanha.tipo === "percentual" ? campanha.valor_beneficio + "%" : formatarReais(campanha.valor_beneficio)),
            campanha.financiamento === "ligfood" ? "LIGFOOD" : campanha.financiamento === "restaurante" ? "Restaurante" : campanha.financiamento === "master" ? "Master — a pagar" : "Compartilhado",
            String(participantes),
            formatarReais(campanha.orcamento),
            textoStatus(campanha.status)
          ];
          valores.forEach((valor, i) => {
            const td = document.createElement("td");
            td.textContent = valor;
            td.style.cssText = "padding:11px;border-bottom:1px solid #e5ece7;color:#34483a;white-space:pre-line;vertical-align:top;";
            tr.appendChild(td);
          });
          const tdAcoes = document.createElement("td");
          tdAcoes.style.cssText = "padding:10px;border-bottom:1px solid #e5ece7;min-width:170px;";
          const acao = document.createElement("button");
          acao.type = "button";
          acao.style.cssText = "min-height:38px;padding:8px 12px;border:1px solid #168a45;border-radius:8px;background:#edf8f0;color:#176b39;font-weight:700;";
          if (campanha.status === "rascunho" || campanha.status === "pausada") {
            acao.textContent = "Ativar campanha";
            acao.addEventListener("click", () => alterarStatusCampanha(campanha.id, "ativa"));
          } else if (campanha.status === "ativa") {
            acao.textContent = "Pausar campanha";
            acao.addEventListener("click", () => alterarStatusCampanha(campanha.id, "pausada"));
          } else {
            acao.textContent = "Campanha encerrada";
            acao.disabled = true;
          }
          tdAcoes.appendChild(acao);
          tr.appendChild(tdAcoes);
          tabelaCorpo.appendChild(tr);
        });
      } catch (erro) {
        console.error("Erro ao carregar campanhas:", erro);
        tabelaCorpo.replaceChildren();
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 7;
        td.textContent = "Não foi possível carregar as campanhas: " + (erro.message || "erro de conexão");
        td.style.cssText = "padding:18px;color:#a12622;";
        tr.appendChild(td);
        tabelaCorpo.appendChild(tr);
      }
    }

    const tituloPatrocinios = criarElementoLigfood("h3", "", "Compromissos do patrocínio Master");
    tituloPatrocinios.style.cssText = "margin:24px 0 8px;color:#176b39;";
    const ajudaPatrocinios = criarElementoLigfood("p", "", "Valores patrocinados pelo Master ficam registrados separadamente do Fundo Central. Marque como pago somente depois de realizar o pagamento.");
    ajudaPatrocinios.style.cssText = "margin:0 0 10px;color:#68766d;line-height:1.5;";
    const listaPatrocinios = criarElementoLigfood("div", "");
    listaPatrocinios.style.cssText = "display:grid;gap:10px;";

    async function carregarPatrociniosMaster() {
      listaPatrocinios.replaceChildren();
      const carregando = criarElementoLigfood("p", "", "Carregando compromissos...");
      listaPatrocinios.appendChild(carregando);
      try {
        const { data, error } = await banco.from("ligfood_patrocinios_master_lancamentos")
          .select("id,campanha_id,pedido_id,restaurante_id,valor,valor_recuperavel,status,criado_em,pago_em,cupom_utilizacao_id")
          .order("criado_em", { ascending: false });
        if (error) throw error;
        listaPatrocinios.replaceChildren();
        if (!data?.length) {
          listaPatrocinios.textContent = "Nenhum compromisso de patrocínio registrado até agora.";
          return;
        }
        const totais = data.reduce((acc, item) => {
          acc[item.status] = (acc[item.status] || 0) + Number(item.valor || 0);
          return acc;
        }, {});
        const resumo = criarElementoLigfood("strong", "",
          "Pendente: " + dinheiroLigfood(totais.pendente || 0) +
          " · Pago: " + dinheiroLigfood(totais.pago || 0) +
          " · A recuperar: " + dinheiroLigfood(totais.estorno_pendente || 0) +
          " · Cancelado: " + dinheiroLigfood(totais.cancelado || 0));
        resumo.style.cssText = "color:#245c36;line-height:1.5;";
        listaPatrocinios.appendChild(resumo);
        data.forEach(item => {
          const cartao = criarElementoLigfood("section", "");
          cartao.style.cssText = "display:grid;gap:7px;padding:13px;border:1px solid #dce8df;border-radius:12px;background:#fff;";
          const tituloItem = criarElementoLigfood("strong", "",
            "Pedido #" + item.pedido_id + " · " + dinheiroLigfood(item.valor));
          tituloItem.style.color = "#245c36";
          const detalhe = criarElementoLigfood("span", "",
            "Restaurante ID " + item.restaurante_id + " · Campanha #" + item.campanha_id);
          const status = criarElementoLigfood("span", "",
            item.status === "pendente" ? "Pagamento pendente — compromisso a pagar" :
            item.status === "pago" ? "Pago" : item.status === "estorno_pendente" ? "Pago anteriormente — valor a recuperar: " + dinheiroLigfood(item.valor_recuperavel || item.valor) : "Cancelado");
          status.style.cssText = "font-weight:700;color:" + (item.status === "pendente" ? "#9a5b00" : item.status === "pago" ? "#16703a" : "#68766d") + ";";
          cartao.append(tituloItem, detalhe, status);
          if (item.status === "pendente") {
            const pagar = criarElementoLigfood("button", "botao-secundario", "Registrar pagamento realizado");
            pagar.type = "button";
            pagar.style.cssText = "min-height:42px;padding:9px 12px;border:1px solid #168a45;border-radius:9px;background:#edf8f0;color:#176b39;font-weight:700;";
            pagar.addEventListener("click", async () => {
              if (!window.confirm("Confirma que este compromisso de " + dinheiroLigfood(item.valor) + " já foi pago de verdade?")) return;
              pagar.disabled = true;
              pagar.textContent = "Registrando...";
              try {
                const { data: pagamentoResp, error: erroPagamento } = await banco.rpc("ligfood_master_registrar_pagamento_patrocinio", {
                  p_lancamento_id: item.id
                });
                if (erroPagamento) throw erroPagamento;
                if (!pagamentoResp?.ok) throw new Error(pagamentoResp?.mensagem || "Não foi possível confirmar o pagamento.");
                await carregarPatrociniosMaster();
              } catch (erro) {
                console.error("Erro ao registrar pagamento do patrocínio:", erro);
                status.textContent = "Não foi possível registrar: " + (erro.message || "erro inesperado");
                pagar.disabled = false;
                pagar.textContent = "Tentar novamente";
              }
            });
            cartao.appendChild(pagar);
          }
          listaPatrocinios.appendChild(cartao);
        });
      } catch (erro) {
        console.error("Erro ao carregar compromissos do Master:", erro);
        listaPatrocinios.textContent = "Não foi possível carregar os compromissos: " + (erro.message || "erro de conexão");
      }
    }

    async function alterarStatusCampanha(id, novoStatus) {
      if (!banco) return;
      const acao = novoStatus === "ativa" ? "ativar" : "pausar";
      if (!window.confirm("Confirma " + acao + " esta campanha?")) return;
      try {
        const statusCupom = novoStatus === "ativa" ? "ativo" : "pausado";
        if (novoStatus === "ativa") {
          const { data: cuponsVinculados, error: erroBuscarCupons } = await banco.from("ligfood_cupons")
            .select("id").eq("campanha_id", id);
          if (erroBuscarCupons) throw erroBuscarCupons;
          if (!cuponsVinculados || cuponsVinculados.length !== 1) {
            throw new Error("Esta campanha precisa ter exatamente um cupom cadastrado antes de ser ativada.");
          }
          const { error: erroCupom } = await banco.from("ligfood_cupons")
            .update({ status: statusCupom }).eq("campanha_id", id);
          if (erroCupom) throw erroCupom;
          const { error: erroCampanha } = await banco.from("ligfood_campanhas")
            .update({ status: novoStatus }).eq("id", id);
          if (erroCampanha) throw erroCampanha;
        } else {
          const { error: erroCampanha } = await banco.from("ligfood_campanhas")
            .update({ status: novoStatus }).eq("id", id);
          if (erroCampanha) throw erroCampanha;
          const { error: erroCupom } = await banco.from("ligfood_cupons")
            .update({ status: statusCupom }).eq("campanha_id", id);
          if (erroCupom) throw erroCupom;
        }
        mensagem.textContent = "Campanha " + (novoStatus === "ativa" ? "ativada" : "pausada") + ".";
        mensagem.style.color = "#16703a";
        await carregarCampanhas();
        await carregarPatrociniosMaster();
      } catch (erro) {
        console.error("Erro ao alterar campanha:", erro);
        mensagem.textContent = "Não foi possível alterar a campanha: " + (erro.message || "erro inesperado");
        mensagem.style.color = "#b42318";
      }
    }

    formulario.addEventListener("submit", async evento => {
      evento.preventDefault();
      if (!banco) {
        mensagem.textContent = "Conexão com o banco indisponível.";
        mensagem.style.color = "#b42318";
        return;
      }
      const selecionados = Array.from(listaRestaurantes.querySelectorAll('input[type="checkbox"]:checked'));
      const codigo = codigoCupom.entrada.value.trim().toUpperCase().replace(/\s+/g, "");
      const totalCentavos = reaisParaCentavos(orcamento.entrada.value);
      const percentual = Number(percentualLigfood.entrada.value);
      const dataInicio = new Date(inicio.entrada.value);
      const dataFim = new Date(encerramento.entrada.value);
      const valor = Number(valorBeneficio.entrada.value);
      const minimo = Number(pedidoMinimo.entrada.value || 0);
      const maximo = descontoMaximo.entrada.value ? Number(descontoMaximo.entrada.value) : null;
      const limiteUsos = limite.entrada.value ? Number(limite.entrada.value) : null;
      if (!nomeCampanha.entrada.value.trim() || codigo.length < 3 || !selecionados.length || totalCentavos <= 0 || !Number.isFinite(valor) || valor <= 0) {
        mensagem.textContent = "Preencha nome, código, desconto, orçamento e selecione pelo menos um restaurante.";
        mensagem.style.color = "#b42318";
        return;
      }
      if (!Number.isFinite(dataInicio.getTime()) || !Number.isFinite(dataFim.getTime()) || dataFim <= dataInicio) {
        mensagem.textContent = "Confira as datas: o encerramento precisa ser posterior ao início.";
        mensagem.style.color = "#b42318";
        return;
      }
      if (tipoBeneficio.entrada.value === "percentual" && valor > 100) {
        mensagem.textContent = "O desconto percentual não pode ultrapassar 100%.";
        mensagem.style.color = "#b42318";
        return;
      }
      if (tipoBeneficio.entrada.value === "percentual" && maximo !== null && maximo <= 0) {
        mensagem.textContent = "O desconto máximo deve ser maior que zero.";
        mensagem.style.color = "#b42318";
        return;
      }
      if (totalCentavos < selecionados.length) {
        mensagem.textContent = "O orçamento precisa reservar pelo menos R$ 0,01 para cada restaurante participante.";
        mensagem.style.color = "#b42318";
        return;
      }
      if (financiamento.entrada.value === "compartilhado" && (!Number.isFinite(percentual) || percentual <= 0 || percentual >= 100)) {
        mensagem.textContent = "No financiamento compartilhado, LIGFOOD e restaurante precisam contribuir. Use um percentual entre 1% e 99%; para 100% de uma parte, escolha o financiamento exclusivo correspondente.";
        mensagem.style.color = "#b42318";
        return;
      }
      if (limiteUsos !== null && (!Number.isInteger(limiteUsos) || limiteUsos < 1)) {
        mensagem.textContent = "O limite de utilizações deve ser um número inteiro positivo.";
        mensagem.style.color = "#b42318";
        return;
      }
      botaoSalvar.disabled = true;
      botaoSalvar.textContent = "SALVANDO...";
      mensagem.textContent = "Salvando campanha em rascunho...";
      mensagem.style.color = "#58665d";
      try {
        const { data: cupomExistente, error: erroConsulta } = await banco.from("ligfood_cupons")
          .select("id").eq("codigo", codigo).maybeSingle();
        if (erroConsulta) throw erroConsulta;
        if (cupomExistente) throw new Error("Este código de cupom já está cadastrado. Escolha outro.");

        const { data: usuarioResp } = await banco.auth.getUser();
        const usuarioId = usuarioResp?.user?.id || null;
        const basePorRestaurante = Math.floor(totalCentavos / selecionados.length);
        let restante = totalCentavos;
        const destinos = selecionados.map((check, indice) => {
          const parcela = indice === selecionados.length - 1 ? restante : basePorRestaurante;
          restante -= parcela;
          let valorLigfood = 0;
          let valorRestaurante = 0;
          let valorMaster = 0;
          if (financiamento.entrada.value === "ligfood") valorLigfood = parcela;
          else if (financiamento.entrada.value === "restaurante") valorRestaurante = parcela;
          else if (financiamento.entrada.value === "master") valorMaster = parcela;
          else {
            valorLigfood = Math.round(parcela * percentual / 100);
            valorRestaurante = parcela - valorLigfood;
          }
          return {
            restaurante_id: Number(check.value),
            orcamento_destinado: parcela / 100,
            valor_ligfood: valorLigfood / 100,
            valor_restaurante: valorRestaurante / 100,
            valor_master: valorMaster / 100
          };
        });

        const { data: campanhaId, error: erroCriacao } = await banco.rpc("ligfood_criar_campanha_master", {
          p_campanha: {
            nome: nomeCampanha.entrada.value.trim(),
            descricao: descricaoCampanha.entrada.value.trim() || null,
            tipo: tipoBeneficio.entrada.value,
            financiamento: financiamento.entrada.value,
            valor_beneficio: valor,
            pedido_minimo: minimo,
            desconto_maximo: maximo,
            orcamento: totalCentavos / 100,
            inicio_em: dataInicio.toISOString(),
            encerramento_em: dataFim.toISOString()
          },
          p_cupom: {
            codigo,
            descricao: descricaoCampanha.entrada.value.trim() || null,
            inicio_em: dataInicio.toISOString(),
            encerramento_em: dataFim.toISOString(),
            limite_utilizacoes: limiteUsos
          },
          p_destinos: destinos
        });
        if (erroCriacao) throw erroCriacao;

        mensagem.textContent = "Campanha e cupom cadastrados em rascunho. Nada foi ativado e nenhum desconto foi liberado.";
        mensagem.style.color = "#16703a";
        formulario.reset();
        percentualLigfood.entrada.value = "50";
        atualizarCamposFinanciamento();
        await carregarCampanhas();
      } catch (erro) {
        console.error("Erro ao salvar campanha:", erro);
        mensagem.textContent = erro.message || "Não foi possível salvar a campanha.";
        mensagem.style.color = "#b42318";
      } finally {
        botaoSalvar.disabled = false;
        botaoSalvar.textContent = "Salvar campanha em rascunho";
      }
    });

    const resumoCampanhas = criarElementoLigfood("p", "", "Carregando campanhas...");
    resumoCampanhas.style.cssText = "margin:18px 0 8px;color:#176b39;font-weight:700;";
    const tituloTabela = criarElementoLigfood("h3", "", "📋 Campanhas cadastradas");
    tituloTabela.style.cssText = "margin:10px 0;color:#176b39;";
    const tabelaArea = criarElementoLigfood("div", "");
    tabelaArea.style.cssText = "width:100%;overflow-x:auto;border:1px solid #e0e9e2;border-radius:12px;background:#fff;";
    const tabela = document.createElement("table");
    tabela.style.cssText = "width:100%;min-width:860px;border-collapse:collapse;";
    const cabecalho = document.createElement("thead");
    const linha = document.createElement("tr");
    ["Campanha / cupom", "Benefício", "Financiamento", "Restaurantes", "Orçamento", "Situação", "Ação"].forEach(texto => {
      const th = document.createElement("th");
      th.textContent = texto;
      th.style.cssText = "padding:12px;text-align:left;background:#f2f8f3;color:#176b39;border-bottom:1px solid #dce8df;";
      linha.appendChild(th);
    });
    cabecalho.appendChild(linha);
    const tabelaCorpo = document.createElement("tbody");
    tabela.append(cabecalho, tabelaCorpo);
    tabelaArea.appendChild(tabela);

    area.replaceChildren(voltar, titulo, descricao, aviso, tituloForm, ajuda, formulario, resumoCampanhas, tituloPatrocinios, ajudaPatrocinios, listaPatrocinios, tituloTabela, tabelaArea);
    // Mantém o formulário visualmente agrupado e a tabela independente.
    formulario.insertBefore(tituloForm, formulario.firstChild);
    formulario.insertBefore(ajuda, tituloForm.nextSibling);
    carregarRestaurantesCampanha();
    carregarCampanhas();
    carregarPatrociniosMaster();
  }
  prepararPainelCampanhas(areaCampanhas);

  // Tarifas por bairro e km: valores independentes para cliente e entregador.
  function prepararPainelTaxasBairro(area) {
    const voltar=criarElementoLigfood("button","botao-secundario","← Voltar ao menu");
    voltar.type="button";
    voltar.style.cssText="display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
    voltar.addEventListener("click",mostrarMenu);
    const titulo=criarElementoLigfood("h2","","🛵 Tarifas por bairro e quilômetro");
    titulo.style.cssText="margin:8px 0;color:#126b36;";
    const descricao=criarElementoLigfood("p","","Cadastre uma vez quanto o cliente paga e quanto o entregador recebe em cada bairro e faixa de distância. O LIGFOOD calcula a rota de moto.");
    descricao.style.cssText="line-height:1.6;color:#58665d;";
    const aviso=criarElementoLigfood("div","");
    aviso.style.cssText="padding:13px 15px;margin:14px 0;border:1px solid #cfe5d5;border-radius:12px;background:#f0f8f2;color:#245c36;line-height:1.5;";
    aviso.textContent="A tarifa do cliente e o valor do entregador são independentes. A faixa usada é arredondada para o próximo quilômetro completo.";
    const formulario=criarElementoLigfood("form","");
    formulario.style.cssText="display:grid;gap:10px;padding:15px;border:1px solid #dce8df;border-radius:14px;background:#fff;";
    function criarCampoTarifa(rotuloTexto,tipo,placeholder,min,step) {
      const grupo=criarElementoLigfood("label","");
      grupo.style.cssText="display:grid;gap:6px;color:#34483a;font-weight:700;";
      const rotulo=criarElementoLigfood("span","",rotuloTexto);
      const campo=document.createElement("input");
      campo.type=tipo; campo.required=true; campo.placeholder=placeholder;
      campo.style.cssText="width:100%;box-sizing:border-box;min-height:46px;padding:11px;border:1px solid #cbd8ce;border-radius:9px;font-size:16px;background:#fff;";
      if(min!==undefined)campo.min=String(min);
      if(step)campo.step=step;
      grupo.append(rotulo,campo); formulario.appendChild(grupo);
      return campo;
    }
    const bairro=criarCampoTarifa("Bairro / área","text","Ex.: Bonsucesso");
    bairro.maxLength=120;
    const km=criarCampoTarifa("Distância (km)","number","Ex.: 1",1,"1");
    const taxaCliente=criarCampoTarifa("Taxa cobrada do cliente (R$)","number","Ex.: 5,00",0,"0.01");
    const valorEntregador=criarCampoTarifa("Valor pago ao entregador (R$)","number","Ex.: 7,00",0.01,"0.01");
    const mensagem=criarElementoLigfood("p","");
    mensagem.setAttribute("role","status");
    mensagem.style.cssText="margin:0;font-weight:700;line-height:1.45;";
    const salvar=criarElementoLigfood("button","botao-principal","Salvar tarifa");
    salvar.type="submit"; salvar.style.minHeight="48px";
    formulario.append(salvar,mensagem);
    const tituloLista=criarElementoLigfood("h3","","Tarifas cadastradas");
    tituloLista.style.cssText="margin:24px 0 10px;color:#176b39;";
    const lista=criarElementoLigfood("div","");
    lista.style.cssText="display:grid;gap:10px;";
    let editando=null;

    async function carregar() {
      const banco=obterBancoLigfood();
      const {data,error}=await banco.from("ligfood_tarifas_entrega_km")
        .select("id,bairro,km,taxa_cliente,valor_entregador,ativo")
        .order("bairro",{ascending:true}).order("km",{ascending:true});
      if(error)throw error;
      lista.replaceChildren();
      if(!data?.length){lista.textContent="Nenhuma tarifa por km cadastrada. Cadastre a primeira acima.";return;}
      data.forEach(item=>{
        const cartao=criarElementoLigfood("section","");
        cartao.style.cssText="display:grid;gap:7px;padding:13px;border:1px solid #dce8df;border-radius:12px;background:#fff;";
        const nome=criarElementoLigfood("strong","",item.bairro+" · "+item.km+" km");
        nome.style.color="#245c36";
        const valores=criarElementoLigfood("span","","Cliente: "+dinheiroLigfood(item.taxa_cliente)+" | Entregador: "+dinheiroLigfood(item.valor_entregador));
        const situacao=criarElementoLigfood("small","",item.ativo?"Tarifa ativa":"Tarifa inativa");
        const acoes=criarElementoLigfood("div","");
        acoes.style.cssText="display:flex;gap:8px;flex-wrap:wrap;";
        const editar=criarElementoLigfood("button","botao-secundario","Editar");
        editar.type="button";
        editar.addEventListener("click",()=>{
          editando=item.id; bairro.value=item.bairro; km.value=String(item.km);
          taxaCliente.value=Number(item.taxa_cliente).toFixed(2);
          valorEntregador.value=Number(item.valor_entregador).toFixed(2);
          salvar.textContent="Atualizar tarifa";
          formulario.scrollIntoView({behavior:"smooth",block:"center"});
        });
        const alternar=criarElementoLigfood("button","botao-secundario",item.ativo?"Desativar":"Ativar");
        alternar.type="button";
        alternar.addEventListener("click",async()=>{
          alternar.disabled=true;
          const {error:erro}=await obterBancoLigfood().from("ligfood_tarifas_entrega_km")
            .update({ativo:!item.ativo,atualizado_em:new Date().toISOString()}).eq("id",item.id);
          if(erro){mensagem.textContent="Erro: "+erro.message;alternar.disabled=false;return;}
          await carregar();
        });
        acoes.append(editar,alternar); cartao.append(nome,valores,situacao,acoes); lista.appendChild(cartao);
      });
    }
    formulario.addEventListener("submit",async evento=>{
      evento.preventDefault();
      const nome=bairro.value.trim(),faixa=Number(km.value);
      const cliente=Number(taxaCliente.value),entregador=Number(valorEntregador.value);
      if(nome.length<2||!Number.isInteger(faixa)||faixa<1||faixa>100||
         !Number.isFinite(cliente)||cliente<0||!Number.isFinite(entregador)||entregador<=0){
        mensagem.textContent="Confira bairro, km e os dois valores.";mensagem.style.color="#b42318";return;
      }
      salvar.disabled=true;mensagem.textContent="Salvando...";mensagem.style.color="#245c36";
      try {
        const banco=obterBancoLigfood();
        let resultado;
        if(editando) {
          resultado=await banco.from("ligfood_tarifas_entrega_km").update({
            bairro:nome,km:faixa,taxa_cliente:cliente,valor_entregador:entregador,
            ativo:true,atualizado_em:new Date().toISOString()
          }).eq("id",editando);
        } else {
          const {data:existentes,error:erroBusca}=await banco.from("ligfood_tarifas_entrega_km")
            .select("id,bairro,km");
          if(erroBusca)throw erroBusca;
          const existente=(existentes||[]).find(x=>x.km===faixa&&normalizarCategoriaLigfood(x.bairro)===normalizarCategoriaLigfood(nome));
          resultado=existente
            ? await banco.from("ligfood_tarifas_entrega_km").update({
                bairro:nome,taxa_cliente:cliente,valor_entregador:entregador,ativo:true,atualizado_em:new Date().toISOString()
              }).eq("id",existente.id)
            : await banco.from("ligfood_tarifas_entrega_km").insert({
                bairro:nome,km:faixa,taxa_cliente:cliente,valor_entregador:entregador,ativo:true
              });
        }
        if(resultado?.error)throw resultado.error;
        mensagem.textContent="Tarifa salva. O cliente e o entregador terão valores independentes.";
        mensagem.style.color="#168a45";
        editando=null; bairro.value="";km.value="";taxaCliente.value="";valorEntregador.value="";
        salvar.textContent="Salvar tarifa";
        await carregar();
      } catch(erro) {
        mensagem.textContent="Não foi possível salvar: "+erro.message;mensagem.style.color="#b42318";
      } finally { salvar.disabled=false; }
    });
    area.append(voltar,titulo,descricao,aviso,formulario,tituloLista,lista);
    carregar().catch(erro=>{lista.textContent="Erro ao carregar tarifas: "+erro.message;});
  }
  prepararPainelTaxasBairro(areaTaxasBairro);

  // CONTROLE DE PAGAMENTOS DOS ENTREGADORES — conectado à tabela entregas.
  function prepararPainelPagamentosEntregadores(area) {
    const voltar = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
    voltar.type = "button";
    voltar.style.cssText = "display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
    voltar.addEventListener("click", mostrarMenu);

    const titulo = criarElementoLigfood("h2", "", "💸 Pagamentos dos entregadores");
    titulo.style.cssText = "margin:8px 0;color:#126b36;";
    const descricao = criarElementoLigfood("p", "", "Acompanhe os valores gerados automaticamente quando o pedido é atribuído ao entregador. Não é necessário cadastrar cada entrega.");
    descricao.style.cssText = "line-height:1.55;color:#58665d;";
    const aviso = criarElementoLigfood("div", "");
    aviso.style.cssText = "padding:13px 15px;margin:14px 0;border:1px solid #cfe5d5;border-radius:12px;background:#f0f8f2;color:#245c36;line-height:1.55;";
    aviso.textContent = "Cada pedido novo gera um lançamento pendente automaticamente ao receber um entregador. O Master só precisa confirmar quando o pagamento for realmente realizado. Pedidos antigos não são lançados retroativamente.";

    const resumo = criarElementoLigfood("div", "");
    resumo.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:16px 0;";
    const cardsResumo = {};
    [["pendentes","Pagamentos pendentes"],["pagos","Pagamentos confirmados"],["total","Total devido ao entregador"],["cobertura","Cobertura LIGFOOD"]].forEach(([chave,label]) => {
      const card = criarElementoLigfood("section", "");
      card.style.cssText = "padding:14px;border:1px solid #dce8df;border-radius:12px;background:#fff;min-width:0;";
      const rotulo = criarElementoLigfood("small","",label);
      rotulo.style.cssText = "display:block;color:#68766d;font-weight:700;line-height:1.35;";
      const valor = criarElementoLigfood("strong","","—");
      valor.style.cssText = "display:block;margin-top:7px;color:#176b39;font-size:19px;overflow-wrap:anywhere;";
      card.append(rotulo,valor); resumo.appendChild(card); cardsResumo[chave]=valor;
    });

    const tituloNovo = criarElementoLigfood("h3","","Registrar pagamento de uma entrega concluída");
    tituloNovo.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const formulario = criarElementoLigfood("form","");
    formulario.style.cssText = "display:grid;gap:10px;padding:15px;border:1px solid #dce8df;border-radius:14px;background:#fff;";
    function campo(rotuloTexto, tag, tipo) {
      const grupo = criarElementoLigfood("label","");
      grupo.style.cssText = "display:grid;gap:6px;color:#34483a;font-weight:700;";
      const rotulo = criarElementoLigfood("span","",rotuloTexto);
      const el = document.createElement(tag);
      el.style.cssText = "width:100%;box-sizing:border-box;min-height:46px;padding:10px;border:1px solid #cbd8ce;border-radius:9px;font-size:16px;background:#fff;";
      if (tipo) el.type=tipo;
      grupo.append(rotulo,el); formulario.appendChild(grupo); return el;
    }
    const pedidoSelect = campo("Pedido entregue","select");
    const entregadorSelect = campo("Entregador responsável","select");
    const taxaClienteInput = campo("Taxa cobrada do cliente (R$)","input","number");
    taxaClienteInput.min="0"; taxaClienteInput.step="0.01"; taxaClienteInput.readOnly=true;
    taxaClienteInput.style.background="#f2f5f3";
    const valorEntregadorInput = campo("Valor que o entregador deve receber (R$)","input","number");
    valorEntregadorInput.min="0.01"; valorEntregadorInput.step="0.01"; valorEntregadorInput.required=true;
    valorEntregadorInput.placeholder="Ex.: 8,00";
    const mensagem = criarElementoLigfood("p","");
    mensagem.setAttribute("role","status");
    mensagem.style.cssText="margin:0;font-weight:700;line-height:1.5;";
    const botaoSalvar = criarElementoLigfood("button","botao-principal","Registrar valor da entrega");
    botaoSalvar.type="submit"; botaoSalvar.style.minHeight="48px";
    formulario.append(botaoSalvar,mensagem);

    const tituloLista = criarElementoLigfood("h3","","Histórico de pagamentos");
    tituloLista.style.cssText="margin:24px 0 10px;color:#176b39;";
    const lista = criarElementoLigfood("div","");
    lista.style.cssText="display:grid;gap:12px;";
    tituloNovo.hidden = true;
    formulario.hidden = true;
    area.append(voltar,titulo,descricao,aviso,resumo,tituloLista,lista);

    let pedidosDisponiveis=[];
    let entregadoresAtivos=[];
    const dinheiro = valor => Number(valor||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
    const textoData = valor => valor ? new Date(valor).toLocaleString("pt-BR") : "—";

    async function carregarPainel() {
      const banco=obterBancoLigfood();
      if(!banco) throw new Error("Conexão com o banco indisponível.");
      lista.textContent="Carregando pagamentos...";
      const [resEntregas,resPedidos,resEntregadores]=await Promise.all([
        banco.from("entregas").select("id,pedido_id,entregador_id,status,valor_entrega,valor_taxa_cliente,valor_cobertura_ligfood,status_pagamento,pago_em,pago_por,criado_em").order("criado_em",{ascending:false}),
        banco.from("pedidos").select("id,nome_cliente,status,taxa_entrega,valor_entregador,entregador_id,criado_em").eq("status","delivered").order("criado_em",{ascending:false}).limit(100),
        banco.from("entregadores").select("id,nome,ativo").eq("ativo",true).order("nome")
      ]);
      if(resEntregas.error) throw resEntregas.error;
      if(resPedidos.error) throw resPedidos.error;
      if(resEntregadores.error) throw resEntregadores.error;
      const entregas=resEntregas.data||[];
      const pedidos=resPedidos.data||[];
      entregadoresAtivos=resEntregadores.data||[];
      const idsRegistrados=new Set(entregas.map(e=>String(e.pedido_id)));
      pedidosDisponiveis=pedidos.filter(p=>!idsRegistrados.has(String(p.id)));
      pedidoSelect.innerHTML='<option value="">Selecione um pedido entregue</option>';
      pedidosDisponiveis.forEach(p=>{
        const op=document.createElement("option"); op.value=String(p.id);
        op.textContent="#"+p.id+" — "+(p.nome_cliente||"Cliente")+" — Cliente: "+dinheiro(p.taxa_entrega)+" | Entregador: "+dinheiro(p.valor_entregador);
        pedidoSelect.appendChild(op);
      });
      entregadorSelect.innerHTML='<option value="">Selecione um entregador</option>';
      entregadoresAtivos.forEach(e=>{
        const op=document.createElement("option"); op.value=String(e.id); op.textContent=e.nome;
        entregadorSelect.appendChild(op);
      });
      pedidoSelect.disabled=!pedidosDisponiveis.length;
      entregadorSelect.disabled=!entregadoresAtivos.length;
      taxaClienteInput.value="";
      if(!pedidosDisponiveis.length) {
        mensagem.textContent="Não há pedidos entregues sem registro financeiro. Pedidos antigos não foram lançados automaticamente.";
        mensagem.style.color="#68766d";
      } else {
        mensagem.textContent="Selecione um pedido concluído. A taxa do cliente será copiada do pedido, sem alterar a cobrança.";
        mensagem.style.color="#245c36";
      }
      const pendentes=entregas.filter(e=>e.status_pagamento==="pendente");
      const pagos=entregas.filter(e=>e.status_pagamento==="pago");
      const soma=(arr,fn)=>arr.reduce((total,e)=>total+Number(fn(e)||0),0);
      cardsResumo.pendentes.textContent=String(pendentes.length);
      cardsResumo.pagos.textContent=String(pagos.length);
      cardsResumo.total.textContent=dinheiro(soma(pendentes,e=>e.valor_entrega));
      cardsResumo.cobertura.textContent=dinheiro(soma(entregas,e=>e.valor_cobertura_ligfood));
      lista.innerHTML="";
      if(!entregas.length) {
        lista.appendChild(criarElementoLigfood("p","","Nenhum pagamento registrado ainda."));
        return;
      }
      const idsPedidos=entregas.map(e=>e.pedido_id);
      const idsEntregadores=[...new Set(entregas.map(e=>e.entregador_id).filter(Boolean))];
      const [rp,re]=await Promise.all([
        banco.from("pedidos").select("id,nome_cliente").in("id",idsPedidos),
        idsEntregadores.length ? banco.from("entregadores").select("id,nome").in("id",idsEntregadores) : Promise.resolve({data:[],error:null})
      ]);
      if(rp.error) throw rp.error; if(re.error) throw re.error;
      const mapaPedidos=new Map((rp.data||[]).map(p=>[String(p.id),p]));
      const mapaEntregadores=new Map((re.data||[]).map(e=>[String(e.id),e]));
      entregas.forEach(e=>{
        const pedido=mapaPedidos.get(String(e.pedido_id));
        const entregador=mapaEntregadores.get(String(e.entregador_id));
        const cartao=criarElementoLigfood("section","");
        cartao.style.cssText="padding:15px;border:1px solid #dce8df;border-radius:13px;background:#fff;display:grid;gap:7px;";
        const cab=criarElementoLigfood("strong","","Pedido #"+e.pedido_id+" — "+(pedido?.nome_cliente||"Cliente"));
        cab.style.color="#176b39";
        const linha1=criarElementoLigfood("span","","Entregador: "+(entregador?.nome||"Não identificado"));
        const linha2=criarElementoLigfood("span","","Taxa do cliente: "+dinheiro(e.valor_taxa_cliente)+" | Entregador recebe: "+dinheiro(e.valor_entrega));
        const linha3=criarElementoLigfood("strong","","Cobertura LIGFOOD: "+dinheiro(e.valor_cobertura_ligfood));
        linha3.style.color="#176b39";
        const status=criarElementoLigfood("span","",e.status_pagamento==="pago"?"✅ Pago em "+textoData(e.pago_em):"🕒 Pagamento pendente");
        status.style.fontWeight="700"; status.style.color=e.status_pagamento==="pago"?"#168a45":"#946200";
        cartao.append(cab,linha1,linha2,linha3,status);
        if(e.status_pagamento==="pendente" && e.status==="delivered") {
          const pagar=criarElementoLigfood("button","botao-principal","Confirmar pagamento realizado");
          pagar.type="button"; pagar.style.minHeight="44px";
          pagar.addEventListener("click",async()=>{
            if(!confirm("Confirma que o entregador do pedido #"+e.pedido_id+" já recebeu "+dinheiro(e.valor_entrega)+"?")) return;
            pagar.disabled=true; pagar.textContent="Confirmando...";
            try {
              const {data:sessaoDados,error:erroSessao}=await banco.auth.getSession();
              if(erroSessao) throw erroSessao;
              const usuario=sessaoDados?.session?.user;
              if(!usuario || !(await verificarMasterLigfood(usuario))) throw new Error("Sessão Master não autorizada.");
              const {error}=await banco.from("entregas").update({
                status_pagamento:"pago",pago_em:new Date().toISOString(),pago_por:usuario.id
              }).eq("id",e.id).eq("status_pagamento","pendente");
              if(error) throw error;
              await carregarPainel();
            } catch(erro) {
              alert("Não foi possível confirmar o pagamento: "+erro.message);
              pagar.disabled=false; pagar.textContent="Confirmar pagamento realizado";
            }
          });
          cartao.appendChild(pagar);
        }
        lista.appendChild(cartao);
      });
    }

    pedidoSelect.addEventListener("change",()=>{
      const pedido=pedidosDisponiveis.find(p=>String(p.id)===pedidoSelect.value);
      taxaClienteInput.value=pedido?Number(pedido.taxa_entrega||0).toFixed(2):"";
      valorEntregadorInput.value=pedido && pedido.valor_entregador != null ? Number(pedido.valor_entregador).toFixed(2) : "";
    });
    formulario.addEventListener("submit",async evento=>{
      evento.preventDefault();
      const banco=obterBancoLigfood();
      const pedido=pedidosDisponiveis.find(p=>String(p.id)===pedidoSelect.value);
      const entregadorId=Number(entregadorSelect.value);
      const valor=Number(valorEntregadorInput.value);
      if(!pedido||!entregadorId||!Number.isFinite(valor)||valor<=0) {
        mensagem.textContent="Selecione o pedido, o entregador e informe um valor maior que zero.";
        mensagem.style.color="#b42318"; return;
      }
      if(!confirm("Registrar para o pedido #"+pedido.id+" o pagamento de "+dinheiro(valor)+" ao entregador? A taxa do cliente será "+dinheiro(pedido.taxa_entrega)+". Esta ação cria o controle financeiro, mas não transfere dinheiro.")) return;
      botaoSalvar.disabled=true; botaoSalvar.textContent="Registrando...";
      try {
        const {error}=await banco.from("entregas").insert({
          pedido_id:pedido.id,entregador_id:entregadorId,status:"delivered",
          valor_entrega:valor,valor_taxa_cliente:Number(pedido.taxa_entrega||0),
          status_pagamento:"pendente"
        });
        if(error) throw error;
        valorEntregadorInput.value="";
        mensagem.textContent="Registro criado. O pagamento ficou pendente até o Master confirmar que foi realizado.";
        mensagem.style.color="#168a45";
        await carregarPainel();
      } catch(erro) {
        mensagem.textContent="Não foi possível registrar: "+erro.message;
        mensagem.style.color="#b42318";
      } finally {
        botaoSalvar.disabled=false; botaoSalvar.textContent="Registrar valor da entrega";
      }
    });
    carregarPainel().catch(erro=>{
      lista.textContent="Erro ao carregar pagamentos: "+erro.message;
      mensagem.textContent="Confira a conexão e a autorização Master.";
      mensagem.style.color="#b42318";
    });
    return carregarPainel;
  }
  const atualizarPainelPagamentosEntregadores = prepararPainelPagamentosEntregadores(areaPagamentosEntregadores);


  // Indicações — painel visual próprio, ainda sem operações conectadas.
  function prepararPainelIndicacoes(area) {
    const voltar = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
    voltar.type = "button";
    voltar.style.cssText = "display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
    voltar.addEventListener("click", mostrarMenu);

    const titulo = criarElementoLigfood("h2", "", "🤝 Programa de Indicações");
    titulo.style.cssText = "margin:8px 0;color:#126b36;";
    const descricao = criarElementoLigfood("p", "", "Administre convites, participantes e benefícios para quem indica e para o novo cliente.");
    descricao.style.cssText = "line-height:1.6;color:#58665d;";
    const aviso = criarElementoLigfood("div", "");
    aviso.style.cssText = "padding:13px 15px;margin:14px 0;border:1px solid #ead9a8;border-radius:12px;background:#fff9e8;color:#765b13;font-weight:700;line-height:1.5;";
    aviso.textContent = "MODO DE PREPARAÇÃO — painel visual. Links ainda não são gerados e nenhuma recompensa é concedida nesta etapa.";

    const resumo = criarElementoLigfood("div", "");
    resumo.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:12px;margin:16px 0;";
    [
      ["Links disponíveis", "Aguardando integração"],
      ["Indicações recebidas", "Aguardando integração"],
      ["Recompensas", "Aguardando integração"]
    ].forEach(item => {
      const card = criarElementoLigfood("section", "");
      card.style.cssText = "min-width:0;padding:16px;border:1px solid #e0e9e2;border-radius:14px;background:#fff;";
      const nome = criarElementoLigfood("p", "", item[0]);
      nome.style.cssText = "margin:0 0 8px;color:#68766d;font-size:13px;font-weight:700;";
      const valor = criarElementoLigfood("strong", "", item[1]);
      valor.style.cssText = "display:block;color:#176b39;font-size:16px;overflow-wrap:anywhere;";
      card.append(nome, valor);
      resumo.appendChild(card);
    });

    const tituloConfig = criarElementoLigfood("h3", "", "⚙️ Controles do programa");
    tituloConfig.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const grade = criarElementoLigfood("div", "");
    grade.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px;";
    [
      ["Quantidade de links", "O Master define quantos convites cada cliente poderá disponibilizar."],
      ["Validade dos convites", "Período de validade e regras para utilização de cada link."],
      ["Benefício de quem indica", "Valor ou tipo de benefício concedido ao cliente indicador."],
      ["Benefício do novo cliente", "Vantagem de boas-vindas após cumprir as condições da campanha."],
      ["Pedido válido", "A recompensa depende da conclusão do primeiro pedido válido do convidado."],
      ["Aprovação e limites", "O Master acompanha as regras, limites e liberação das recompensas."]
    ].forEach(item => {
      const card = criarElementoLigfood("section", "");
      card.style.cssText = "padding:15px;border:1px solid #e0e9e2;border-radius:13px;background:#fff;box-shadow:0 3px 12px rgba(20,70,35,.04);";
      const nome = criarElementoLigfood("strong", "", item[0]);
      nome.style.cssText = "display:block;margin-bottom:7px;color:#176b39;";
      const texto = criarElementoLigfood("p", "", item[1]);
      texto.style.cssText = "margin:0;color:#68766d;font-size:13px;line-height:1.55;";
      card.append(nome, texto);
      grade.appendChild(card);
    });

    const tituloProtecao = criarElementoLigfood("h3", "", "🛡️ Regras de proteção");
    tituloProtecao.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const protecao = criarElementoLigfood("div", "");
    protecao.style.cssText = "padding:15px;border:1px solid #dce8df;border-radius:13px;background:#f7fbf8;color:#526158;line-height:1.7;";
    protecao.textContent = "• Não recompensar pedidos cancelados ou não concluídos. • Bloquear autorreferência e tentativas de duplicidade. • Verificar vínculos entre contas e padrões suspeitos. • Impedir liberação repetida da mesma recompensa. • Manter histórico da indicação, validação e benefício.";
    
    const tituloTabela = criarElementoLigfood("h3", "", "📋 Acompanhamento das indicações");
    tituloTabela.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const tabelaArea = criarElementoLigfood("div", "");
    tabelaArea.style.cssText = "width:100%;overflow-x:auto;border:1px solid #e0e9e2;border-radius:12px;background:#fff;";
    const tabela = document.createElement("table");
    tabela.style.cssText = "width:100%;min-width:700px;border-collapse:collapse;";
    const cabecalho = document.createElement("thead");
    const linha = document.createElement("tr");
    ["Indicador", "Novo cliente", "Data", "Pedido válido", "Benefícios", "Situação"].forEach(texto => {
      const th = document.createElement("th");
      th.textContent = texto;
      th.style.cssText = "padding:12px;text-align:left;background:#f2f8f3;color:#176b39;border-bottom:1px solid #dce8df;";
      linha.appendChild(th);
    });
    cabecalho.appendChild(linha);
    const corpo = document.createElement("tbody");
    const vazia = document.createElement("tr");
    const celula = document.createElement("td");
    celula.colSpan = 6;
    celula.textContent = "Indicações e recompensas aguardando integração com o banco de dados.";
    celula.style.cssText = "padding:18px;text-align:center;color:#68766d;";
    vazia.appendChild(celula);
    corpo.appendChild(vazia);
    tabela.append(cabecalho, corpo);
    tabelaArea.appendChild(tabela);

    area.append(voltar, titulo, descricao, aviso, resumo, tituloConfig, grade, tituloProtecao, protecao, tituloTabela, tabelaArea);
  }

  prepararPainelIndicacoes(areaIndicacoes);

  // Carteiras de benefícios — painel visual preparado para integração futura.
  function prepararPainelCarteiras(area) {
    const voltar = criarElementoLigfood("button", "botao-secundario", "← Voltar ao menu");
    voltar.type = "button";
    voltar.style.cssText = "display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
    voltar.addEventListener("click", mostrarMenu);

    const titulo = criarElementoLigfood("h2", "", "🎁 Carteiras de Benefícios");
    titulo.style.cssText = "margin:8px 0;color:#126b36;";
    const descricao = criarElementoLigfood("p", "", "Acompanhe os créditos de benefícios dos clientes, suas origens, validade e utilização em pedidos.");
    descricao.style.cssText = "line-height:1.6;color:#58665d;";
    const aviso = criarElementoLigfood("div", "");
    aviso.style.cssText = "padding:13px 15px;margin:14px 0;border:1px solid #ead9a8;border-radius:12px;background:#fff9e8;color:#765b13;font-weight:700;line-height:1.5;";
    aviso.textContent = "MODO DE PREPARAÇÃO — painel visual. Nenhum crédito será concedido, utilizado ou movimentado nesta etapa.";

    const resumo = criarElementoLigfood("div", "");
    resumo.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:12px;margin:16px 0;";
    [
      ["Clientes com carteira", "Aguardando integração"],
      ["Créditos disponíveis", "Aguardando integração"],
      ["Créditos utilizados", "Aguardando integração"],
      ["Créditos a vencer", "Aguardando integração"]
    ].forEach(item => {
      const card = criarElementoLigfood("section", "");
      card.style.cssText = "min-width:0;padding:16px;border:1px solid #e0e9e2;border-radius:14px;background:#fff;";
      const nome = criarElementoLigfood("p", "", item[0]);
      nome.style.cssText = "margin:0 0 8px;color:#68766d;font-size:13px;font-weight:700;";
      const valor = criarElementoLigfood("strong", "", item[1]);
      valor.style.cssText = "display:block;color:#176b39;font-size:15px;overflow-wrap:anywhere;";
      card.append(nome, valor);
      resumo.appendChild(card);
    });

    const tituloGestao = criarElementoLigfood("h3", "", "⚙️ Administração das carteiras");
    tituloGestao.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const grade = criarElementoLigfood("div", "");
    grade.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px;";
    [
      ["Cadastro e consulta", "Identificação do cliente e consulta da carteira vinculada à sua conta."],
      ["Créditos concedidos", "Registro do benefício, valor ou quantidade, motivo e responsável pela concessão."],
      ["Origem do benefício", "Rastreabilidade da campanha, indicação, ação promocional ou ajuste autorizado."],
      ["Utilização em pedidos", "Acompanhamento do crédito aplicado, pedido relacionado e valor consumido."],
      ["Validade dos créditos", "Controle de data de concessão, vencimento e créditos próximos do prazo final."],
      ["Estornos e ajustes", "Registro de correções autorizadas, sempre vinculadas à movimentação original."]
    ].forEach(item => {
      const card = criarElementoLigfood("section", "");
      card.style.cssText = "padding:15px;border:1px solid #e0e9e2;border-radius:13px;background:#fff;box-shadow:0 3px 12px rgba(20,70,35,.04);";
      const nome = criarElementoLigfood("strong", "", item[0]);
      nome.style.cssText = "display:block;margin-bottom:7px;color:#176b39;";
      const texto = criarElementoLigfood("p", "", item[1]);
      texto.style.cssText = "margin:0;color:#68766d;font-size:13px;line-height:1.55;";
      card.append(nome, texto);
      grade.appendChild(card);
    });

    const tituloRegras = criarElementoLigfood("h3", "", "🛡️ Regras e proteções");
    tituloRegras.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const protecao = criarElementoLigfood("div", "");
    protecao.style.cssText = "padding:15px;border:1px solid #dce8df;border-radius:13px;background:#f7fbf8;color:#526158;line-height:1.7;";
    protecao.textContent = "• A carteira representa benefícios para compras futuras, não é conta bancária e não permite saque. • Cada crédito deve ter origem, validade e histórico identificados. • O sistema deve impedir saldo negativo e uso acima do crédito disponível. • Uma mesma movimentação não pode ser aplicada duas vezes. • Estornos devem preservar o vínculo com o lançamento original. • O Master acompanha e administra as regras, com registro das operações.";

    const tituloTabela = criarElementoLigfood("h3", "", "📋 Histórico de movimentações das carteiras");
    tituloTabela.style.cssText = "margin:24px 0 10px;color:#176b39;";
    const tabelaArea = criarElementoLigfood("div", "");
    tabelaArea.style.cssText = "width:100%;overflow-x:auto;border:1px solid #e0e9e2;border-radius:12px;background:#fff;";
    const tabela = document.createElement("table");
    tabela.style.cssText = "width:100%;min-width:760px;border-collapse:collapse;";
    const cabecalho = document.createElement("thead");
    const linha = document.createElement("tr");
    ["Data", "Cliente", "Movimentação", "Origem", "Validade", "Pedido/Referência", "Situação"].forEach(texto => {
      const th = document.createElement("th");
      th.textContent = texto;
      th.style.cssText = "padding:12px;text-align:left;background:#f2f8f3;color:#176b39;border-bottom:1px solid #dce8df;";
      linha.appendChild(th);
    });
    cabecalho.appendChild(linha);
    const corpo = document.createElement("tbody");
    const vazia = document.createElement("tr");
    const celula = document.createElement("td");
    celula.colSpan = 7;
    celula.textContent = "Histórico das carteiras aguardando integração com o banco de dados.";
    celula.style.cssText = "padding:18px;text-align:center;color:#68766d;";
    vazia.appendChild(celula);
    corpo.appendChild(vazia);
    tabela.append(cabecalho, corpo);
    tabelaArea.appendChild(tabela);

    area.append(voltar, titulo, descricao, aviso, resumo, tituloGestao, grade, tituloRegras, protecao, tituloTabela, tabelaArea);
  }

  prepararPainelCarteiras(areaCarteiras);

  const alerta = document.getElementById("area-alerta-pedidos");
  const listaPedidos = document.getElementById("listaPedidosAdmin");
  const secaoCadastroRestaurante = document.getElementById("cadastroRestauranteMaster");
  const formulario = document.getElementById("form-restaurante");
  const listaRestaurantes = document.getElementById("listaRestaurantesAdmin");
  const resumoProdutos = document.getElementById("resumoProdutosMaster");
  const desempenhoPedidos = document.getElementById("desempenhoPedidosMaster");
  const painelFinanceiro = document.getElementById("painelFinanceiroMaster");
  const historicoFinanceiro = document.getElementById("historicoFinanceiroMaster");
  const resumoFinanceiro = document.getElementById("resumoFinanceiroRestaurantes");
  const relatorioFinanceiro = document.getElementById("relatorioFinanceiroDetalhado");
  const historicoRelatorios = document.getElementById("historicoRelatoriosFinanceiros");
  const sair = document.getElementById("master-sair");

  // Botão para retornar à central principal do Master.
  areaPedidos.appendChild(botaoVoltarPedidos);
  if (alerta) areaPedidos.appendChild(alerta);
  if (listaPedidos) areaPedidos.appendChild(listaPedidos);

  // Reunir indicadores em uma única tela, sem deixá-los espalhados pelo painel.
  areaVisaoGeral.appendChild(botaoVoltarVisaoGeral);
  if (resumoProdutos) areaVisaoGeral.appendChild(resumoProdutos);
  if (desempenhoPedidos) areaVisaoGeral.appendChild(desempenhoPedidos);

  // Reunir todos os relatórios financeiros em uma área própria.
  areaFinanceiro.appendChild(botaoVoltarFinanceiro);
  if (painelFinanceiro) areaFinanceiro.appendChild(painelFinanceiro);
  if (historicoFinanceiro) areaFinanceiro.appendChild(historicoFinanceiro);
  if (resumoFinanceiro) areaFinanceiro.appendChild(resumoFinanceiro);
  if (relatorioFinanceiro) areaFinanceiro.appendChild(relatorioFinanceiro);
  if (historicoRelatorios) areaFinanceiro.appendChild(historicoRelatorios);

  // Mover a seção COMPLETA de cadastro, preservando título e formulário.
  if (secaoCadastroRestaurante) {
    areaRestaurantes.appendChild(secaoCadastroRestaurante);
  } else if (formulario) {
    areaRestaurantes.appendChild(formulario);
  }

  // Organizador integrado aos cartões existentes: uma única lista de restaurantes.
  areaRestaurantes.appendChild(botaoVoltarRestaurantes);
  if (listaRestaurantes) areaRestaurantes.appendChild(listaRestaurantes);

  // FORMULÁRIO DE CADASTRO DE ENTREGADOR
  const tituloEntregadores = criarElementoLigfood("h3", "", "Cadastrar entregador");
  const textoEntregadores = criarElementoLigfood("p", "", "Informe os dados do entregador. O convite de acesso será enviado para o e-mail informado.");
  textoEntregadores.style.lineHeight = "1.5";

  const formularioEntregador = criarElementoLigfood("form", "form-entregador-master");
  formularioEntregador.id = "form-entregador-master";
  formularioEntregador.style.display = "grid";
  formularioEntregador.style.gap = "12px";
  formularioEntregador.style.maxWidth = "520px";

  function criarCampoEntregador(rotulo, id, tipo, dica) {
    const grupo = criarElementoLigfood("label", "");
    grupo.style.display = "grid";
    grupo.style.gap = "6px";
    grupo.style.fontWeight = "700";
    grupo.textContent = rotulo;
    const campo = document.createElement("input");
    campo.id = id;
    campo.name = id;
    campo.type = tipo;
    campo.placeholder = dica;
    campo.required = true;
    campo.autocomplete = tipo === "email" ? "email" : (tipo === "tel" ? "tel" : "name");
    campo.style.width = "100%";
    campo.style.boxSizing = "border-box";
    campo.style.padding = "13px";
    campo.style.border = "1px solid #cbd5ce";
    campo.style.borderRadius = "9px";
    campo.style.fontSize = "16px";
    grupo.appendChild(campo);
    return campo;
  }

  const campoNome = criarCampoEntregador("Nome completo", "entregador-nome", "text", "Nome do entregador");
  const campoTelefone = criarCampoEntregador("Telefone / WhatsApp", "entregador-telefone", "tel", "(11) 99999-9999");
  const campoEmail = criarCampoEntregador("E-mail", "entregador-email", "email", "entregador@email.com");
  const botaoCadastrar = criarElementoLigfood("button", "botao-principal", "Cadastrar e enviar convite");
  botaoCadastrar.type = "submit";
  botaoCadastrar.style.minHeight = "48px";
  const mensagem = criarElementoLigfood("p", "");
  mensagem.id = "mensagem-entregador-master";
  mensagem.setAttribute("role", "status");
  mensagem.style.fontWeight = "700";
  mensagem.style.lineHeight = "1.5";
  // BOTÃO SEPARADO: GERAR NOVO LINK PARA QUEM JÁ ESTÁ CADASTRADO
  const botaoGerarAcesso = criarElementoLigfood("button", "", "🔗 Gerar novo link de acesso");
  botaoGerarAcesso.type = "button";
  botaoGerarAcesso.style.minHeight = "48px";
  botaoGerarAcesso.style.padding = "12px";
  botaoGerarAcesso.style.border = "1px solid #168a45";
  botaoGerarAcesso.style.borderRadius = "9px";
  botaoGerarAcesso.style.background = "#eef8f1";
  botaoGerarAcesso.style.color = "#126b36";
  botaoGerarAcesso.style.fontWeight = "700";

  const ajudaNovoAcesso = criarElementoLigfood("p", "", "Já cadastrou este entregador? Digite o e-mail dele acima e use este botão. Será gerado um link para a conta existente, sem criar outra conta.");
  ajudaNovoAcesso.style.lineHeight = "1.5";
  ajudaNovoAcesso.style.margin = "4px 0";
  const linkGerado = document.createElement("a");
  linkGerado.style.display = "none";
  linkGerado.style.wordBreak = "break-all";
  linkGerado.style.color = "#126b36";
  linkGerado.style.fontWeight = "700";
  const botaoCopiarLink = criarElementoLigfood("button", "", "Copiar link de acesso");
  botaoCopiarLink.type = "button";
  botaoCopiarLink.style.display = "none";
  botaoCopiarLink.style.minHeight = "44px";
  botaoCopiarLink.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(linkGerado.href);
      mensagem.textContent = "Link copiado. Agora envie-o ao entregador pelo WhatsApp ou e-mail.";
      mensagem.style.color = "#16703a";
    } catch (_) {
      mensagem.textContent = "Toque e segure o link acima para copiá-lo e enviá-lo ao entregador.";
      mensagem.style.color = "#16703a";
    }
  });

  formularioEntregador.append(campoNome, campoTelefone, campoEmail, botaoCadastrar, ajudaNovoAcesso, botaoGerarAcesso, mensagem, linkGerado, botaoCopiarLink);
  areaEntregadores.append(botaoVoltarEntregadores, tituloEntregadores, textoEntregadores, formularioEntregador);

  // PERFIS PROFISSIONAIS — consulta somente leitura para conferência do Master.
  const secaoPerfisEntregadores = criarElementoLigfood("section", "");
  secaoPerfisEntregadores.style.cssText = "margin:24px 0;padding:16px;border:1px solid #d6e8dc;border-radius:16px;background:#f7fbf8;display:grid;gap:12px;";
  const topoPerfisEntregadores = criarElementoLigfood("div", "");
  topoPerfisEntregadores.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;";
  const tituloPerfisEntregadores = criarElementoLigfood("h3", "", "📋 Cadastros profissionais dos entregadores");
  tituloPerfisEntregadores.style.cssText = "margin:0;color:#176b39;";
  const botaoAtualizarPerfisEntregadores = criarElementoLigfood("button", "botao-secundario", "↻ Atualizar cadastros");
  botaoAtualizarPerfisEntregadores.type = "button";
  botaoAtualizarPerfisEntregadores.style.cssText = "min-height:42px;padding:10px 13px;";
  topoPerfisEntregadores.append(tituloPerfisEntregadores, botaoAtualizarPerfisEntregadores);
  const mensagemPerfisEntregadores = criarElementoLigfood("p", "", "Consulte os dados enviados pelos entregadores.");
  mensagemPerfisEntregadores.style.cssText = "margin:0;color:#52645a;line-height:1.5;";
  mensagemPerfisEntregadores.setAttribute("role", "status");
  mensagemPerfisEntregadores.setAttribute("aria-live", "polite");
  const listaPerfisEntregadores = criarElementoLigfood("div", "");
  listaPerfisEntregadores.style.cssText = "display:grid;gap:12px;";
  secaoPerfisEntregadores.append(topoPerfisEntregadores, mensagemPerfisEntregadores, listaPerfisEntregadores);
  areaEntregadores.appendChild(secaoPerfisEntregadores);

  async function carregarPerfisEntregadoresMaster() {
    const banco = obterBancoLigfood();
    if (!banco) {
      mensagemPerfisEntregadores.textContent = "Conexão com o banco indisponível.";
      return;
    }
    botaoAtualizarPerfisEntregadores.disabled = true;
    botaoAtualizarPerfisEntregadores.textContent = "Carregando...";
    mensagemPerfisEntregadores.textContent = "Buscando cadastros profissionais...";
    listaPerfisEntregadores.replaceChildren();
    try {
      const respostaEntregadores = await banco.from("entregadores")
        .select("id,nome,telefone,email,ativo,disponivel")
        .order("nome", { ascending: true });
      if (respostaEntregadores.error) throw respostaEntregadores.error;
      const entregadores = respostaEntregadores.data || [];
      if (!entregadores.length) {
        mensagemPerfisEntregadores.textContent = "Nenhum entregador cadastrado.";
        return;
      }
      const ids = entregadores.map(item => item.id);
      const respostaPerfis = await banco.from("entregador_perfis")
        .select("entregador_id,foto_path,cep,tipo_logradouro,rua,numero,complemento,bairro,cidade,estado,ponto_referencia,bairro_atuacao,cidade_atuacao,atualizado_em")
        .in("entregador_id", ids);
      if (respostaPerfis.error) throw respostaPerfis.error;
      const perfis = new Map((respostaPerfis.data || []).map(perfil => [String(perfil.entregador_id), perfil]));
      let completos = 0;
      for (const entregador of entregadores) {
        const perfil = perfis.get(String(entregador.id));
        const cartao = criarElementoLigfood("article", "");
        cartao.style.cssText = "padding:14px;border:1px solid #dce8df;border-radius:13px;background:#fff;display:grid;gap:9px;min-width:0;";
        const topo = criarElementoLigfood("div", "");
        topo.style.cssText = "display:flex;align-items:center;gap:12px;min-width:0;";
        if (perfil?.foto_path) {
          const foto = await banco.storage.from("ligfood-perfis-entregadores").createSignedUrl(perfil.foto_path, 1800);
          if (!foto.error && foto.data?.signedUrl) {
            const imagem = document.createElement("img");
            imagem.src = foto.data.signedUrl;
            imagem.alt = "Foto de perfil de " + (entregador.nome || "entregador");
            imagem.loading = "lazy";
            imagem.style.cssText = "width:64px;height:64px;object-fit:cover;border-radius:50%;border:2px solid #d6e8dc;flex:0 0 64px;";
            topo.appendChild(imagem);
          }
        }
        const identidade = criarElementoLigfood("div", "");
        identidade.style.cssText = "min-width:0;display:grid;gap:3px;";
        const nome = criarElementoLigfood("strong", "", entregador.nome || "Entregador sem nome");
        nome.style.cssText = "color:#176b39;font-size:15px;overflow-wrap:anywhere;";
        const contato = criarElementoLigfood("small", "", (entregador.telefone || "Sem telefone") + " · " + (entregador.email || "Sem e-mail"));
        contato.style.cssText = "color:#66756b;overflow-wrap:anywhere;";
        const situacao = criarElementoLigfood("small", "", (entregador.ativo ? "Cadastro ativo" : "Cadastro inativo") + " · " + (entregador.disponivel ? "Disponível" : "Indisponível"));
        situacao.style.cssText = "color:" + (entregador.ativo ? "#176b39" : "#a52c2c") + ";font-weight:700;";
        identidade.append(nome, contato, situacao);
        topo.appendChild(identidade);
        cartao.appendChild(topo);
        if (!perfil) {
          const vazio = criarElementoLigfood("p", "", "O entregador ainda não completou o cadastro profissional.");
          vazio.style.cssText = "margin:0;padding:10px;border-radius:9px;background:#fff8e6;color:#765b13;font-size:13px;line-height:1.5;";
          cartao.appendChild(vazio);
        } else {
          completos++;
          const endereco = [
            [perfil.tipo_logradouro, perfil.rua].filter(Boolean).join(" "),
            perfil.numero,
            perfil.complemento,
            perfil.bairro,
            [perfil.cidade, perfil.estado].filter(Boolean).join("/")
          ].filter(Boolean).join(", ");
          const linhas = [
            ["Endereço residencial", endereco || "Não informado"],
            ["CEP", perfil.cep || "Não informado"],
            ["Referência", perfil.ponto_referencia || "Não informado"],
            ["Região de trabalho", [perfil.bairro_atuacao, perfil.cidade_atuacao].filter(Boolean).join(" / ") || "Não informada"]
          ];
          const dados = criarElementoLigfood("div", "");
          dados.style.cssText = "display:grid;gap:6px;padding-top:8px;border-top:1px solid #edf1ed;";
          linhas.forEach(([rotulo, valor]) => {
            const linha = criarElementoLigfood("p", "");
            linha.style.cssText = "margin:0;font-size:12px;line-height:1.5;color:#52645a;overflow-wrap:anywhere;";
            const forte = criarElementoLigfood("strong", "", rotulo + ": ");
            forte.style.color = "#294b37";
            linha.append(forte, document.createTextNode(valor));
            dados.appendChild(linha);
          });
          cartao.appendChild(dados);
        }
        listaPerfisEntregadores.appendChild(cartao);
      }
      mensagemPerfisEntregadores.textContent = completos + " de " + entregadores.length + " entregador(es) já preencheram o perfil profissional.";
    } catch (erro) {
      console.error("Erro ao consultar perfis profissionais:", erro);
      mensagemPerfisEntregadores.textContent = "Não foi possível consultar os cadastros. Verifique a conexão e tente novamente.";
    } finally {
      botaoAtualizarPerfisEntregadores.disabled = false;
      botaoAtualizarPerfisEntregadores.textContent = "↻ Atualizar cadastros";
    }
  }
  botaoAtualizarPerfisEntregadores.addEventListener("click", carregarPerfisEntregadoresMaster);


  // HISTÓRICO DE ENTREGAS — consulta os horários já registrados em cada pedido.
  const secaoHistoricoEntregas = criarElementoLigfood("section", "");
  secaoHistoricoEntregas.style.cssText = "margin:24px 0;padding:16px;border:1px solid #d6e8dc;border-radius:16px;background:#f7fbf8;display:grid;gap:12px;";
  const topoHistoricoEntregas = criarElementoLigfood("div", "");
  topoHistoricoEntregas.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;";
  const tituloHistoricoEntregas = criarElementoLigfood("h3", "", "🧾 Histórico de entregas");
  tituloHistoricoEntregas.style.cssText = "margin:0;color:#176b39;";
  const botaoAtualizarHistoricoEntregas = criarElementoLigfood("button", "botao-secundario", "↻ Atualizar histórico");
  botaoAtualizarHistoricoEntregas.type = "button";
  botaoAtualizarHistoricoEntregas.style.cssText = "min-height:42px;padding:10px 13px;";
  topoHistoricoEntregas.append(tituloHistoricoEntregas, botaoAtualizarHistoricoEntregas);
  const mensagemHistoricoEntregas = criarElementoLigfood("p", "", "Consulte os horários de cada etapa das entregas concluídas.");
  mensagemHistoricoEntregas.style.cssText = "margin:0;color:#52645a;line-height:1.5;";
  mensagemHistoricoEntregas.setAttribute("role", "status");
  mensagemHistoricoEntregas.setAttribute("aria-live", "polite");
  const listaHistoricoEntregas = criarElementoLigfood("div", "");
  listaHistoricoEntregas.style.cssText = "display:grid;gap:12px;";
  secaoHistoricoEntregas.append(topoHistoricoEntregas, mensagemHistoricoEntregas, listaHistoricoEntregas);
  areaEntregadores.appendChild(secaoHistoricoEntregas);

  function formatarHorarioHistoricoEntrega(valor) {
    if (!valor) return "Não registrado";
    const data = new Date(valor);
    return Number.isNaN(data.getTime()) ? "Não registrado" : data.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  }

  async function carregarHistoricoEntregasMaster() {
    const banco = obterBancoLigfood();
    if (!banco) {
      mensagemHistoricoEntregas.textContent = "Conexão com o banco indisponível.";
      return;
    }
    botaoAtualizarHistoricoEntregas.disabled = true;
    botaoAtualizarHistoricoEntregas.textContent = "Carregando...";
    mensagemHistoricoEntregas.textContent = "Buscando entregas concluídas...";
    listaHistoricoEntregas.replaceChildren();
    try {
      const resposta = await banco.from("pedidos")
        .select("id,restaurante_id,entregador_id,nome_cliente,status,criado_em,resposta_entregador_em,chegou_restaurante_em,saiu_para_entrega_em,chegou_cliente_em,entregue_em")
        .eq("status", "delivered")
        .order("entregue_em", { ascending: false, nullsFirst: false })
        .limit(100);
      if (resposta.error) throw resposta.error;
      const pedidos = resposta.data || [];
      if (!pedidos.length) {
        mensagemHistoricoEntregas.textContent = "Ainda não há entregas concluídas para mostrar. Quando um pedido for entregue, o histórico aparecerá aqui.";
        return;
      }
      const idsEntregadores = [...new Set(pedidos.map(p => p.entregador_id).filter(Boolean))];
      const idsRestaurantes = [...new Set(pedidos.map(p => p.restaurante_id).filter(Boolean))];
      const [resEntregadores, resRestaurantes] = await Promise.all([
        idsEntregadores.length ? banco.from("entregadores").select("id,nome").in("id", idsEntregadores) : Promise.resolve({ data: [], error: null }),
        idsRestaurantes.length ? banco.from("restaurantes").select("id,nome").in("id", idsRestaurantes) : Promise.resolve({ data: [], error: null })
      ]);
      if (resEntregadores.error) throw resEntregadores.error;
      if (resRestaurantes.error) throw resRestaurantes.error;
      const nomesEntregadores = new Map((resEntregadores.data || []).map(e => [String(e.id), e.nome]));
      const nomesRestaurantes = new Map((resRestaurantes.data || []).map(r => [String(r.id), r.nome]));
      pedidos.forEach(pedido => {
        const cartao = criarElementoLigfood("article", "");
        cartao.style.cssText = "padding:14px;border:1px solid #dce8df;border-radius:12px;background:#fff;display:grid;gap:9px;";
        const titulo = criarElementoLigfood("strong", "", "Pedido #" + String(pedido.id).padStart(4, "0") + " — " + (pedido.nome_cliente || "Cliente"));
        titulo.style.cssText = "color:#176b39;font-size:15px;";
        const dados = criarElementoLigfood("p", "", "Restaurante: " + (nomesRestaurantes.get(String(pedido.restaurante_id)) || "Não identificado") + " | Entregador: " + (nomesEntregadores.get(String(pedido.entregador_id)) || "Não identificado"));
        dados.style.cssText = "margin:0;color:#52645a;font-size:13px;line-height:1.5;";
        const listaEtapas = criarElementoLigfood("div", "");
        listaEtapas.style.cssText = "display:grid;gap:6px;";
        const etapas = [
          ["Pedido recebido", pedido.criado_em],
          ["Entrega aceita", pedido.resposta_entregador_em],
          ["Chegou ao restaurante", pedido.chegou_restaurante_em],
          ["Saiu para entrega", pedido.saiu_para_entrega_em],
          ["Chegou ao cliente", pedido.chegou_cliente_em],
          ["Pedido entregue", pedido.entregue_em]
        ];
        etapas.forEach(([nome, horario]) => {
          const linha = criarElementoLigfood("div", "");
          linha.style.cssText = "display:flex;justify-content:space-between;align-items:flex-start;gap:10px;font-size:12px;line-height:1.45;";
          const etapa = criarElementoLigfood("span", "", nome);
          etapa.style.color = "#52645a";
          const hora = criarElementoLigfood("strong", "", formatarHorarioHistoricoEntrega(horario));
          hora.style.cssText = "text-align:right;color:" + (horario ? "#176b39" : "#89948d") + ";font-size:11px;";
          linha.append(etapa, hora);
          listaEtapas.appendChild(linha);
        });
        cartao.append(titulo, dados, listaEtapas);
        listaHistoricoEntregas.appendChild(cartao);
      });
      mensagemHistoricoEntregas.textContent = pedidos.length + " entrega(s) concluída(s) encontrada(s). Exibindo até 100 registros mais recentes.";
    } catch (erro) {
      console.error("Erro ao carregar histórico de entregas:", erro);
      mensagemHistoricoEntregas.textContent = "Não foi possível carregar o histórico. Toque em Atualizar histórico para tentar novamente.";
    } finally {
      botaoAtualizarHistoricoEntregas.disabled = false;
      botaoAtualizarHistoricoEntregas.textContent = "↻ Atualizar histórico";
    }
  }

  botaoAtualizarHistoricoEntregas.addEventListener("click", carregarHistoricoEntregasMaster);

  // TESTE PUSH EXCLUSIVO DO ENTREGADOR ID 1 — separado de avisos aos restaurantes.
  const botaoTestePushEntregador = criarElementoLigfood("button", "botao-principal", "🔔 Testar notificação do entregador (ID 1)");
  botaoTestePushEntregador.id = "botaoTestePushEntregadorMaster";
  botaoTestePushEntregador.type = "button";
  botaoTestePushEntregador.style.minHeight = "48px";
  botaoTestePushEntregador.style.maxWidth = "520px";
  botaoTestePushEntregador.style.marginTop = "8px";
  const mensagemTestePushEntregador = criarElementoLigfood("p", "", "O teste envia uma notificação somente aos dispositivos inscritos do entregador ID 1.");
  mensagemTestePushEntregador.setAttribute("role", "status");
  mensagemTestePushEntregador.style.lineHeight = "1.5";
  mensagemTestePushEntregador.style.fontWeight = "700";
  areaEntregadores.append(botaoTestePushEntregador, mensagemTestePushEntregador);

  botaoTestePushEntregador.addEventListener("click", async () => {
    const banco = obterBancoLigfood();
    if (!banco) {
      mensagemTestePushEntregador.textContent = "Conexão indisponível. Atualize a página e tente novamente.";
      mensagemTestePushEntregador.style.color = "#b42318";
      return;
    }

    botaoTestePushEntregador.disabled = true;
    botaoTestePushEntregador.textContent = "ENVIANDO TESTE...";
    mensagemTestePushEntregador.textContent = "Validando a sessão Master e enviando o teste somente ao entregador ID 1...";
    mensagemTestePushEntregador.style.color = "#555";

    try {
      const resultado = await banco.functions.invoke("ligfood-teste-notificacao-entregador", {
        body: { entregador_id: 1 }
      });
      if (resultado.error) {
        let detalhe = resultado.error.message || "Não foi possível enviar o teste.";
        try {
          const resposta = await resultado.error.context?.clone?.().json?.();
          if (resposta?.erro) detalhe = resposta.erro;
        } catch (_) {}
        throw new Error(detalhe);
      }
      const dados = resultado.data;
      if (!dados?.sucesso) throw new Error(dados?.erro || "O servidor não confirmou o envio.");
      mensagemTestePushEntregador.textContent = "Teste enviado: " + dados.enviados + " dispositivo(s) do entregador ID 1. Confira o celular.";
      mensagemTestePushEntregador.style.color = "#16703a";
    } catch (erro) {
      console.error("Erro no teste de notificação do entregador:", erro);
      mensagemTestePushEntregador.textContent = "Teste não concluído: " + (erro.message || "verifique a sessão e tente novamente.");
      mensagemTestePushEntregador.style.color = "#b42318";
    } finally {
      botaoTestePushEntregador.disabled = false;
      botaoTestePushEntregador.textContent = "🔔 Testar notificação do entregador (ID 1)";
    }
  });

  botaoGerarAcesso.addEventListener("click", async () => {
    const banco = obterBancoLigfood();
    const email = campoEmail.value.trim().toLowerCase();
    if (!banco) {
      mensagem.textContent = "Conexão indisponível. Atualize a página e tente novamente.";
      mensagem.style.color = "#b42318";
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      mensagem.textContent = "Digite no campo E-mail o endereço já cadastrado do entregador.";
      mensagem.style.color = "#b42318";
      campoEmail.focus();
      return;
    }
    botaoGerarAcesso.disabled = true;
    botaoGerarAcesso.textContent = "GERANDO LINK...";
    mensagem.textContent = "Conferindo o cadastro e gerando um link seguro...";
    mensagem.style.color = "#555";
    linkGerado.style.display = "none";
    botaoCopiarLink.style.display = "none";
    try {
      const resultado = await banco.functions.invoke("ligfood-gerar-acesso-entregador", { body: { email } });
      if (resultado.error) {
        let detalhe = resultado.error.message || "Não foi possível gerar o link.";
        try {
          const resposta = await resultado.error.context?.clone?.().json?.();
          if (resposta?.erro) detalhe = resposta.erro;
        } catch (_) {}
        throw new Error(detalhe);
      }
      const dados = resultado.data;
      if (!dados?.ok || !dados?.link) throw new Error(dados?.erro || "O servidor não confirmou a geração do link.");
      linkGerado.href = dados.link;
      linkGerado.textContent = "Abrir link seguro de acesso para " + (dados.nome || email);
      linkGerado.target = "_blank";
      linkGerado.rel = "noopener noreferrer";
      linkGerado.style.display = "block";
      botaoCopiarLink.style.display = "block";
      mensagem.textContent = "Link gerado para a conta já existente. Nenhuma conta nova foi criada. Copie e envie o link ao entregador.";
      mensagem.style.color = "#16703a";
    } catch (erro) {
      console.error("Erro ao gerar acesso do entregador:", erro);
      mensagem.textContent = "Não foi possível gerar o link: " + (erro.message || "tente novamente.");
      mensagem.style.color = "#b42318";
    } finally {
      botaoGerarAcesso.disabled = false;
      botaoGerarAcesso.textContent = "🔗 Gerar novo link de acesso";
    }
  });

  formularioEntregador.addEventListener("submit", async evento => {
    evento.preventDefault();
    const banco = obterBancoLigfood();
    if (!banco) {
      mensagem.textContent = "Conexão com o sistema indisponível. Atualize a página e tente novamente.";
      mensagem.style.color = "#b42318";
      return;
    }
    const nome = campoNome.value.trim();
    const telefone = campoTelefone.value.trim();
    const email = campoEmail.value.trim().toLowerCase();
    if (nome.length < 3 || telefone.length < 8 || !email) {
      mensagem.textContent = "Confira o nome, telefone e e-mail antes de continuar.";
      mensagem.style.color = "#b42318";
      return;
    }
    botaoCadastrar.disabled = true;
    botaoCadastrar.textContent = "CADASTRANDO...";
    mensagem.textContent = "Enviando cadastro com segurança...";
    mensagem.style.color = "#555";
    try {
      // PRIMEIRO: conferir se o e-mail já está cadastrado.
      // Se existir, não chamar a função nem reenviar convite.
      const { data: entregadorExistente, error: erroConsulta } = await banco
        .from("entregadores")
        .select("id, nome, email")
        .eq("email", email)
        .maybeSingle();

      if (erroConsulta) {
        throw new Error("Não foi possível conferir se este entregador já está cadastrado. Nenhum novo convite foi enviado.");
      }

      if (entregadorExistente) {
        mensagem.textContent = "Este entregador já está cadastrado no LIGFOOD. Nenhuma conta duplicada ou novo convite foi criado.";
        mensagem.style.color = "#16703a";
        return;
      }

      const resultado = await banco.functions.invoke("ligfood-criar-entregador", {
        body: { nome, telefone, email }
      });
      const data = resultado.data;
      if (resultado.error) {
        let detalhe = resultado.error.message || "Não foi possível concluir o cadastro.";
        try {
          const resposta = await resultado.error.context?.clone?.().json?.();
          if (resposta?.erro) detalhe = resposta.erro;
          else if (resposta?.error) detalhe = resposta.error;
          else if (resposta?.message) detalhe = resposta.message;
        } catch (_) {}
        throw new Error(detalhe);
      }
      if (!(data?.ok || data?.success)) {
        throw new Error(data?.erro || data?.error || data?.message || "O servidor não confirmou o cadastro.");
      }
      mensagem.textContent = data.mensagem || data.message || "Entregador cadastrado. Confira se o convite chegou ao e-mail informado.";
      mensagem.style.color = "#16703a";
      formularioEntregador.reset();
    } catch (erro) {
      console.error("Erro ao cadastrar entregador:", erro);
      mensagem.textContent = "Não foi possível cadastrar: " + (erro.message || "verifique a conexão e tente novamente.");
      mensagem.style.color = "#b42318";
    } finally {
      botaoCadastrar.disabled = false;
      botaoCadastrar.textContent = "Cadastrar e enviar convite";
    }
  });

  painel.insertBefore(menu, painel.firstChild);
  painel.insertBefore(areaPedidos, menu.nextSibling);
  painel.insertBefore(areaRestaurantes, areaPedidos.nextSibling);
  painel.insertBefore(areaEntregadores, areaRestaurantes.nextSibling);
  painel.insertBefore(areaMapaEntregadores, areaEntregadores.nextSibling);
  painel.insertBefore(areaVisaoGeral, areaMapaEntregadores.nextSibling);
  painel.insertBefore(areaFinanceiro, areaVisaoGeral.nextSibling);
  painel.insertBefore(areaFundoCentral, areaFinanceiro.nextSibling);
  painel.insertBefore(areaCampanhas, areaFundoCentral.nextSibling);
  painel.insertBefore(areaTaxasBairro, areaCampanhas.nextSibling);
  painel.insertBefore(areaCoberturaEntrega, areaTaxasBairro.nextSibling);
  painel.insertBefore(areaPagamentosEntregadores, areaCoberturaEntrega.nextSibling);
  painel.insertBefore(areaIndicacoes, areaTaxasBairro.nextSibling);
  painel.insertBefore(areaCarteiras, areaIndicacoes.nextSibling);
  painel.insertBefore(areaComunicados, areaCarteiras.nextSibling);

  // INÍCIO — MAPA AO VIVO DOS ENTREGADORES
  const tituloMapa = criarElementoLigfood("h2", "", "📍 Entregadores em tempo real");
  tituloMapa.style.color = "#126b36";
  const textoMapa = criarElementoLigfood("p", "", "Veja no mapa todos os entregadores disponíveis que estão compartilhando a localização.");
  textoMapa.style.lineHeight = "1.5";
  const resumoMapa = criarElementoLigfood("div", "");
  resumoMapa.style.cssText = "padding:12px;margin:10px 0;background:#edf8f0;border-radius:12px;color:#176b36;font-weight:700;";
  resumoMapa.textContent = "Preparando mapa...";
  const mapaBotoes = criarElementoLigfood("div", "");
  mapaBotoes.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin:10px 0;";
  const botaoAtualizarMapa = criarElementoLigfood("button", "botao-principal", "↻ Atualizar agora");
  botaoAtualizarMapa.type = "button";
  botaoAtualizarMapa.style.minHeight = "44px";
  const mapaElemento = criarElementoLigfood("div", "");
  mapaElemento.id = "mapa-entregadores-master";
  mapaElemento.style.cssText = "width:100%;height:430px;min-height:320px;border:1px solid #d7e5da;border-radius:14px;overflow:hidden;background:#eef3ef;z-index:1;";
  const listaLocalizacoes = criarElementoLigfood("div", "");
  listaLocalizacoes.style.cssText = "display:grid;gap:9px;margin-top:14px;";
  const avisoMapa = criarElementoLigfood("p", "");
  avisoMapa.style.cssText = "font-size:13px;color:#667085;line-height:1.5;";
  avisoMapa.textContent = "Atualização automática a cada 10 segundos enquanto esta tela estiver aberta. A localização só é compartilhada quando o entregador fica disponível.";
  mapaBotoes.appendChild(botaoAtualizarMapa);
  areaMapaEntregadores.append(botaoVoltarMapaEntregadores, tituloMapa, textoMapa, resumoMapa, mapaBotoes, mapaElemento, listaLocalizacoes, avisoMapa);

  let mapaLeafletMaster = null;
  let marcadoresMapaMaster = new Map();
  let intervaloMapaMaster = null;
  let carregandoLeafletMaster = false;
  // ID do entregador que o Master escolheu acompanhar no mapa.
  let entregadorAcompanhadoMaster = null;

  function textoTempoLocalizacaoMaster(data) {
    const instante = new Date(data).getTime();
    if (!Number.isFinite(instante)) return "Horário não informado";
    const segundos = Math.max(0, Math.floor((Date.now() - instante) / 1000));
    if (segundos < 60) return "Atualizada há " + segundos + " s";
    const minutos = Math.floor(segundos / 60);
    if (minutos < 60) return "Atualizada há " + minutos + (minutos === 1 ? " minuto" : " minutos");
    const horas = Math.floor(minutos / 60);
    if (horas < 24) return "Atualizada há " + horas + (horas === 1 ? " hora" : " horas");
    return "Atualizada em " + new Date(data).toLocaleString("pt-BR");
  }

  function acompanharEntregadorNoMapaMaster(id) {
    const chave = String(id);
    const marcador = marcadoresMapaMaster.get(chave);
    if (!marcador || !mapaLeafletMaster) {
      resumoMapa.textContent = "Aguardando a próxima localização deste entregador...";
      entregadorAcompanhadoMaster = chave;
      return;
    }
    entregadorAcompanhadoMaster = chave;
    mapaLeafletMaster.setView(marcador.getLatLng(), 17, { animate: true });
    marcador.openPopup();
    listaLocalizacoes.querySelectorAll("[data-entregador-id]").forEach(cartao => {
      cartao.style.outline = cartao.dataset.entregadorId === chave ? "2px solid #168a45" : "none";
    });
  }

  function carregarBibliotecaMapaMaster() {
    return new Promise((resolve, reject) => {
      if (window.L && window.L.map) { resolve(); return; }
      if (carregandoLeafletMaster) {
        const verificar = setInterval(() => {
          if (window.L && window.L.map) { clearInterval(verificar); resolve(); }
        }, 150);
        setTimeout(() => { clearInterval(verificar); if (!(window.L && window.L.map)) reject(new Error("Não foi possível carregar o mapa.")); }, 12000);
        return;
      }
      carregandoLeafletMaster = true;
      if (!document.getElementById("ligfood-leaflet-css")) {
        const css = document.createElement("link");
        css.id = "ligfood-leaflet-css";
        css.rel = "stylesheet";
        css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(css);
      }
      const script = document.createElement("script");
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.onload = () => { carregandoLeafletMaster = false; resolve(); };
      script.onerror = () => { carregandoLeafletMaster = false; reject(new Error("Não foi possível carregar o mapa. Confira a conexão com a internet.")); };
      document.head.appendChild(script);
    });
  }

  async function atualizarMapaEntregadoresMaster() {
    const banco = obterBancoLigfood();
    if (!banco) return;
    resumoMapa.textContent = "Atualizando posições...";
    try {
      const [resLocais, resEntregadores, resPedidos, resRestaurantes] = await Promise.all([
        banco.from("localizacoes_entregadores").select("entregador_id,latitude,longitude,precisao_metros,atualizado_em,online").eq("online", true),
        banco.from("entregadores").select("id,nome,disponivel,ativo").eq("ativo", true).order("nome"),
        banco.from("pedidos").select("id,entregador_id,status,status_aceite_entregador,etapa_entrega,restaurante_id,nome_cliente,endereco_entrega,codigo_retirada,criado_em").not("entregador_id", "is", null).order("criado_em", { ascending: false }),
        banco.from("restaurantes").select("id,nome")
      ]);
      if (resLocais.error) throw resLocais.error;
      if (resEntregadores.error) throw resEntregadores.error;
      if (resPedidos.error) throw resPedidos.error;

      // O nome do restaurante enriquece o cartão; se a consulta falhar, o mapa continua funcionando.
      const nomesRestaurantes = new Map((resRestaurantes.data || []).map(r => [String(r.id), r.nome]));
      // Considerar todos os entregadores ativos, inclusive quem está offline.
      const entregadores = resEntregadores.data || [];
      const nomes = new Map(entregadores.map(e => [String(e.id), e]));
      const pedidosAtivos = (resPedidos.data || []).filter(p =>
        p.entregador_id != null && !["delivered", "cancelled"].includes(String(p.status || "").toLowerCase())
      );
      const pedidosPorEntregador = new Map();
      pedidosAtivos.forEach(p => {
        const chave = String(p.entregador_id);
        if (!pedidosPorEntregador.has(chave)) pedidosPorEntregador.set(chave, []);
        pedidosPorEntregador.get(chave).push(p);
      });

      function situacaoEntregadorMaster(entregador) {
        const pedidos = pedidosPorEntregador.get(String(entregador.id)) || [];
        const pedido = pedidos[0];
        if (pedido) {
          const etapa = String(pedido.etapa_entrega || "");
          if (pedido.status === "out_for_delivery" && etapa === "chegou_cliente") {
            return { codigo: "entrega", titulo: "CHEGOU AO CLIENTE", detalhe: "Pedido #" + String(pedido.id).padStart(4, "0"), cor: "#2563eb", pedido };
          }
          if (pedido.status === "out_for_delivery") {
            return { codigo: "entrega", titulo: "EM ROTA DE ENTREGA", detalhe: "Pedido #" + String(pedido.id).padStart(4, "0"), cor: "#2563eb", pedido };
          }
          if (pedido.status_aceite_entregador === "accepted") {
            const etapaTexto = etapa === "chegou_restaurante" ? "No restaurante" : "Entrega aceita";
            return { codigo: "entrega", titulo: "EM ATENDIMENTO", detalhe: etapaTexto + " • Pedido #" + pedido.id, cor: "#2563eb", pedido };
          }
          return { codigo: "chamado", titulo: "CHAMADO PARA ENTREGA", detalhe: "Aguardando resposta • Pedido #" + pedido.id, cor: "#d97706", pedido };
        }
        if (entregador.disponivel === true) {
          return { codigo: "disponivel", titulo: "DISPONÍVEL", detalhe: "Aguardando novo pedido", cor: "#168a45", pedido: null };
        }
        return { codigo: "offline", titulo: "OFFLINE", detalhe: "Não está disponível para entregas", cor: "#667085", pedido: null };
      }

      const locais = (resLocais.data || []).filter(p => nomes.has(String(p.entregador_id)) && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)));
      const agora = Date.now();
      const recentes = locais.filter(p => agora - new Date(p.atualizado_em).getTime() <= 120000);
      const situacoes = entregadores.map(e => ({ entregador: e, situacao: situacaoEntregadorMaster(e) }));
      const totalDisponiveis = situacoes.filter(x => x.situacao.codigo === "disponivel").length;
      const totalEmEntrega = situacoes.filter(x => x.situacao.codigo === "entrega").length;
      const totalChamados = situacoes.filter(x => x.situacao.codigo === "chamado").length;
      const totalOffline = situacoes.filter(x => x.situacao.codigo === "offline").length;
      resumoMapa.textContent = totalDisponiveis + " disponíveis • " + totalEmEntrega + " em entrega • " + totalChamados + " chamados • " + totalOffline + " offline • " + recentes.length + " posições recentes";

      listaLocalizacoes.replaceChildren();
      if (!entregadores.length) {
        listaLocalizacoes.textContent = "Nenhum entregador cadastrado e ativo.";
        entregadorAcompanhadoMaster = null;
      } else {
        situacoes.forEach(({ entregador: e, situacao }) => {
          const pos = locais.find(p => String(p.entregador_id) === String(e.id));
          const fresco = Boolean(pos && agora - new Date(pos.atualizado_em).getTime() <= 120000);
          const cartao = criarElementoLigfood("div", "");
          cartao.dataset.entregadorId = String(e.id);
          cartao.style.cssText = "padding:13px;border:1px solid #dce8df;border-left:5px solid " + situacao.cor + ";border-radius:12px;background:#fff;transition:outline .15s;";
          const nome = criarElementoLigfood("strong", "", "🛵 " + (e.nome || "Entregador"));
          nome.style.cssText = "display:block;font-size:16px;color:#173b25;";
          const estado = criarElementoLigfood("span", "", situacao.titulo);
          estado.style.cssText = "display:inline-block;margin-top:8px;padding:5px 9px;border-radius:20px;background:" + situacao.cor + "18;color:" + situacao.cor + ";font-size:11px;font-weight:900;letter-spacing:.3px;";
          const detalhe = criarElementoLigfood("span", "", situacao.detalhe);
          detalhe.style.cssText = "display:block;margin-top:6px;font-size:13px;font-weight:700;color:#34463a;";

          // DETALHES DO PEDIDO ATRIBUÍDO: visíveis ao Master sem abrir outra tela.
          if (situacao.pedido) {
            const pedido = situacao.pedido;
            const infoPedido = criarElementoLigfood("div", "");
            infoPedido.style.cssText = "display:grid;gap:5px;margin-top:10px;padding:10px;border-radius:9px;background:#f5f8f6;border:1px solid #e2ebe4;font-size:13px;color:#26382c;line-height:1.4;";
            const restauranteNome = nomesRestaurantes.get(String(pedido.restaurante_id)) || ("Restaurante #" + pedido.restaurante_id);
            infoPedido.appendChild(criarElementoLigfood("strong", "", "🏪 " + restauranteNome));
            if (pedido.nome_cliente) infoPedido.appendChild(criarElementoLigfood("span", "", "👤 Cliente: " + pedido.nome_cliente));
            if (pedido.endereco_entrega) infoPedido.appendChild(criarElementoLigfood("span", "", "📍 Entrega: " + pedido.endereco_entrega));
            if (pedido.codigo_retirada) infoPedido.appendChild(criarElementoLigfood("span", "", "Número do pedido: #" + String(pedido.id).padStart(4, "0")));
            if (pedido.status_aceite_entregador !== "accepted" && pedido.status !== "out_for_delivery") {
              infoPedido.appendChild(criarElementoLigfood("span", "", "⏳ Aguardando o entregador aceitar o chamado."));
            } else if (pedido.etapa_entrega === "chegou_restaurante") {
              infoPedido.appendChild(criarElementoLigfood("span", "", "🛵 Entregador informou que chegou ao restaurante."));
            } else if (pedido.etapa_entrega === "chegou_cliente") {
              infoPedido.appendChild(criarElementoLigfood("span", "", "🏁 Entregador informou que chegou ao cliente."));
            }
            cartao.appendChild(infoPedido);
          }

          const local = criarElementoLigfood("span", "", !pos ? "Localização indisponível" : (fresco ? "● GPS atualizado • " : "● GPS antigo • ") + textoTempoLocalizacaoMaster(pos.atualizado_em));
          local.style.cssText = "display:block;margin-top:5px;font-size:12px;font-weight:600;color:" + (fresco ? "#168a45" : "#b45309") + ";";
          const botaoSeguir = criarElementoLigfood("button", "botao-secundario", "📍 Acompanhar no mapa");
          botaoSeguir.type = "button";
          botaoSeguir.disabled = !pos;
          botaoSeguir.style.cssText = "margin-top:10px;min-height:40px;padding:8px 12px;border:1px solid " + (pos ? "#168a45" : "#cbd5ce") + ";border-radius:9px;background:" + (pos ? "#edf8f0" : "#f2f4f7") + ";color:" + (pos ? "#126b36" : "#667085") + ";font-weight:700;";
          botaoSeguir.addEventListener("click", () => acompanharEntregadorNoMapaMaster(e.id));
          cartao.append(nome, estado, detalhe, local, botaoSeguir);
          listaLocalizacoes.appendChild(cartao);
        });
      }
      if (!mapaLeafletMaster) {
        await carregarBibliotecaMapaMaster();
        mapaLeafletMaster = window.L.map(mapaElemento, { scrollWheelZoom: true }).setView([-23.45, -46.53], 11);
        window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
        }).addTo(mapaLeafletMaster);
      }
      mapaLeafletMaster.invalidateSize();
      marcadoresMapaMaster.forEach(m => m.remove());
      marcadoresMapaMaster.clear();
      const pontos = [];
      // Oculta somente o marcador pessoal do entregador de teste #1 no mapa Master; mantém o registro e os demais entregadores.
      locais.filter(p => String(p.entregador_id) !== "1").forEach(p => {
        const entregador = nomes.get(String(p.entregador_id));
        const minutos = Math.max(0, Math.floor((agora - new Date(p.atualizado_em).getTime()) / 60000));
        const fresco = minutos <= 2;
        const marcador = window.L.circleMarker([Number(p.latitude), Number(p.longitude)], {
          radius: 10, color: fresco ? "#126b36" : "#b45309", weight: 3,
          fillColor: fresco ? "#22c55e" : "#f59e0b", fillOpacity: 0.9
        }).addTo(mapaLeafletMaster);
        const nomeSeguro = escaparHTMLLigfood(entregador.nome || "Entregador");
        const situacao = situacaoEntregadorMaster(entregador);
        marcador.setStyle({
          color: fresco ? situacao.cor : "#b45309",
          fillColor: situacao.cor,
          fillOpacity: 0.9
        });
        marcador.bindPopup("<strong>" + nomeSeguro + "</strong><br><b>" + situacao.titulo + "</b>" +
          (situacao.pedido ? "<br>Pedido #" + situacao.pedido.id : "") +
          "<br>" + textoTempoLocalizacaoMaster(p.atualizado_em) +
          (p.precisao_metros ? "<br>Precisão aproximada: " + Math.round(p.precisao_metros) + " m" : ""));
        marcador.on("click", () => acompanharEntregadorNoMapaMaster(p.entregador_id));
        marcadoresMapaMaster.set(String(p.entregador_id), marcador);
        pontos.push([Number(p.latitude), Number(p.longitude)]);
      });
      if (entregadorAcompanhadoMaster && marcadoresMapaMaster.has(String(entregadorAcompanhadoMaster))) {
        const marcadorSeguido = marcadoresMapaMaster.get(String(entregadorAcompanhadoMaster));
        mapaLeafletMaster.setView(marcadorSeguido.getLatLng(), 17);
        marcadorSeguido.openPopup();
        listaLocalizacoes.querySelectorAll("[data-entregador-id]").forEach(cartao => {
          cartao.style.outline = cartao.dataset.entregadorId === String(entregadorAcompanhadoMaster) ? "2px solid #168a45" : "none";
        });
      } else {
        entregadorAcompanhadoMaster = null;
        if (pontos.length === 1) mapaLeafletMaster.setView(pontos[0], 16);
        else if (pontos.length > 1) mapaLeafletMaster.fitBounds(window.L.latLngBounds(pontos).pad(0.18), { maxZoom: 15 });
      }
      avisoMapa.textContent = "Toque em um marcador ou em “Acompanhar no mapa” para focar um entregador. O mapa atualiza a posição a cada 10 segundos. Pontos verdes são recentes; amarelos indicam posição com mais de 2 minutos.";
    } catch (erro) {
      console.error("Erro ao atualizar mapa dos entregadores:", erro);
      resumoMapa.textContent = "Não foi possível atualizar as localizações.";
      avisoMapa.textContent = erro.message || "Confira se o SQL de localização foi executado e se o Master tem acesso.";
    }
  }

  function iniciarAtualizacaoMapaMaster() {
    if (intervaloMapaMaster) clearInterval(intervaloMapaMaster);
    atualizarMapaEntregadoresMaster();
    intervaloMapaMaster = setInterval(atualizarMapaEntregadoresMaster, 10000);
    setTimeout(() => { if (mapaLeafletMaster) mapaLeafletMaster.invalidateSize(); }, 350);
  }
  function pararAtualizacaoMapaMaster() {
    if (intervaloMapaMaster) clearInterval(intervaloMapaMaster);
    intervaloMapaMaster = null;
  }
  // FIM — MAPA AO VIVO DOS ENTREGADORES

  function ocultarTodasAreasMaster() {
    [areaPedidos, areaRestaurantes, areaEntregadores, areaMapaEntregadores, areaVisaoGeral, areaFinanceiro, areaFundoCentral, areaCampanhas, areaTaxasBairro, areaCoberturaEntrega, areaPagamentosEntregadores, areaIndicacoes, areaCarteiras, areaComunicados]
      .forEach(area => area.style.display = "none");
  }
  function mostrarMenu() {
    salvarSecao("menu");
    menu.style.display = "block";
    ocultarTodasAreasMaster();
    pararAtualizacaoMapaMaster();
  }
  function mostrarPedidos() {
    salvarSecao("pedidos");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaPedidos.style.display = "block";
    pararAtualizacaoMapaMaster();
    carregarPedidosAdminLigfood();
  }
  function mostrarRestaurantes() {
    salvarSecao("restaurantes");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaRestaurantes.style.display = "block";
    pararAtualizacaoMapaMaster();
    carregarRestaurantesAdminLigfood();
  }
  function mostrarEntregadores() {
    salvarSecao("entregadores");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaEntregadores.style.display = "block";
    pararAtualizacaoMapaMaster();
    carregarPerfisEntregadoresMaster();
    carregarHistoricoEntregasMaster();
  }
  function mostrarMapaEntregadores() {
    salvarSecao("mapa-entregadores");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaMapaEntregadores.style.display = "block";
    iniciarAtualizacaoMapaMaster();
  }

  function mostrarVisaoGeral() {
    salvarSecao("visao-geral");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaVisaoGeral.style.display = "block";
    pararAtualizacaoMapaMaster();
  }
  function mostrarFinanceiro() {
    salvarSecao("financeiro");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaFinanceiro.style.display = "block";
    pararAtualizacaoMapaMaster();
  }

  function mostrarFundoCentral() {
    salvarSecao("fundo-central");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaFundoCentral.style.display = "block";
    pararAtualizacaoMapaMaster();
    atualizarSaldoFundoCentral();
  }
  function mostrarCampanhas() {
    salvarSecao("campanhas");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaCampanhas.style.display = "block";
    pararAtualizacaoMapaMaster();
  }
  function mostrarTaxasBairro() {
    salvarSecao("taxas-bairro");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaTaxasBairro.style.display = "block";
    pararAtualizacaoMapaMaster();
  }
  function mostrarCoberturaEntrega() {
    salvarSecao("cobertura-entrega");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaCoberturaEntrega.style.display = "block";
    pararAtualizacaoMapaMaster();
  }
  function mostrarPagamentosEntregadores() {
    salvarSecao("pagamentos-entregadores");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaPagamentosEntregadores.style.display = "block";
    pararAtualizacaoMapaMaster();
    atualizarPainelPagamentosEntregadores().catch(erro => console.error("Erro ao atualizar pagamentos dos entregadores:", erro));
  }
  function mostrarIndicacoes() {
    salvarSecao("indicacoes");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaIndicacoes.style.display = "block";
    pararAtualizacaoMapaMaster();
  }
  function mostrarCarteiras() {
    salvarSecao("carteiras");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaCarteiras.style.display = "block";
    pararAtualizacaoMapaMaster();
  }
  function mostrarComunicados() {
    salvarSecao("comunicados");
    menu.style.display = "none";
    ocultarTodasAreasMaster();
    areaComunicados.style.display = "block";
    pararAtualizacaoMapaMaster();
    carregarDestinosComunicadosMaster();
  }

  botaoAtualizarMapa.addEventListener("click", atualizarMapaEntregadoresMaster);
  botaoVisaoGeral.addEventListener("click", mostrarVisaoGeral);
  botaoPedidos.addEventListener("click", mostrarPedidos);
  botaoRestaurantes.addEventListener("click", mostrarRestaurantes);
  botaoEntregadores.addEventListener("click", mostrarEntregadores);
  botaoMapaEntregadores.addEventListener("click", mostrarMapaEntregadores);
  botaoFinanceiro.addEventListener("click", mostrarFinanceiro);
  botaoFundoCentral.addEventListener("click", mostrarFundoCentral);
  botaoCampanhas.addEventListener("click", mostrarCampanhas);
  botaoTaxasBairro.addEventListener("click", mostrarTaxasBairro);
  botaoCoberturaEntrega.addEventListener("click", mostrarCoberturaEntrega);
  botaoPagamentosEntregadores.addEventListener("click", mostrarPagamentosEntregadores);
  botaoIndicacoes.addEventListener("click", mostrarIndicacoes);
  botaoCarteiras.addEventListener("click", mostrarCarteiras);
  botaoComunicados.addEventListener("click", mostrarComunicados);
  botaoVoltarVisaoGeral.addEventListener("click", mostrarMenu);
  botaoVoltarFinanceiro.addEventListener("click", mostrarMenu);
  botaoVoltarPedidos.addEventListener("click", mostrarMenu);
  botaoVoltarRestaurantes.addEventListener("click", mostrarMenu);
  botaoVoltarEntregadores.addEventListener("click", mostrarMenu);
  botaoVoltarMapaEntregadores.addEventListener("click", mostrarMenu);

  if (sair) {
    sair.addEventListener("click", () => {
      try { localStorage.removeItem(chaveMemoria); }
      catch (erro) { console.warn("Não foi possível limpar a memória Master:", erro); }
      sairMasterLigfood();
    });
  }

  // Restaurar a última área utilizada após recarregar a página.
  // Se ainda não houver uma escolha salva, abrir diretamente Pedidos.
  const secaoSalva = recuperarSecao();
  if (secaoSalva === "comunicados") {
    mostrarComunicados();
  } else if (secaoSalva === "fundo-central") {
    mostrarFundoCentral();
  } else if (secaoSalva === "campanhas") {
    mostrarCampanhas();
  } else if (secaoSalva === "taxas-bairro") {
    mostrarTaxasBairro();
  } else if (secaoSalva === "cobertura-entrega") {
    mostrarCoberturaEntrega();
  } else if (secaoSalva === "pagamentos-entregadores") {
    mostrarPagamentosEntregadores();
  } else if (secaoSalva === "indicacoes") {
    mostrarIndicacoes();
  } else if (secaoSalva === "carteiras") {
    mostrarCarteiras();
  } else if (secaoSalva === "visao-geral") {
    mostrarVisaoGeral();
  } else if (secaoSalva === "financeiro") {
    mostrarFinanceiro();
  } else if (secaoSalva === "restaurantes") {
    mostrarRestaurantes();
  } else if (secaoSalva === "entregadores") {
    mostrarEntregadores();
  } else if (secaoSalva === "mapa-entregadores") {
    mostrarMapaEntregadores();
  } else if (secaoSalva === "menu") {
    mostrarMenu();
  } else {
    mostrarPedidos();
  }
}

/* =========================================================
   LIGFOOD — MENU MASTER COM MEMÓRIA DA ÚLTIMA SEÇÃO
   FIM
   ========================================================= */

/* =========================================================
   BLOCO 12 — FIM
   ========================================================= */



/* =========================================================
   LIGFOOD — CENTRAL MASTER DE COMUNICADOS PUSH
   ========================================================= */
/* =========================================================
   LIGFOOD — CENTRAL MASTER DE COMUNICADOS PUSH
   ========================================================= */
let destinosComunicadosMasterCarregados=false;
let historicoComunicadosMasterCarregado=false;

async function carregarDestinosComunicadosMaster(){
 const banco=obterBancoLigfood();
 const publico=document.getElementById("master-push-publico");
 const destino=document.getElementById("master-push-destino");
 if(!banco||!publico||!destino)return;
 const tipoPublico=publico.value;
 destino.innerHTML="";
 const todos=document.createElement("option");
 todos.value="todos";
 todos.textContent=tipoPublico==="entregadores"?"Todos os entregadores ativos":"Todos os restaurantes ativos";
 destino.appendChild(todos);
 const tabela=tipoPublico==="entregadores"?"entregadores":"restaurantes";
 const campos=tipoPublico==="entregadores"?"id,nome,ativo":"id,nome,ativo";
 const {data,error}=await banco.from(tabela).select(campos).order("nome",{ascending:true});
 if(error){
  const status=document.getElementById("master-push-status");
  if(status)status.textContent="Não foi possível carregar destinatários: "+error.message;
  return;
 }
 (data||[]).forEach(pessoa=>{
  const option=document.createElement("option");
  option.value=String(pessoa.id);
  option.textContent=(pessoa.nome||"Cadastro")+" (#"+pessoa.id+")"+(pessoa.ativo===false?" — inativo":"");
  destino.appendChild(option);
 });
 destinosComunicadosMasterCarregados=true;
}

async function carregarHistoricoComunicadosMaster(){
 const banco=obterBancoLigfood();
 const lista=document.getElementById("master-push-historico");
 const status=document.getElementById("master-push-historico-status");
 if(!banco||!lista)return;
 lista.textContent="Carregando histórico…";
 const {data,error}=await banco.from("ligfood_push_historico")
  .select("id,publico,destinatario_nome,tipo,titulo,mensagem,teste,dispositivos_encontrados,enviados,removidos,falhas,criado_em")
  .order("criado_em",{ascending:false}).limit(25);
 if(error){
  lista.textContent="Histórico indisponível: "+error.message;
  if(status)status.textContent="Verifique a sessão Master.";
  return;
 }
 lista.innerHTML="";
 if(!data?.length){lista.textContent="Nenhum comunicado enviado ainda.";return;}
 data.forEach(item=>{
  const card=document.createElement("article");
  card.style.cssText="padding:12px;margin:10px 0;border:1px solid #dce8df;border-radius:12px;background:#fff;";
  const dataHora=new Date(item.criado_em).toLocaleString("pt-BR");
  const publicoNome=item.publico==="entregadores"?"Entregadores":"Restaurantes";
  const linha=document.createElement("p");
  linha.style.cssText="margin:0 0 6px;font-size:13px;color:#52645a;";
  linha.textContent=dataHora+" · "+publicoNome+" · "+(item.destinatario_nome||"Todos")+(item.teste?" · TESTE":"");
  const titulo=document.createElement("strong");
  titulo.textContent=item.titulo;
  const texto=document.createElement("p");
  texto.style.cssText="margin:6px 0;white-space:pre-wrap;";
  texto.textContent=item.mensagem;
  const resultado=document.createElement("p");
  resultado.style.cssText="margin:0;font-size:13px;color:#176b39;";
  resultado.textContent="Dispositivos: "+item.dispositivos_encontrados+" · Enviados: "+item.enviados+" · Removidos: "+item.removidos+" · Falhas: "+item.falhas;
  card.append(linha,titulo,texto,resultado);
  lista.appendChild(card);
 });
 historicoComunicadosMasterCarregado=true;
}

function prepararCentralComunicadosMaster(){
 const area=document.getElementById("master-area-comunicados");
 if(!area||area.dataset.iniciado==="sim")return;
 area.dataset.iniciado="sim";
 const voltar=criarElementoLigfood("button","botao-secundario","← Voltar ao menu");
 voltar.type="button";
 voltar.style.cssText="display:block;width:100%;min-height:48px;margin:0 0 16px;padding:12px 16px;background:#e8f5ec;color:#126b36;border:2px solid #168a45;border-radius:10px;font-size:16px;font-weight:700;";
 voltar.addEventListener("click",()=>{document.getElementById("master-menu-principal")?.style.setProperty("display","block");area.style.display="none";try{localStorage.setItem("ligfoodMasterSecaoAtiva","menu");}catch(_){}});
 const titulo=criarElementoLigfood("h2","","📣 Central de comunicados e notificações");
 const descricao=criarElementoLigfood("p","","Administre avisos enviados aos aplicativos LIGFOOD. Os alertas automáticos de pedidos e ofertas continuam separados.");
 const aviso=criarElementoLigfood("p","","Envio imediato somente para dispositivos que ativaram o Push. A Central não altera pedidos, entregas ou permissões dos aplicativos.");
 aviso.style.cssText="padding:12px;border-radius:10px;background:#f0f8f2;color:#245b35;line-height:1.5;";
 const form=document.createElement("form");
 form.style.cssText="display:grid;gap:12px;max-width:680px;padding:16px;border:1px solid #dce8df;border-radius:14px;background:#fff;";
 function label(text,control){const l=criarElementoLigfood("label","","");l.textContent=text;l.style.cssText="display:grid;gap:6px;font-weight:700;color:#33483a;";l.appendChild(control);return l;}
 function selectBase(){const s=document.createElement("select");s.style.cssText="width:100%;min-height:44px;padding:10px;border:1px solid #bdcfc2;border-radius:9px;background:#fff;";return s;}
 function inputBase(){const x=document.createElement("input");x.style.cssText="width:100%;min-height:44px;box-sizing:border-box;padding:10px;border:1px solid #bdcfc2;border-radius:9px;";return x;}
 const publico=selectBase();publico.id="master-push-publico";
 publico.innerHTML='<option value="restaurantes">Restaurantes parceiros</option><option value="entregadores">Entregadores</option><option value="clientes" disabled>Clientes — preparação pendente</option>';
 const destino=selectBase();destino.id="master-push-destino";
 const tipo=selectBase();tipo.id="master-push-tipo";tipo.innerHTML='<option value="normal">Mensagem normal</option><option value="app_update">Atualização do aplicativo</option><option value="aviso">Aviso importante</option><option value="manutencao">Manutenção programada</option><option value="novidade">Novidades e melhorias</option>';
 const assunto=inputBase();assunto.id="master-push-titulo";assunto.type="text";assunto.maxLength=70;assunto.required=true;assunto.placeholder="Ex.: Aviso importante do LIGFOOD";
 const mensagem=document.createElement("textarea");mensagem.id="master-push-mensagem";mensagem.rows=4;mensagem.maxLength=220;mensagem.required=true;mensagem.placeholder="Escreva o comunicado…";mensagem.style.cssText="width:100%;box-sizing:border-box;padding:10px;border:1px solid #bdcfc2;border-radius:9px;";
 const previa=document.createElement("div");previa.style.cssText="padding:14px;border:1px solid #dce8df;border-radius:12px;background:#f7fbf8;";
 const previaTitulo=criarElementoLigfood("strong","","Prévia da notificação");
 const previaTexto=criarElementoLigfood("p","","O título e a mensagem aparecerão aqui.");
 previaTexto.style.cssText="margin:8px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;";
 previa.append(previaTitulo,previaTexto);
 const teste=criarElementoLigfood("button","botao-secundario","🔔 Enviar teste ao destinatário selecionado");
 teste.type="button";teste.style.cssText="min-height:46px;border:1px solid #168a45;border-radius:9px;padding:10px;background:#eef8f0;color:#176b39;font-weight:700;";
 const enviar=criarElementoLigfood("button","botao-principal","📨 Enviar comunicado");
 enviar.type="submit";enviar.style.minHeight="48px";
 const status=criarElementoLigfood("p","","");status.id="master-push-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 const notaCliente=criarElementoLigfood("p","","Clientes: o cadastro de Push ainda não está ativo no aplicativo do cliente. Por isso, o envio para esse público permanece bloqueado.");
 notaCliente.style.cssText="font-size:13px;color:#765b19;background:#fff8e6;padding:10px;border-radius:9px;";
 form.append(label("Público",publico),label("Destinatário",destino),label("Tipo de comunicado",tipo),label("Título",assunto),label("Mensagem",mensagem),previa,teste,enviar,status,notaCliente);
 publico.addEventListener("change",()=>carregarDestinosComunicadosMaster());
 function atualizarPrevia(){previaTitulo.textContent=assunto.value.trim()||"Prévia da notificação";previaTexto.textContent=mensagem.value.trim()||"O texto da notificação aparecerá aqui."; }
 assunto.addEventListener("input",atualizarPrevia);
 mensagem.addEventListener("input",atualizarPrevia);
 tipo.addEventListener("change",()=>{
  if(tipo.value==="app_update"&&!/atualiza/i.test(assunto.value))assunto.value="Atualização: "+assunto.value;
  atualizarPrevia();
 });
 async function enviarPush(testeMaster){
  const banco=obterBancoLigfood();
  if(!banco){status.textContent="Conexão indisponível. Atualize o painel.";return;}
  const {data:sessionData,error:sessionError}=await banco.auth.getSession();
  if(sessionError||!sessionData?.session){status.textContent="Sua sessão Master expirou. Entre novamente.";return;}
  const publicoValor=publico.value;
  if(publicoValor==="clientes"){status.textContent="Push para clientes ainda não está disponível.";return;}
  if(testeMaster&&destino.value==="todos"){status.textContent="Para testar com segurança, escolha primeiro um destinatário específico.";return;}
  const tituloInformado=assunto.value.trim();
  const body=mensagem.value.trim();
  if(!tituloInformado||!body){status.textContent="Preencha o título e a mensagem.";return;}
  const destinoValor=destino.value;
  const nomeDestino=destinoValor==="todos"?(publicoValor==="entregadores"?"Todos os entregadores ativos":"Todos os restaurantes ativos"):destino.options[destino.selectedIndex]?.textContent||"Destinatário selecionado";
  const ehAtualizacao=tipo.value==="app_update";
  const tituloPush=ehAtualizacao&&!/atualiza/i.test(tituloInformado)?"Atualização: "+tituloInformado:tituloInformado;
  const confirmacao=testeMaster
   ?"Enviar uma notificação de teste somente para "+nomeDestino+"?"
   :"Confirmar envio para "+nomeDestino+"?\n\nTítulo: "+tituloPush+"\nMensagem: "+body+"\n\nO envio será feito imediatamente.";
  if(!window.confirm(confirmacao))return;
  const botao=testeMaster?teste:enviar;
  botao.disabled=true;botao.textContent=testeMaster?"Enviando teste…":"Enviando…";
  status.textContent=testeMaster?"Enviando teste somente ao Master…":"Enviando aos dispositivos autorizados…";
  try{
   const {data,error}=await banco.functions.invoke("ligfood-push-comunicados",{
    body:{publico:publicoValor,destinatario_id:destinoValor==="todos"?null:Number(destinoValor),titulo:tituloPush,mensagem:body,tipo:tipo.value,teste:testeMaster}
   });
   if(error)throw error;
   if(!data?.ok)throw new Error(data?.erro||"O servidor não confirmou o envio.");
   status.textContent=(testeMaster?"Teste concluído. ":"Envio concluído. ")+
    "Encontrados: "+Number(data.dispositivos||0)+" · Enviados: "+Number(data.enviados||0)+" · Falhas: "+Number(data.falhas||0)+".";
   if(!testeMaster){form.reset();publico.value=publicoValor;await carregarDestinosComunicadosMaster();destino.value="todos";atualizarPrevia();}
   await carregarHistoricoComunicadosMaster();
  }catch(error){
   console.error("Erro no comunicado push:",error);
   status.textContent=error.message||"Não foi possível enviar o comunicado.";
  }finally{
   botao.disabled=false;botao.textContent=testeMaster?"🔔 Enviar teste somente ao meu Master":"📨 Enviar comunicado";
  }
 }
 teste.addEventListener("click",()=>enviarPush(true));
 form.addEventListener("submit",event=>{event.preventDefault();enviarPush(false);});
 const historicoTitulo=criarElementoLigfood("h3","","🕘 Histórico de envios");
 const atualizar=criarElementoLigfood("button","botao-secundario","↻ Atualizar histórico");
 atualizar.type="button";atualizar.style.cssText="min-height:42px;padding:8px 12px;margin:6px 0;";
 atualizar.addEventListener("click",carregarHistoricoComunicadosMaster);
 const historicoStatus=criarElementoLigfood("p","","Últimos 25 comunicados enviados.");historicoStatus.id="master-push-historico-status";
 const historico=criarElementoLigfood("div","");historico.id="master-push-historico";
 area.append(voltar,titulo,descricao,aviso,form,historicoTitulo,atualizar,historicoStatus,historico);
 carregarDestinosComunicadosMaster();
 carregarHistoricoComunicadosMaster();
}

/* =========================================================
   BLOCO 13 — ENVIO DE IMAGENS PARA O SUPABASE
   INÍCIO
   ========================================================= */


async function enviarImagemLigfood(arquivo, pasta) {
  if (!arquivo) return "";

  const banco = obterBancoLigfood();
  if (!banco) throw new Error("Conexão com Supabase indisponível.");

  const tiposPermitidos = [
    "image/jpeg",
    "image/png",
    "image/webp"
  ];

  if (!tiposPermitidos.includes(arquivo.type)) {
    throw new Error("Formato inválido. Use JPG, PNG ou WEBP.");
  }

  if (arquivo.size > 5 * 1024 * 1024) {
    throw new Error("A imagem deve ter no máximo 5 MB.");
  }

  const extensao = arquivo.name.split(".").pop().toLowerCase();
  const nomeArquivo =
    pasta + "/" + Date.now() + "-" +
    Math.random().toString(36).slice(2) + "." + extensao;

  const { data, error } = await banco.storage
    .from("Imagens-Ligfood")
    .upload(nomeArquivo, arquivo, {
      cacheControl: "3600",
      upsert: false,
      contentType: arquivo.type
    });

  if (error) throw error;

  const { data: urlData } = banco.storage
    .from("Imagens-Ligfood")
    .getPublicUrl(data.path);

  return urlData.publicUrl;
}


/* =========================================================
   BLOCO 13 — FIM
   ========================================================= */







/* =========================================================
   BLOCO 14 — ALERTAS SONOROS DOS PEDIDOS
   INÍCIO
   ========================================================= */

let intervaloAlertaLigfood = null;

// Tocar sequência de alerta
function tocarAlertaLigfood() {
  if (!audioLigfood || audioLigfood.state !== "running") return;

  const frequencias = [880, 660, 990, 740];

  frequencias.forEach((frequencia, indice) => {
    const oscilador = audioLigfood.createOscillator();
    const volume = audioLigfood.createGain();
    const inicio = audioLigfood.currentTime + indice * 0.18;

    oscilador.type = "square";
    oscilador.frequency.value = frequencia;

    volume.gain.setValueAtTime(0.0001, inicio);
    volume.gain.exponentialRampToValueAtTime(0.15, inicio + 0.03);
    volume.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.16);

    oscilador.connect(volume);
    volume.connect(audioLigfood.destination);

    oscilador.start(inicio);
    oscilador.stop(inicio + 0.18);
  });
}

// Iniciar alerta contínuo
function iniciarSomPedidosLigfood() {
  if (!somLiberadoLigfood || somAtivoLigfood) return;
  if (!audioLigfood || audioLigfood.state !== "running") return;

  if (
    typeof idsPedidosComAlertaLigfood === "undefined" ||
    idsPedidosComAlertaLigfood.size === 0
  ) {
    pararSomPedidosLigfood();
    return;
  }

  // Garantir que exista somente um intervalo
  if (intervaloAlertaLigfood !== null) {
    clearInterval(intervaloAlertaLigfood);
    intervaloAlertaLigfood = null;
  }

  somAtivoLigfood = true;

  const estado = document.getElementById("estado-som-pedidos");

  if (estado) {
    estado.textContent = "🔔 PEDIDO AGUARDANDO ATENDIMENTO!";
  }

  tocarAlertaLigfood();

  intervaloAlertaLigfood = setInterval(() => {
    if (
      !somLiberadoLigfood ||
      !somAtivoLigfood ||
      !audioLigfood ||
      audioLigfood.state !== "running" ||
      typeof idsPedidosComAlertaLigfood === "undefined" ||
      idsPedidosComAlertaLigfood.size === 0
    ) {
      pararSomPedidosLigfood();
      return;
    }

    tocarAlertaLigfood();
  }, 1400);
}

// Parar alerta
function pararSomPedidosLigfood() {
  somAtivoLigfood = false;

  if (intervaloAlertaLigfood !== null) {
    clearInterval(intervaloAlertaLigfood);
    intervaloAlertaLigfood = null;
  }

  const estado = document.getElementById("estado-som-pedidos");

  if (estado) {
    estado.textContent = somLiberadoLigfood
      ? "🔕 Sem pedidos pendentes."
      : "Som ainda não ativado.";
  }
}

// Liberar o áudio após a primeira interação normal no painel Master.
// O navegador exige um toque/clique do usuário após cada recarga da página.
async function liberarAudioPedidosLigfood(avisarErro = false) {
  const AudioContextLigfood =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextLigfood) {
    if (avisarErro) alert("Seu navegador não oferece suporte ao alerta sonoro.");
    return false;
  }

  try {
    if (!audioLigfood) audioLigfood = new AudioContextLigfood();

    if (audioLigfood.state !== "running") {
      await audioLigfood.resume();
    }

    if (audioLigfood.state !== "running") {
      throw new Error("O navegador não liberou o áudio.");
    }

    somLiberadoLigfood = true;

    const botao = document.getElementById("master-testar-som");
    if (botao) botao.textContent = "🔊 Testar som";

    const estado = document.getElementById("estado-som-pedidos");
    if (estado) estado.textContent = "Áudio pronto. Verificando pedidos pendentes...";

    await carregarPedidosAdminLigfood(true);
    return true;

  } catch (erro) {
    console.error("Erro ao liberar o alerta sonoro:", erro);
    somLiberadoLigfood = false;
    pararSomPedidosLigfood();
    if (avisarErro) alert("Não foi possível liberar o alerta sonoro. Toque novamente no painel.");
    return false;
  }
}

// Qualquer interação no painel Master libera o áudio.
// O botão de teste é excluído para não ligar o alarme contínuo ao testá-lo.
function iniciarLiberacaoAutomaticaSomLigfood() {
  if (document.documentElement.dataset.ligfoodAudioGesture === "sim") return;
  document.documentElement.dataset.ligfoodAudioGesture = "sim";

  const liberarNoGesto = evento => {
    if (!document.body.classList.contains("master-aberto")) return;
    if (evento.target && evento.target.closest &&
        evento.target.closest("#master-testar-som")) return;

    if (somLiberadoLigfood && audioLigfood && audioLigfood.state === "running") return;
    liberarAudioPedidosLigfood(false);
  };

  document.addEventListener("pointerdown", liberarNoGesto, true);
  document.addEventListener("keydown", liberarNoGesto, true);
}

// O botão faz apenas um teste curto. Não inicia nem mantém o alarme contínuo.
function iniciarBotaoTesteSomLigfood() {
  const botao = document.getElementById("master-testar-som");
  if (!botao || botao.dataset.alertasConfigurados === "sim") return;

  botao.dataset.alertasConfigurados = "sim";
  botao.textContent = "🔊 Testar som";

  botao.addEventListener("click", async () => {
    const AudioContextLigfood = window.AudioContext || window.webkitAudioContext;

    if (!AudioContextLigfood) {
      alert("Seu navegador não oferece suporte ao alerta sonoro.");
      return;
    }

    try {
      if (!audioLigfood) audioLigfood = new AudioContextLigfood();
      if (audioLigfood.state !== "running") await audioLigfood.resume();

      if (audioLigfood.state !== "running") {
        throw new Error("O navegador não liberou o áudio.");
      }

      // Toca somente uma sequência curta de teste.
      tocarAlertaLigfood();

    } catch (erro) {
      console.error("Erro no teste do som:", erro);
      alert("Não foi possível testar o som. Tente novamente.");
    }
  });
}

/* =========================================================
   BLOCO 14 — FIM
   ========================================================= */





/* =========================================================
   BLOCO 15 — PEDIDOS, ATUALIZAÇÃO E ALERTAS CORRIGIDOS
   INÍCIO
   ========================================================= */

let carregandoPedidosLigfood = false;
let atualizarPedidosNovamenteLigfood = false;
let idsPedidosComAlertaLigfood = new Set();
let idsPedidosEmAtualizacaoLigfood = new Set();

// Controla consultas antigas para impedir que restaurem alertas.
let versaoPedidosLigfood = 0;


// =========================================================
// TRADUZIR STATUS DOS PEDIDOS
// =========================================================

function nomeStatusPedidoLigfood(status) {
  const nomes = {
    pending: "Aguardando atendimento",
    received: "Recebido",
    preparing: "Em preparação",
    ready: "Pronto para entrega",
    out_for_delivery: "Saiu para entrega",
    delivered: "Entregue",
    cancelled: "Cancelado"
  };

  return nomes[status] || "Status não identificado";
}


// =========================================================
// CARREGAR PEDIDOS DO MASTER
// =========================================================

// =========================================================
// BUSCA E FILTRO RÁPIDO DA CENTRAL DE PEDIDOS MASTER
// =========================================================

function prepararFiltrosPedidosMasterLigfood() {
  const lista = document.getElementById("listaPedidosAdmin");
  if (!lista || document.getElementById("filtros-pedidos-master")) return;

  const area = document.createElement("div");
  area.id = "filtros-pedidos-master";
  // Layout responsivo: os controles se reorganizam em telas estreitas.
  area.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:12px 0 16px;padding:12px;border:1px solid #e0ebe2;border-radius:14px;background:#f8fbf8;box-sizing:border-box;";

  const busca = document.createElement("input");
  busca.id = "busca-pedidos-master";
  busca.type = "search";
  busca.placeholder = "🔎 Buscar pedido, cliente, telefone ou restaurante";
  busca.setAttribute("aria-label", "Buscar pedidos por número, cliente, telefone ou restaurante");
  busca.style.cssText = "width:100%;min-width:0;min-height:44px;padding:10px 12px;border:1px solid #cbd8ce;border-radius:10px;box-sizing:border-box;font-size:14px;";

  const filtro = document.createElement("select");
  filtro.id = "filtro-status-pedidos-master";
  filtro.setAttribute("aria-label", "Filtrar pedidos por situação");
  filtro.style.cssText = "width:100%;min-width:0;min-height:44px;padding:10px;border:1px solid #cbd8ce;border-radius:10px;background:#fff;font-size:14px;";

  [
    ["todos", "Todas as situações"],
    ["pending", "Aguardando"],
    ["received", "Recebidos"],
    ["preparing", "Em preparação"],
    ["ready", "Prontos"],
    ["out_for_delivery", "Em entrega"],
    ["delivered", "Entregues"],
    ["cancelled", "Cancelados"]
  ].forEach(([valor, rotulo]) => {
    const opcao = document.createElement("option");
    opcao.value = valor;
    opcao.textContent = rotulo;
    filtro.appendChild(opcao);
  });

  // Botão para limpar a busca e voltar a mostrar todos os pedidos.
  const limpar = document.createElement("button");
  limpar.type = "button";
  limpar.textContent = "✖ Limpar filtros";
  limpar.setAttribute("aria-label", "Limpar busca e filtro de situação");
  limpar.style.cssText = "width:100%;min-height:44px;padding:10px 12px;border:1px solid #b8cbbd;border-radius:10px;background:#fff;color:#245b36;font-size:14px;font-weight:700;cursor:pointer;";

  const resultado = document.createElement("small");
  resultado.id = "resultado-filtro-pedidos-master";
  resultado.style.cssText = "grid-column:1/-1;color:#526158;font-weight:700;";
  resultado.textContent = "Mostrando todos os pedidos.";

  const aplicar = () => aplicarFiltroPedidosMasterLigfood();
  busca.addEventListener("input", aplicar);
  filtro.addEventListener("change", aplicar);
  limpar.addEventListener("click", () => {
    busca.value = "";
    filtro.value = "todos";
    aplicar();
    busca.focus();
  });

  area.append(busca, filtro, limpar, resultado);
  lista.parentElement.insertBefore(area, lista);
}

// Atualiza o tempo de espera sem reconstruir os cartões a cada consulta.
function atualizarTempoPedidosMasterLigfood() {
  document.querySelectorAll("#listaPedidosAdmin .tempo-pedido-master").forEach(elemento => {
    const instante = Number(elemento.dataset.instante || 0);
    if (!instante) return;
    const minutos = Math.max(0, Math.floor((Date.now() - instante) / 60000));
    let texto = "⏱ Recebido há menos de 1 minuto";
    if (minutos >= 1 && minutos < 60) {
      texto = "⏱ Recebido há " + minutos + (minutos === 1 ? " minuto" : " minutos");
    } else if (minutos >= 60) {
      const horas = Math.floor(minutos / 60);
      const resto = minutos % 60;
      texto = "⏱ Recebido há " + horas + (horas === 1 ? " hora" : " horas");
      if (resto > 0) texto += " e " + resto + " min";
    }
    elemento.textContent = texto;

    const cartao = elemento.closest(".cartao-pedido-admin");
    if (!cartao) return;
    cartao.classList.remove("pedido-espera-atencao", "pedido-espera-urgente");

    // O alerta de demora só vale enquanto o pedido ainda está no restaurante.
    const status = String(cartao.dataset.status || "");
    const emAtendimento = ["pending", "received", "preparing", "ready"].includes(status);
    if (emAtendimento && minutos >= 30) {
      cartao.classList.add("pedido-espera-urgente");
      elemento.textContent = "🚨 " + texto.replace("⏱ ", "") + " · ATENÇÃO";
    } else if (emAtendimento && minutos >= 15) {
      cartao.classList.add("pedido-espera-atencao");
      elemento.textContent = "⚠️ " + texto.replace("⏱ ", "") + " · ACOMPANHAR";
    }
  });
}

function aplicarFiltroPedidosMasterLigfood() {
  const lista = document.getElementById("listaPedidosAdmin");
  const busca = document.getElementById("busca-pedidos-master");
  const filtro = document.getElementById("filtro-status-pedidos-master");
  const resultado = document.getElementById("resultado-filtro-pedidos-master");
  if (!lista || !busca || !filtro) return;

  const termo = busca.value.trim().toLocaleLowerCase("pt-BR");
  const statusEscolhido = filtro.value;
  let visiveis = 0;
  let total = 0;

  lista.querySelectorAll(".cartao-pedido-admin").forEach(cartao => {
    total++;
    const correspondeTexto = !termo ||
      cartao.textContent.toLocaleLowerCase("pt-BR").includes(termo);
    const correspondeStatus = statusEscolhido === "todos" ||
      cartao.dataset.status === statusEscolhido;
    const mostrar = correspondeTexto && correspondeStatus;
    cartao.hidden = !mostrar;
    if (mostrar) visiveis++;
  });

  lista.querySelectorAll(".grupo-restaurante-admin").forEach(grupo => {
    const possuiPedidoVisivel = Array.from(
      grupo.querySelectorAll(".cartao-pedido-admin")
    ).some(cartao => !cartao.hidden);
    grupo.hidden = !possuiPedidoVisivel;
  });

  // Ocultar também o painel da situação quando nenhum pedido dele corresponder ao filtro.
  lista.querySelectorAll(".painel-situacao-pedidos-master").forEach(painel => {
    const possuiGrupoVisivel = Array.from(
      painel.querySelectorAll(".grupo-restaurante-admin")
    ).some(grupo => !grupo.hidden);
    painel.hidden = !possuiGrupoVisivel;
    // Ao pesquisar ou escolher uma situação, abrir automaticamente o grupo encontrado.
    if (possuiGrupoVisivel && (termo || statusEscolhido !== "todos")) {
      painel.open = true;
    }
  });

  if (resultado) {
    resultado.textContent = termo || statusEscolhido !== "todos"
      ? visiveis + " de " + total + " pedido(s) encontrado(s)."
      : "Mostrando todos os " + total + " pedido(s).";
  }
}


async function carregarPedidosAdminLigfood(forcar = false) {
  const banco = obterBancoLigfood();
  const lista = document.getElementById("listaPedidosAdmin");

  if (!banco || !lista) return;

  prepararFiltrosPedidosMasterLigfood();

  // Não permitir consultas simultâneas.
  if (carregandoPedidosLigfood) {
    atualizarPedidosNovamenteLigfood = true;
    return;
  }

  carregandoPedidosLigfood = true;

  // Registrar a versão desta consulta.
  const versaoConsulta = versaoPedidosLigfood;

  try {
    const { data: pedidos, error } = await banco
      .from("pedidos")
      .select("*")
      .order("criado_em", { ascending: false });

    if (error) throw error;

    // Uma atualização de status aconteceu durante a consulta.
    // Descartar os dados antigos e consultar novamente.
    if (versaoConsulta !== versaoPedidosLigfood) {
      atualizarPedidosNovamenteLigfood = true;
      return;
    }

    const registros = pedidos || [];

    // Buscar entregadores ativos para oferecer atribuição no painel Master.
    const respostaEntregadores = await banco
      .from("entregadores")
      .select("id,nome,telefone,ativo,disponivel")
      .eq("ativo", true)
      .order("nome", { ascending: true });

    if (respostaEntregadores.error) throw respostaEntregadores.error;
    const entregadoresAtivos = respostaEntregadores.data || [];

    // Identificar pedidos pendentes que não estão
    // passando por uma atualização neste momento.
    const pendentes = registros.filter(pedido =>
      pedido.status === "pending" &&
      !idsPedidosEmAtualizacaoLigfood.has(String(pedido.id))
    );

    const idsPendentes = new Set(
      pendentes.map(pedido => String(pedido.id))
    );

    // Atualizar os pedidos que podem gerar alerta.
    idsPedidosComAlertaLigfood.clear();

    if (somLiberadoLigfood) {
      idsPendentes.forEach(id => {
        idsPedidosComAlertaLigfood.add(id);
      });
    }

    // Iniciar ou parar o som conforme os pedidos pendentes.
    if (
      somLiberadoLigfood &&
      idsPedidosComAlertaLigfood.size > 0
    ) {
      iniciarSomPedidosLigfood();
    } else {
      pararSomPedidosLigfood();
    }

    // Criar assinatura dos dados para evitar redesenhos.
    const assinatura = registros.map(pedido =>
      [
        pedido.id,
        pedido.codigo_retirada,
        pedido.restaurante_id,
        pedido.entregador_id,
        pedido.status,
        pedido.status_aceite_entregador,
        pedido.etapa_entrega,
        pedido.resposta_entregador_em,
        pedido.nome_cliente,
        pedido.telefone_cliente,
        pedido.endereco_entrega,
        pedido.total,
        pedido.criado_em,
        pedido.observacoes,
        pedido.forma_pagamento,
        JSON.stringify(pedido.itens || [])
      ].join(":")
    ).join("|");

    const houveAlteracao =
      assinatura !== ultimoEstadoPedidosLigfood;

    // Se os dados forem iguais, manter a tela como está.
    if (!houveAlteracao) {
      atualizarTempoPedidosMasterLigfood();
      await atualizarIndicadoresMasterLigfood();
      return;
    }

    // Buscar nomes dos restaurantes.
    const idsRestaurantes = [
      ...new Set(
        registros
          .map(pedido => pedido.restaurante_id)
          .filter(id => id !== null && id !== undefined)
          .map(id => String(id))
      )
    ];

    let restaurantes = [];

    if (idsRestaurantes.length > 0) {
      const resposta = await banco
        .from("restaurantes")
        .select("id,nome")
        .in("id", idsRestaurantes);

      if (resposta.error) throw resposta.error;
      restaurantes = resposta.data || [];
    }

    // Verificar novamente se a consulta continua válida.
    if (versaoConsulta !== versaoPedidosLigfood) {
      atualizarPedidosNovamenteLigfood = true;
      return;
    }

    const nomes = new Map(
      restaurantes.map(restaurante => [
        String(restaurante.id),
        restaurante.nome
      ])
    );

    // Montar a nova lista fora da tela.
    // Isso evita apagar a lista antes de terminar a montagem.
    const novaLista = document.createDocumentFragment();

    // RESUMO RÁPIDO: contagem dos pedidos por situação.
    const contagemSituacoes = {
      pending: registros.filter(p => String(p.status || "pending").toLowerCase() === "pending").length,
      received: registros.filter(p => String(p.status || "").toLowerCase() === "received").length,
      preparing: registros.filter(p => String(p.status || "").toLowerCase() === "preparing").length,
      ready: registros.filter(p => String(p.status || "").toLowerCase() === "ready").length,
      out_for_delivery: registros.filter(p => String(p.status || "").toLowerCase() === "out_for_delivery").length,
      delivered: registros.filter(p => String(p.status || "").toLowerCase() === "delivered").length,
      cancelled: registros.filter(p => String(p.status || "").toLowerCase() === "cancelled").length
    };

    const resumo = criarElementoLigfood("div", "resumo-situacao-pedidos-master");
    resumo.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:9px;margin:12px 0 18px;";
    const indicadoresResumo = [
      ["🟠", "Aguardando", contagemSituacoes.pending, "#fff3e5", "#98520b"],
      ["🟡", "Recebidos", contagemSituacoes.received, "#fff9df", "#806000"],
      ["🔵", "Preparação", contagemSituacoes.preparing, "#eaf2ff", "#2456a6"],
      ["🟢", "Prontos", contagemSituacoes.ready, "#e8f7ed", "#176b36"],
      ["🟣", "Em entrega", contagemSituacoes.out_for_delivery, "#f2eaff", "#6335a0"],
      ["🟢", "Entregues", contagemSituacoes.delivered, "#e8f7ed", "#176b36"],
      ["🔴", "Cancelados", contagemSituacoes.cancelled, "#fff0f0", "#a52b2b"]
    ];

    indicadoresResumo.forEach(([icone, titulo, quantidade, fundo, cor]) => {
      // Cada indicador também funciona como atalho de filtro por situação.
      const indicador = criarElementoLigfood("button", "indicador-situacao-pedido-master");
      indicador.type = "button";
      indicador.setAttribute("aria-label", "Filtrar pedidos: " + titulo + " (" + quantidade + ")");
      indicador.title = "Toque para ver somente os pedidos: " + titulo;
      indicador.style.cssText = "width:100%;padding:12px 10px;border-radius:12px;background:" + fundo + ";color:" + cor + ";border:1px solid " + cor + "22;display:grid;gap:5px;min-height:68px;box-sizing:border-box;text-align:left;cursor:pointer;transition:transform .15s ease,box-shadow .15s ease;";
      const rotulo = criarElementoLigfood("span", "", icone + " " + titulo);
      rotulo.style.cssText = "font-size:12px;font-weight:800;color:inherit;";
      const numero = criarElementoLigfood("strong", "", String(quantidade));
      numero.style.cssText = "font-size:25px;line-height:1.1;font-weight:900;color:inherit;";
      indicador.append(rotulo, numero);
      indicador.addEventListener("click", () => {
        const filtroRapido = document.getElementById("filtro-status-pedidos-master");
        const buscaRapida = document.getElementById("busca-pedidos-master");
        if (filtroRapido) filtroRapido.value = ({
          "Aguardando": "pending",
          "Recebidos": "received",
          "Preparação": "preparing",
          "Prontos": "ready",
          "Em entrega": "out_for_delivery",
          "Entregues": "delivered",
          "Cancelados": "cancelled"
        })[titulo] || "todos";
        if (buscaRapida) buscaRapida.value = "";
        aplicarFiltroPedidosMasterLigfood();
      });
      resumo.appendChild(indicador);
    });

    novaLista.appendChild(resumo);

    novaLista.appendChild(criarElementoLigfood(
      "h3",
      "",
      "📦 Pedidos por restaurante"
    ));

    if (registros.length === 0) {
      novaLista.appendChild(criarElementoLigfood(
        "p",
        "",
        "Ainda não existem pedidos."
      ));

      lista.replaceChildren(novaLista);
      ultimoEstadoPedidosLigfood = assinatura;

      await atualizarIndicadoresMasterLigfood();
      return;
    }

    // Organizar primeiro por situação e depois por restaurante.
    // Cada pedido continua sendo criado uma única vez, sem alterar suas ações.
    const configuracaoSituacoes = {
      pending: { titulo: "Aguardando atendimento", icone: "🟠", ordem: 1 },
      received: { titulo: "Pedido recebido", icone: "🟡", ordem: 2 },
      preparing: { titulo: "Em preparação", icone: "🔵", ordem: 3 },
      ready: { titulo: "Prontos para entrega", icone: "🟢", ordem: 4 },
      out_for_delivery: { titulo: "Saiu para entrega", icone: "🟣", ordem: 5 },
      delivered: { titulo: "Entregues", icone: "🟢", ordem: 6 },
      cancelled: { titulo: "Cancelados", icone: "🔴", ordem: 7 }
    };

    const grupos = new Map();

    registros.forEach(pedido => {
      const status = String(pedido.status || "pending").toLowerCase();
      const restauranteId = String(pedido.restaurante_id || "sem-restaurante");
      const chave = status + "::" + restauranteId;

      if (!grupos.has(chave)) {
        grupos.set(chave, {
          status,
          restauranteId,
          pedidos: []
        });
      }

      grupos.get(chave).pedidos.push(pedido);
    });

    // Ordem fixa: os pedidos que exigem atenção aparecem primeiro.
    const gruposOrdenados = Array.from(grupos.values()).sort((a, b) => {
      const ordemA = configuracaoSituacoes[a.status]?.ordem || 99;
      const ordemB = configuracaoSituacoes[b.status]?.ordem || 99;

      if (ordemA !== ordemB) return ordemA - ordemB;
      return (nomes.get(a.restauranteId) || "").localeCompare(
        nomes.get(b.restauranteId) || "",
        "pt-BR"
      );
    });

    // Organizar em dois níveis: primeiro a situação do pedido, depois o restaurante.
    // Cada pedido continua sendo criado uma única vez e mantém todas as ações existentes.
    const paineisSituacao = new Map();

    gruposOrdenados.forEach(({ status, restauranteId, pedidos: pedidosGrupo }) => {
      const situacao = configuracaoSituacoes[status] || {
        titulo: "Outros pedidos",
        icone: "⚪"
      };

      let painelSituacao = paineisSituacao.get(status);
      if (!painelSituacao) {
        painelSituacao = document.createElement("details");
        painelSituacao.className = "painel-situacao-pedidos-master";
        painelSituacao.dataset.status = status;
        painelSituacao.style.cssText = "margin:12px 0;border:1px solid #dce8df;border-radius:14px;background:#fff;overflow:hidden;";
        // O histórico fica recolhido inicialmente; os pedidos operacionais ficam visíveis.
        painelSituacao.open = !["delivered", "cancelled"].includes(status);

        const totalSituacao = registros.filter(p =>
          String(p.status || "pending").toLowerCase() === status
        ).length;
        const cabecalhoSituacao = document.createElement("summary");
        cabecalhoSituacao.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 15px;background:#f2f8f3;color:#174b2b;font-weight:900;font-size:15px;cursor:pointer;list-style-position:inside;";
        const nomeSituacao = document.createElement("span");
        nomeSituacao.textContent = situacao.icone + " " + situacao.titulo;
        const quantidadeSituacao = document.createElement("strong");
        quantidadeSituacao.textContent = String(totalSituacao);
        quantidadeSituacao.style.cssText = "flex:0 0 auto;min-width:30px;padding:4px 9px;border-radius:20px;background:#168a45;color:#fff;text-align:center;font-size:13px;";
        cabecalhoSituacao.append(nomeSituacao, quantidadeSituacao);
        painelSituacao.appendChild(cabecalhoSituacao);
        paineisSituacao.set(status, painelSituacao);
      }

      const grupo = criarElementoLigfood(
        "section",
        "grupo-restaurante-admin grupo-situacao-" + status.replace(/[^a-z_]/g, "")
      );

      grupo.dataset.status = status;
      grupo.style.cssText = "margin:10px;padding:12px;border:1px solid #e6eee8;border-radius:11px;background:#fbfdfb;";
      grupo.appendChild(criarElementoLigfood(
        "h4",
        "",
        "🏪 " + (nomes.get(restauranteId) || "Restaurante não identificado") +
          " · " + pedidosGrupo.length + (pedidosGrupo.length === 1 ? " pedido" : " pedidos")
      ));

      pedidosGrupo.forEach(pedido => {
        const cartao = criarElementoLigfood(
          "article",
          "cartao-pedido-admin"
        );

        cartao.dataset.pedidoId = pedido.id;
        // Identificador visual do status para destacar cada pedido sem alterar seu fluxo.
        const statusCartao = String(pedido.status || "pending").toLowerCase().replace(/[^a-z_]/g, "");
        cartao.dataset.status = statusCartao;
        cartao.classList.add("pedido-status-" + statusCartao);

        const data = pedido.criado_em
          ? new Date(pedido.criado_em).toLocaleString("pt-BR")
          : "";

        cartao.appendChild(criarElementoLigfood(
          "p",
          "data-pedido-master",
          "Data: " + data
        ));

        if (pedido.criado_em) {
          const instantePedido = new Date(pedido.criado_em).getTime();
          if (Number.isFinite(instantePedido)) {
            const tempoPedido = criarElementoLigfood("small", "tempo-pedido-master");
            tempoPedido.dataset.instante = String(instantePedido);
            tempoPedido.style.cssText = "display:block;margin:-3px 0 9px;color:#8a570d;font-size:12px;font-weight:800;";
            cartao.appendChild(tempoPedido);
          }
        }

        cartao.appendChild(criarElementoLigfood(
          "h4",
          "",
          "Pedido #" + String(pedido.id).padStart(4, "0")
        ));

        // Código de retirada compartilhado com o entregador.
        const codigoRetiradaMaster = criarElementoLigfood(
          "p",
          "codigo-retirada-master",
          "Número do pedido: #" + String(pedido.id).padStart(4, "0")
        );
        codigoRetiradaMaster.style.cssText = "margin:8px 0;padding:10px 12px;border-radius:10px;background:#eaf6ed;color:#176b36;font-weight:900;letter-spacing:1px;";
        cartao.appendChild(codigoRetiradaMaster);

        cartao.appendChild(criarElementoLigfood(
          "p",
          "",
          "👤 Cliente: " + (pedido.nome_cliente || "Não informado")
        ));

        // Atalho de telefone: permite ligar diretamente pelo celular do Master.
        const linhaTelefone = criarElementoLigfood("p", "contato-cliente-master");
        linhaTelefone.appendChild(document.createTextNode("📞 Telefone: "));
        const telefoneCliente = String(pedido.telefone_cliente || "").trim();
        if (telefoneCliente) {
          const linkTelefone = document.createElement("a");
          linkTelefone.href = "tel:" + telefoneCliente.replace(/[^+\\d]/g, "");
          linkTelefone.textContent = telefoneCliente;
          linkTelefone.style.cssText = "color:#176b36;font-weight:800;text-decoration:underline;";
          linhaTelefone.appendChild(linkTelefone);
        } else {
          linhaTelefone.appendChild(document.createTextNode("Não informado"));
        }
        cartao.appendChild(linhaTelefone);

        // Atalho de mapa: abre o endereço em uma nova aba, sem alterar os dados do pedido.
        const linhaEndereco = criarElementoLigfood("p", "endereco-cliente-master");
        linhaEndereco.appendChild(document.createTextNode("📍 Endereço: "));
        const enderecoCliente = String(pedido.endereco_entrega || "").trim();
        if (enderecoCliente) {
          const linkMapa = document.createElement("a");
          linkMapa.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(enderecoCliente);
          linkMapa.target = "_blank";
          linkMapa.rel = "noopener noreferrer";
          linkMapa.textContent = enderecoCliente + " · Abrir mapa";
          linkMapa.style.cssText = "color:#176b36;font-weight:800;text-decoration:underline;overflow-wrap:anywhere;";
          linhaEndereco.appendChild(linkMapa);
        } else {
          linhaEndereco.appendChild(document.createTextNode("Não informado"));
        }
        cartao.appendChild(linhaEndereco);

        const observacao = String(
          pedido.observacoes || ""
        ).trim();

        if (observacao) {
          cartao.appendChild(criarElementoLigfood(
            "p",
            "observacao-pedido-admin",
            "Observações do cliente: " + observacao
          ));
        }

        // Produtos do pedido.
        const itens = Array.isArray(pedido.itens)
          ? pedido.itens
          : [];

        const listaItens = criarElementoLigfood(
          "ul",
          "itens-pedido-admin"
        );

        itens.forEach(item => {
          const quantidade = Number(item.quantidade || 1);
          const opcoes = Array.isArray(item.opcoes) ? item.opcoes : [];
          const precoBase = Number(item.preco || 0);
          const totalOpcoes = opcoes.reduce((soma, opcao) => soma + Number(opcao.preco || 0), 0);
          const precoUnitario = precoBase + totalOpcoes;
          const linhaItem = criarElementoLigfood("li", "item-pedido-admin-detalhado");
          linhaItem.appendChild(criarElementoLigfood(
            "strong",
            "",
            `${quantidade}x ${item.nome || "Produto"}`
          ));
          linhaItem.appendChild(criarElementoLigfood(
            "div",
            "",
            "Produto: " + dinheiroLigfood(precoBase)
          ));
          opcoes.forEach(opcao => {
            linhaItem.appendChild(criarElementoLigfood(
              "div",
              "",
              (opcao.grupo || "Complemento") + ": " +
              (opcao.nome || "Opção") + " — " + dinheiroLigfood(opcao.preco)
            ));
          });
          linhaItem.appendChild(criarElementoLigfood(
            "strong",
            "",
            "Unitário personalizado: " + dinheiroLigfood(precoUnitario) +
            " | Total: " + dinheiroLigfood(precoUnitario * quantidade)
          ));
          listaItens.appendChild(linhaItem);
        });

        cartao.appendChild(listaItens);

        cartao.appendChild(criarElementoLigfood(
          "p",
          "",
          "Pagamento: " + (pedido.forma_pagamento || "Não informado")
        ));

        cartao.appendChild(criarElementoLigfood(
          "strong",
          "",
          "Total: " + dinheiroLigfood(pedido.total)
        ));

        // O Master acompanha a etapa da entrega, mas não altera a saída nem a conclusão.
        const statusVisivelMaster = String(pedido.status || "").toLowerCase();
        const etapaEntregaMaster = String(pedido.etapa_entrega || "");
        const mensagensEtapaMaster = {
          chegou_restaurante: "📍 O entregador chegou ao restaurante e está aguardando o pedido.",
          saiu_para_entrega: "🛵 O entregador saiu para realizar a entrega.",
          chegou_cliente: "📍 O entregador chegou ao endereço do cliente e está aguardando a confirmação.",
          entregue: "✅ O entregador confirmou que o pedido foi entregue."
        };
        const mensagemStatusMaster = mensagensEtapaMaster[etapaEntregaMaster] ||
          (statusVisivelMaster === "out_for_delivery"
            ? "🛵 O entregador saiu para realizar a entrega."
            : statusVisivelMaster === "delivered"
              ? "✅ O entregador confirmou que o pedido foi entregue."
              : "Status: " + nomeStatusPedidoLigfood(pedido.status));

        cartao.appendChild(criarElementoLigfood(
          "p",
          "status-pedido-admin",
          mensagemStatusMaster
        ));

        // LINHA DO TEMPO OPERACIONAL: leitura visual das etapas já registradas.
        // Ela não altera status, não cria marcos no banco e não substitui a confirmação do entregador.
        const etapasLinhaTempoMaster = [
          "Recebido",
          "Preparação",
          "Pronto",
          "Aceito",
          "No restaurante",
          "Em rota",
          "No cliente",
          "Entregue"
        ];
        const statusLinhaTempoMaster = statusVisivelMaster;
        let etapaAtualLinhaTempoMaster = -1;

        // RECEBIDO e EM PREPARAÇÃO são controlados pelo Master.
        // Esses status devem prevalecer sobre dados antigos de uma etapa de entrega,
        // para que a linha do tempo volte junto quando o Master corrigir o botão.
        if (statusLinhaTempoMaster === "cancelled") {
          etapaAtualLinhaTempoMaster = -2;
        } else if (statusLinhaTempoMaster === "received") {
          etapaAtualLinhaTempoMaster = 0;
        } else if (statusLinhaTempoMaster === "preparing") {
          etapaAtualLinhaTempoMaster = 1;
        } else if (statusLinhaTempoMaster === "delivered" || etapaEntregaMaster === "entregue") {
          etapaAtualLinhaTempoMaster = 7;
        } else if (etapaEntregaMaster === "chegou_cliente") {
          etapaAtualLinhaTempoMaster = 6;
        } else if (statusLinhaTempoMaster === "out_for_delivery" || etapaEntregaMaster === "saiu_para_entrega") {
          etapaAtualLinhaTempoMaster = 5;
        } else if (etapaEntregaMaster === "chegou_restaurante") {
          etapaAtualLinhaTempoMaster = 4;
        } else if (String(pedido.status_aceite_entregador || "pending").toLowerCase() === "accepted") {
          etapaAtualLinhaTempoMaster = 3;
        } else if (statusLinhaTempoMaster === "ready") {
          etapaAtualLinhaTempoMaster = 2;
        } else if (statusLinhaTempoMaster === "pending") {
          etapaAtualLinhaTempoMaster = -1;
        }

        const painelLinhaTempoMaster = criarElementoLigfood("div", "linha-tempo-pedido-master");
        painelLinhaTempoMaster.style.cssText = "margin:12px 0 14px;padding:12px;border:1px solid #e1eae3;border-radius:12px;background:#fbfdfb;";
        painelLinhaTempoMaster.appendChild(criarElementoLigfood("strong", "", "📍 Etapas do pedido"));
        if (etapaAtualLinhaTempoMaster === -2) {
          const cancelado = criarElementoLigfood("p", "", "❌ Pedido cancelado. A linha de entrega foi encerrada.");
          cancelado.style.cssText = "margin:8px 0 0;color:#b42318;font-weight:800;font-size:13px;";
          painelLinhaTempoMaster.appendChild(cancelado);
        } else {
          const trilho = criarElementoLigfood("div", "");
          trilho.style.cssText = "display:grid;grid-template-columns:repeat(8,minmax(62px,1fr));gap:5px;min-width:535px;margin-top:12px;";
          etapasLinhaTempoMaster.forEach((nomeEtapa, indice) => {
            const concluida = etapaAtualLinhaTempoMaster >= indice;
            const atual = etapaAtualLinhaTempoMaster === indice;
            const item = criarElementoLigfood("div", "");
            item.style.cssText = "display:grid;justify-items:center;align-content:start;gap:6px;text-align:center;min-width:0;";
            const circulo = criarElementoLigfood("span", "", concluida ? "✓" : String(indice + 1));
            circulo.style.cssText = "display:grid;place-items:center;width:25px;height:25px;border-radius:50%;background:" + (concluida ? "#168a45" : "#e8eee9") + ";color:" + (concluida ? "#fff" : "#66756b") + ";font-size:12px;font-weight:900;border:" + (atual ? "3px solid #a7dfb7" : "2px solid transparent") + ";";
            const legenda = criarElementoLigfood("small", "", nomeEtapa);
            legenda.style.cssText = "font-size:10px;line-height:1.2;font-weight:" + (atual ? "900" : "600") + ";color:" + (concluida ? "#176b36" : "#78857b") + ";overflow-wrap:anywhere;";
            item.append(circulo, legenda);
            trilho.appendChild(item);
          });
          const rolagemTrilho = criarElementoLigfood("div", "");
          rolagemTrilho.style.cssText = "overflow-x:auto;overscroll-behavior-x:contain;padding-bottom:4px;";
          rolagemTrilho.appendChild(trilho);
          painelLinhaTempoMaster.appendChild(rolagemTrilho);
          const legendaAtual = criarElementoLigfood("small", "", etapaAtualLinhaTempoMaster >= 0
            ? "Etapa atual: " + etapasLinhaTempoMaster[etapaAtualLinhaTempoMaster] + "."
            : "Aguardando atualização das etapas.");
          legendaAtual.style.cssText = "display:block;margin-top:8px;color:#526158;font-size:12px;font-weight:700;";
          painelLinhaTempoMaster.appendChild(legendaAtual);
        }
        cartao.appendChild(painelLinhaTempoMaster);

        // Mostrar ao Master a resposta do entregador, sem alterar o status do cliente.
        const estadoAceite = String(pedido.status_aceite_entregador || "pending").toLowerCase();
        const textoAceite = estadoAceite === "accepted"
          ? "✅ Entregador ACEITOU esta entrega."
          : estadoAceite === "declined"
            ? "⚠️ Entregador RECUSOU esta entrega. Escolha outro entregador abaixo."
            : pedido.entregador_id
              ? "⏳ Aguardando resposta do entregador."
              : "Ainda não há entregador atribuído.";

        const avisoAceite = criarElementoLigfood("p", "resposta-entregador-master", textoAceite);
        avisoAceite.style.cssText = "margin:8px 0;padding:10px 12px;border-radius:9px;background:" +
          (estadoAceite === "accepted" ? "#eaf7ee" : estadoAceite === "declined" ? "#fff4e5" : "#f2f5f3") +
          ";color:" + (estadoAceite === "accepted" ? "#176b36" : estadoAceite === "declined" ? "#9a5700" : "#526158") +
          ";font-weight:800;font-size:13px;line-height:1.4;";
        cartao.appendChild(avisoAceite);

        // Atribuição de entregador diretamente no cartão do pedido.
        const areaAtribuicao = criarElementoLigfood("div", "atribuicao-entregador-master");
        areaAtribuicao.style.cssText = "margin:12px 0;padding:12px;border:1px solid #dcebe0;border-radius:12px;background:#f7fbf8;display:grid;gap:8px;";
        const rotuloAtribuicao = criarElementoLigfood("label", "", "🛵 Entregador responsável");
        rotuloAtribuicao.style.cssText = "font-weight:800;color:#245238;font-size:13px;";
        const seletorEntregador = document.createElement("select");
        const pedidoBloqueadoParaAtribuicao =
          ["cancelled", "delivered"].includes(String(pedido.status || "").toLowerCase()) ||
          ["entregue", "delivered"].includes(String(pedido.etapa_entrega || "").toLowerCase());
        seletorEntregador.disabled = pedidoBloqueadoParaAtribuicao;
        seletorEntregador.style.cssText = "width:100%;min-height:44px;padding:10px;border:1px solid #cbd8ce;border-radius:9px;background:" +
          (pedidoBloqueadoParaAtribuicao ? "#edf0ee" : "#fff") + ";font-size:14px;";
        const opcaoVazia = document.createElement("option");
        opcaoVazia.value = "";
        opcaoVazia.textContent = "Sem entregador atribuído";
        seletorEntregador.appendChild(opcaoVazia);

        // Mostrar toda a equipe: ONLINE primeiro; OFFLINE depois e bloqueados para nova atribuição.
        const entregadoresOnline = entregadoresAtivos
          .filter(entregador => entregador.disponivel === true)
          .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));
        const entregadoresOffline = entregadoresAtivos
          .filter(entregador => entregador.disponivel !== true)
          .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));

        entregadoresOnline.forEach(entregador => {
          const opcao = document.createElement("option");
          opcao.value = String(entregador.id);
          opcao.textContent = (entregador.nome || "Entregador") + " — ONLINE";
          seletorEntregador.appendChild(opcao);
        });

        entregadoresOffline.forEach(entregador => {
          const opcao = document.createElement("option");
          opcao.value = String(entregador.id);
          opcao.textContent = (entregador.nome || "Entregador") + " — OFFLINE (indisponível)";
          opcao.disabled = true;
          seletorEntregador.appendChild(opcao);
        });

        // Preservar a identificação de um entregador já vinculado, mesmo se estiver OFFLINE.
        seletorEntregador.value = pedido.entregador_id ? String(pedido.entregador_id) : "";
        if (pedido.entregador_id && !entregadoresAtivos.some(e => String(e.id) === String(pedido.entregador_id))) {
          const opcaoAtual = document.createElement("option");
          opcaoAtual.value = String(pedido.entregador_id);
          opcaoAtual.textContent = "Entregador atualmente atribuído (inativo)";
          opcaoAtual.disabled = true;
          seletorEntregador.appendChild(opcaoAtual);
          seletorEntregador.value = String(pedido.entregador_id);
        }

        const ajudaAtribuicao = criarElementoLigfood("small", "", pedidoBloqueadoParaAtribuicao
          ? (String(pedido.status).toLowerCase() === "cancelled"
            ? "Pedido cancelado: não é permitido atribuir entregador."
            : "Pedido entregue: não é permitido atribuir outro entregador.")
          : pedido.entregador_id
            ? "Este pedido já está vinculado a um entregador."
            : "Escolha um entregador ativo para enviar o pedido à área dele.");
        ajudaAtribuicao.style.cssText = "color:#66756b;line-height:1.4;";
        rotuloAtribuicao.appendChild(seletorEntregador);
        areaAtribuicao.append(rotuloAtribuicao, ajudaAtribuicao);
        seletorEntregador.addEventListener("change", async () => {
          await atribuirEntregadorPedidoLigfood(pedido.id, seletorEntregador.value, seletorEntregador, ajudaAtribuicao);
        });

        if (pedido.entregador_id) {
          const statusPedidoMaster = String(pedido.status || "").toLowerCase();
          const etapaPedidoMaster = String(pedido.etapa_entrega || "").toLowerCase();
          const liberacaoBloqueada =
            ["delivered", "cancelled"].includes(statusPedidoMaster) ||
            etapaPedidoMaster === "entregue";

          const botaoLiberar = criarElementoLigfood(
            "button",
            "botao-secundario",
            liberacaoBloqueada
              ? "🔒 PEDIDO FINALIZADO — LIBERAÇÃO BLOQUEADA"
              : (statusPedidoMaster === "out_for_delivery" || ["saiu_para_entrega", "chegou_cliente"].includes(etapaPedidoMaster)
                ? "↩️ LIBERAR PEDIDO DE TESTE (EM ROTA)"
                : "↩️ LIBERAR PEDIDO")
          );
          botaoLiberar.type = "button";
          botaoLiberar.disabled = liberacaoBloqueada;
          botaoLiberar.style.cssText = "width:100%;min-height:44px;margin-top:8px;font-weight:800;border:1px solid #b9d8c2;border-radius:9px;color:#176b36;background:#edf8f0;";
          botaoLiberar.addEventListener("click", async () => {
            await liberarPedidoEntregadorMasterLigfood(pedido.id, botaoLiberar);
          });
          areaAtribuicao.appendChild(botaoLiberar);
        }

        cartao.appendChild(areaAtribuicao);

        // Botões de atendimento.
        const acoes = criarElementoLigfood(
          "div",
          "acoes-pedido-admin"
        );

        // O Master controla recebimento, preparação, pedido pronto e cancelamento.
        // Saída e confirmação da entrega continuam exclusivas do entregador.
        const opcoes = [
          ["received", "RECEBIDO"],
          ["preparing", "EM PREPARAÇÃO"],
          ["ready", "PRONTO"],
          ["cancelled", "CANCELAR"]
        ];

        opcoes.forEach(([valor, texto]) => {
          const botao = criarElementoLigfood(
            "button",
            "botao-secundario",
            texto
          );

          botao.type = "button";

          // O destaque acompanha somente o status ATUAL do pedido.
          // Assim, ao voltar de PRONTO para EM PREPARAÇÃO ou RECEBIDO,
          // o indicador anterior deixa de ficar marcado.
          const ordemEtapasVisual = ["received", "preparing", "ready"];
          const indiceBotaoVisual = ordemEtapasVisual.indexOf(valor);
          const indiceEtapaAtualVisual = ordemEtapasVisual.indexOf(
            String(pedido.status || "").toLowerCase()
          );

          if (
            indiceBotaoVisual !== -1 &&
            indiceEtapaAtualVisual !== -1 &&
            indiceBotaoVisual === indiceEtapaAtualVisual
          ) {
            botao.style.cssText = "background:#facc15;color:#422006;border:2px solid #ca8a04;font-weight:900;box-shadow:0 0 0 3px rgba(250,204,21,.20);opacity:1;";
          }

          botao.disabled =
            pedido.status === valor ||
            idsPedidosEmAtualizacaoLigfood.has(String(pedido.id));

          botao.addEventListener("click", async () => {
            if (
              idsPedidosEmAtualizacaoLigfood.has(String(pedido.id))
            ) {
              return;
            }

            botao.disabled = true;

            await alterarStatusPedidoLigfood(pedido.id, valor);
          });

          acoes.appendChild(botao);
        });

        cartao.appendChild(acoes);
        grupo.appendChild(cartao);
      });

      painelSituacao.appendChild(grupo);
    });

    // Inserir os painéis na ordem operacional já definida acima.
    paineisSituacao.forEach(painel => novaLista.appendChild(painel));

    // Substituir a lista de uma só vez.
    lista.replaceChildren(novaLista);
    atualizarTempoPedidosMasterLigfood();
    aplicarFiltroPedidosMasterLigfood();

    ultimoEstadoPedidosLigfood = assinatura;

    await atualizarIndicadoresMasterLigfood();

  } catch (erro) {
    console.error("Erro ao carregar pedidos:", erro);

    // Se a consulta ficou antiga, tentar novamente.
    if (versaoConsulta !== versaoPedidosLigfood) {
      atualizarPedidosNovamenteLigfood = true;
    } else {
      // Em caso de falha real, parar alertas com dados antigos.
      idsPedidosComAlertaLigfood.clear();
      pararSomPedidosLigfood();

      lista.innerHTML = "";

      lista.appendChild(criarElementoLigfood(
        "p",
        "",
        "Não foi possível carregar os pedidos. Verifique a conexão e as permissões."
      ));
    }

  } finally {
    carregandoPedidosLigfood = false;

    // Executar novamente se uma atualização foi solicitada.
    if (atualizarPedidosNovamenteLigfood) {
      atualizarPedidosNovamenteLigfood = false;

      setTimeout(() => {
        carregarPedidosAdminLigfood(true);
      }, 200);
    }
  }
}


// =========================================================
// ALTERAR STATUS DO PEDIDO
// =========================================================

async function alterarStatusPedidoLigfood(id, novoStatus) {
  const banco = obterBancoLigfood();

  if (!banco) return;

  // Bloqueio adicional no painel: o Master não pode marcar saída ou entrega.
  const statusPermitidosMaster = ["received", "preparing", "ready", "cancelled"];
  if (!statusPermitidosMaster.includes(String(novoStatus || "").toLowerCase())) {
    alert("No painel Master, só é permitido marcar Recebido, Em preparação, Pronto ou Cancelar. A saída e a confirmação da entrega são feitas pelo entregador.");
    return;
  }

  const identificador = String(id);

  if (idsPedidosEmAtualizacaoLigfood.has(identificador)) {
    return;
  }

  // Conferir o estado verdadeiro antes de alterar: pedidos entregues ou
  // cancelados são finais e não podem ser reabertos pelo painel Master.
  const { data: pedidoAtual, error: erroConsultaStatus } = await banco
    .from("pedidos")
    .select("id,status")
    .eq("id", id)
    .maybeSingle();

  if (erroConsultaStatus) {
    console.error("Não foi possível conferir o status atual do pedido:", erroConsultaStatus);
    alert("Não foi possível confirmar o status atual. Tente novamente.");
    return;
  }

  if (!pedidoAtual) {
    alert("Este pedido não foi encontrado.");
    return;
  }

  const statusAtual = String(pedidoAtual.status || "").toLowerCase();
  if (["delivered", "cancelled"].includes(statusAtual)) {
    alert(
      statusAtual === "delivered"
        ? "Este pedido já foi entregue. O status final está protegido."
        : "Este pedido já foi cancelado. O status final está protegido."
    );
    return;
  }

  idsPedidosEmAtualizacaoLigfood.add(identificador);

  // Invalidar consultas iniciadas antes desta atualização.
  versaoPedidosLigfood++;

  // Retirar imediatamente este pedido do alerta e interromper o ciclo atual.
  if (novoStatus !== "pending") {
    idsPedidosComAlertaLigfood.delete(identificador);
    pararSomPedidosLigfood();
  }

  try {
    const { data, error } = await banco
      .from("pedidos")
      .update({ status: novoStatus })
      .eq("id", id)
      .select("id,status")
      .maybeSingle();

    if (error) throw error;

    // Confirmar que o banco realmente atualizou o pedido.
    if (!data) {
      throw new Error(
        "O banco não confirmou a atualização do pedido."
      );
    }

    informarMasterLigfood(
      "Pedido #" + id + " atualizado: " +
      nomeStatusPedidoLigfood(novoStatus) + "."
    );

  } catch (erro) {
    console.error("Erro ao alterar pedido:", erro);

    alert(
      "Não foi possível confirmar a atualização do pedido. Tente novamente."
    );

  } finally {
    idsPedidosEmAtualizacaoLigfood.delete(identificador);

    // Consultar novamente o estado verdadeiro do banco.
    await carregarPedidosAdminLigfood(true);
  }
}


// =========================================================
// ATRIBUIR OU RETIRAR ENTREGADOR DE UM PEDIDO
// =========================================================

async function atribuirEntregadorPedidoLigfood(pedidoId, entregadorId, seletor, ajuda) {
  const banco = obterBancoLigfood();
  const identificador = String(pedidoId);
  if (!banco || idsPedidosEmAtualizacaoLigfood.has(identificador)) return;

  idsPedidosEmAtualizacaoLigfood.add(identificador);
  seletor.disabled = true;
  ajuda.textContent = "Salvando atribuição segura...";
  ajuda.style.color = "#8a5a08";

  try {
    const { data: pedidoAtual, error: erroConsulta } = await banco
      .from("pedidos")
      .select("id,entregador_id,status,etapa_entrega")
      .eq("id", pedidoId)
      .maybeSingle();

    if (erroConsulta) throw erroConsulta;
    if (!pedidoAtual) throw new Error("Pedido não encontrado.");

    const novoId = entregadorId ? Number(entregadorId) : null;
    if (novoId !== null && novoId === Number(pedidoAtual.entregador_id)) {
      throw new Error("Este entregador já está atribuído ao pedido.");
    }

    if (novoId !== null && pedidoAtual.entregador_id !== null) {
      const confirma = confirm(
        "CONFIRMAR SUBSTITUIÇÃO\n\nO entregador atual será substituído. Isso só é permitido antes da retirada no restaurante. O histórico será preservado e o acompanhamento do cliente não será reiniciado.\n\nDeseja continuar?"
      );
      if (!confirma) return;
    } else if (novoId === null && pedidoAtual.entregador_id !== null) {
      const confirma = confirm(
        "CONFIRMAR LIBERAÇÃO\n\nO entregador será retirado da atribuição, com registro no histórico. O pedido e o acompanhamento do cliente serão preservados.\n\nDeseja continuar?"
      );
      if (!confirma) return;
    }

    const { data, error } = await banco.rpc(
      "ligfood_master_gerenciar_entregador_pedido",
      {
        p_pedido_id: Number(pedidoId),
        p_novo_entregador_id: novoId,
        p_motivo: novoId === null
          ? "Liberação solicitada pelo Master antes da retirada."
          : pedidoAtual.entregador_id
            ? "Substituição solicitada pelo Master antes da retirada."
            : "Atribuição inicial realizada pelo Master."
      }
    );

    if (error) throw error;
    if (!data) throw new Error("O banco não confirmou a operação.");

    informarMasterLigfood(
      novoId
        ? (pedidoAtual.entregador_id
          ? "Entregador substituído no pedido #" + pedidoId + ". Histórico preservado."
          : "Entregador atribuído ao pedido #" + pedidoId + ".")
        : "Entregador liberado do pedido #" + pedidoId + ". Histórico preservado."
    );
    ultimoEstadoPedidosLigfood = "";
  } catch (erro) {
    console.error("Erro na atribuição segura do entregador:", erro);
    alert(erro.message || "Não foi possível concluir a atribuição.");
  } finally {
    idsPedidosEmAtualizacaoLigfood.delete(identificador);
    await carregarPedidosAdminLigfood(true);
  }
}


async function liberarPedidoEntregadorMasterLigfood(pedidoId, botao) {
  const banco = window.bancoLigfood || obterBancoLigfood();
  if (!banco || idsPedidosEmAtualizacaoLigfood.has(String(pedidoId))) return;

  const confirma = confirm(
    "CONFIRMAR LIBERAÇÃO DO ENTREGADOR\n\nA liberação só será permitida antes da retirada no restaurante. O histórico será preservado e o pedido e o acompanhamento do cliente não serão reiniciados.\n\nDeseja continuar?"
  );
  if (!confirma) return;

  const identificador = String(pedidoId);
  idsPedidosEmAtualizacaoLigfood.add(identificador);
  if (botao) botao.disabled = true;

  try {
    const { data, error } = await banco.rpc(
      "ligfood_master_gerenciar_entregador_pedido",
      {
        p_pedido_id: Number(pedidoId),
        p_novo_entregador_id: null,
        p_motivo: "Liberação solicitada pelo Master antes da retirada."
      }
    );

    if (error) throw error;
    if (!data) throw new Error("O banco não confirmou a liberação.");

    alert("Entregador liberado. O histórico e o acompanhamento do cliente foram preservados.");
    ultimoEstadoPedidosLigfood = "";
  } catch (erro) {
    console.error("Erro ao liberar entregador:", erro);
    alert(erro.message || "Não foi possível liberar o entregador.");
  } finally {
    idsPedidosEmAtualizacaoLigfood.delete(identificador);
    await carregarPedidosAdminLigfood(true);
  }
}


// =========================================================
// INICIAR ATUALIZAÇÃO AUTOMÁTICA
// =========================================================

function iniciarAtualizacaoPedidosLigfood() {
  pararAtualizacaoPedidosLigfood();

  carregarPedidosAdminLigfood(true);

  intervaloPedidosLigfood = setInterval(() => {
    const painel = document.getElementById("master-painel");

    if (
      painel &&
      painel.style.display !== "none" &&
      document.body.classList.contains("master-aberto")
    ) {
      carregarPedidosAdminLigfood();
    }
  }, INTERVALO_PEDIDOS_LIGFOOD);
}


// =========================================================
// PARAR ATUALIZAÇÃO AUTOMÁTICA
// =========================================================

function pararAtualizacaoPedidosLigfood() {
  if (intervaloPedidosLigfood !== null) {
    clearInterval(intervaloPedidosLigfood);
    intervaloPedidosLigfood = null;
  }
}


/* =========================================================
   BLOCO 15 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 16 — CADASTRO E EDIÇÃO COMPLETA DE RESTAURANTES
   INÍCIO
   ========================================================= */

// =========================================================
// DIAS DISPONÍVEIS PARA FUNCIONAMENTO
// =========================================================

const diasLigfood = [
  { id: "segunda", nome: "Segunda-feira" },
  { id: "terca", nome: "Terça-feira" },
  { id: "quarta", nome: "Quarta-feira" },
  { id: "quinta", nome: "Quinta-feira" },
  { id: "sexta", nome: "Sexta-feira" },
  { id: "sabado", nome: "Sábado" },
  { id: "domingo", nome: "Domingo" }
];

// =========================================================
// CRIAR SELEÇÃO DOS DIAS NO FORMULÁRIO DE CADASTRO
// =========================================================

function prepararDiasRestauranteLigfood() {
  const formulario = document.getElementById("form-restaurante");

  if (!formulario || document.getElementById("dias-funcionamento-ligfood")) {
    return;
  }

  const area = document.createElement("div");
  area.id = "dias-funcionamento-ligfood";
  area.style.margin = "15px 0";
  area.style.padding = "12px";
  area.style.border = "1px solid #ddd";
  area.style.borderRadius = "10px";

  const titulo = document.createElement("strong");
  titulo.textContent = "Dias de funcionamento";

  const explicacao = document.createElement("p");
  explicacao.textContent =
    "Selecione os dias em que o restaurante funciona.";

  area.append(titulo, explicacao);

  diasLigfood.forEach(dia => {
    const label = document.createElement("label");
    label.style.display = "block";
    label.style.margin = "7px 0";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = dia.id;
    checkbox.checked = true;
    checkbox.className = "dia-funcionamento-ligfood";

    label.append(checkbox, document.createTextNode(" " + dia.nome));
    area.appendChild(label);
  });

  const destinoDias = document.getElementById("dias-container-ligfood");

  if (destinoDias) {
    destinoDias.appendChild(area);
  } else {
    const horario = document.getElementById("restaurante-abertura");

    if (horario && horario.parentElement) {
      horario.parentElement.insertAdjacentElement("afterend", area);
    } else {
      formulario.appendChild(area);
    }
  }
}

// =========================================================
// LER OS DIAS MARCADOS NO CADASTRO
// =========================================================

function obterDiasFuncionamentoLigfood() {
  return Array.from(
    document.querySelectorAll(".dia-funcionamento-ligfood:checked")
  ).map(campo => campo.value);
}

// =========================================================
// INICIAR FORMULÁRIO DE CADASTRO
// =========================================================

function iniciarCadastroRestauranteLigfood() {
  const formulario = document.getElementById("form-restaurante");

  if (!formulario || formulario.dataset.iniciado === "sim") return;

  formulario.dataset.iniciado = "sim";

  prepararDiasRestauranteLigfood();

  formulario.addEventListener("submit", async evento => {
    evento.preventDefault();

    const banco = obterBancoLigfood();
    if (!banco) return;

    const campo = id => document.getElementById(id);

    const nome = campo("restaurante-nome")?.value.trim();
    const categoria = campo("restaurante-categoria")?.value.trim();
    const descricao = campo("restaurante-descricao")?.value.trim();
    const endereco = campo("restaurante-endereco")?.value.trim();
    const telefone = campo("restaurante-telefone")?.value.trim();

    const abertura = campo("restaurante-abertura")?.value || "";
    const fechamento = campo("restaurante-fechamento")?.value || "";

    const arquivoLogo = campo("restaurante-logo")?.files?.[0];
    const arquivoCapa = campo("restaurante-capa")?.files?.[0];

    const dias = obterDiasFuncionamentoLigfood();

    if (!nome || !categoria || !endereco || !telefone) {
      informarMasterLigfood(
        "Preencha nome, categoria, endereço e telefone.",
        true
      );
      return;
    }

    if (!abertura || !fechamento) {
      informarMasterLigfood(
        "Informe o horário de abertura e fechamento.",
        true
      );
      return;
    }

    if (dias.length === 0) {
      informarMasterLigfood(
        "Selecione pelo menos um dia de funcionamento.",
        true
      );
      return;
    }

    const botao = formulario.querySelector('button[type="submit"]');

    if (botao) {
      botao.disabled = true;
      botao.textContent = "CADASTRANDO...";
    }

    try {
      let logoUrl = "";
      let capaUrl = "";

      if (arquivoLogo) {
        logoUrl = await enviarImagemLigfood(
          arquivoLogo,
          "restaurantes"
        );
      }

      if (arquivoCapa) {
        capaUrl = await enviarImagemLigfood(
          arquivoCapa,
          "restaurantes"
        );
      }

      const novoRestaurante = {
        nome,
        categoria,
        descricao: descricao || "",
        endereco,
        telefone,
        horario_abertura: abertura,
        horario_fechamento: fechamento,
        dias_funcionamento: dias,
        ativo: true
      };

      if (logoUrl) {
        novoRestaurante.logo_url = logoUrl;
        novoRestaurante.imagem_url = logoUrl;
      }

      if (capaUrl) {
        novoRestaurante.capa_url = capaUrl;
      }

      const { error } = await banco
        .from("restaurantes")
        .insert([novoRestaurante]);

      if (error) throw error;

      formulario.reset();

      document.querySelectorAll(".dia-funcionamento-ligfood")
        .forEach(campo => campo.checked = true);

      informarMasterLigfood(
        "Restaurante cadastrado com sucesso!"
      );

      await carregarRestaurantesAdminLigfood();
      await carregarRestaurantes();

    } catch (erro) {
      console.error("Erro ao cadastrar restaurante:", erro);

      informarMasterLigfood(
        "Não foi possível cadastrar. Verifique os dados e o armazenamento de imagens.",
        true
      );

    } finally {
      if (botao) {
        botao.disabled = false;
        botao.textContent = "Cadastrar restaurante";
      }
    }
  });
}

// =========================================================
// EDITAR RESTAURANTE — FORMULÁRIO VISUAL
// =========================================================

async function editarRestauranteLigfood(restaurante) {
  const banco = obterBancoLigfood();
  if (!banco) return;

  // EVITAR ABRIR DOIS FORMULÁRIOS AO MESMO TEMPO

  const editorAnterior = document.getElementById(
    "editor-restaurante-ligfood"
  );

  if (editorAnterior) {
    editorAnterior.remove();
  }

  // CRIAR FUNDO DO EDITOR

  const fundo = document.createElement("div");
  fundo.id = "editor-restaurante-ligfood";

  fundo.style.position = "fixed";
  fundo.style.inset = "0";
  fundo.style.zIndex = "99999";
  fundo.style.background = "rgba(0,0,0,0.65)";
  fundo.style.display = "flex";
  fundo.style.alignItems = "center";
  fundo.style.justifyContent = "center";
  fundo.style.padding = "12px";
  fundo.style.overflowY = "auto";

  // CARTÃO PRINCIPAL

  const painel = document.createElement("div");

  painel.style.background = "#ffffff";
  painel.style.width = "100%";
  painel.style.maxWidth = "550px";
  painel.style.maxHeight = "94vh";
  painel.style.overflowY = "auto";
  painel.style.padding = "20px";
  painel.style.borderRadius = "16px";
  painel.style.boxSizing = "border-box";
  painel.style.boxShadow = "0 8px 30px rgba(0,0,0,0.25)";

  // TÍTULO

  const titulo = document.createElement("h2");
  titulo.textContent = "✏️ Editar restaurante";
  titulo.style.marginTop = "0";
  titulo.style.color = "#168a45";

  const identificacao = document.createElement("p");
  identificacao.textContent =
    "Atualize as informações de " + restaurante.nome + ".";

  painel.append(titulo, identificacao);

  // FORMULÁRIO

  const formulario = document.createElement("form");
  formulario.id = "form-editar-restaurante-ligfood";

  // FUNÇÃO PARA CRIAR CAMPOS

  function criarCampo(rotulo, valor, tipo, obrigatorio) {
    const grupo = document.createElement("div");
    grupo.style.marginBottom = "13px";

    const label = document.createElement("label");
    label.textContent = rotulo;
    label.style.display = "block";
    label.style.fontWeight = "bold";
    label.style.marginBottom = "5px";

    const campo = document.createElement("input");
    campo.type = tipo;
    campo.value = valor || "";
    campo.required = obrigatorio;

    campo.style.width = "100%";
    campo.style.padding = "12px";
    campo.style.border = "1px solid #ccc";
    campo.style.borderRadius = "8px";
    campo.style.boxSizing = "border-box";

    grupo.append(label, campo);
    formulario.appendChild(grupo);

    return campo;
  }

  // NOME

  const campoNome = criarCampo(
    "Nome do restaurante",
    restaurante.nome,
    "text",
    true
  );

  // POSIÇÃO NA VITRINE DOS CLIENTES
  const campoOrdemExibicao = criarCampo(
    "Posição na vitrine (1 = primeiro)",
    String(restaurante.ordem_exibicao ?? 999999),
    "number",
    true
  );
  campoOrdemExibicao.min = "1";
  campoOrdemExibicao.step = "1";

  // CATEGORIA

  const campoCategoria = criarCampo(
    "Categoria",
    restaurante.categoria,
    "text",
    true
  );

  // DESCRIÇÃO

  const grupoDescricao = document.createElement("div");
  grupoDescricao.style.marginBottom = "13px";

  const labelDescricao = document.createElement("label");
  labelDescricao.textContent = "Descrição";
  labelDescricao.style.display = "block";
  labelDescricao.style.fontWeight = "bold";
  labelDescricao.style.marginBottom = "5px";

  const campoDescricao = document.createElement("textarea");
  campoDescricao.value = restaurante.descricao || "";
  campoDescricao.rows = 3;

  campoDescricao.style.width = "100%";
  campoDescricao.style.padding = "12px";
  campoDescricao.style.border = "1px solid #ccc";
  campoDescricao.style.borderRadius = "8px";
  campoDescricao.style.boxSizing = "border-box";

  grupoDescricao.append(labelDescricao, campoDescricao);
  formulario.appendChild(grupoDescricao);

  // ENDEREÇO

  const campoEndereco = criarCampo(
    "Endereço completo",
    restaurante.endereco,
    "text",
    true
  );

  // TELEFONE

  const campoTelefone = criarCampo(
    "Telefone ou WhatsApp",
    restaurante.telefone,
    "tel",
    true
  );

  // HORÁRIOS

  const campoAbertura = criarCampo(
    "Horário de abertura",
    (restaurante.horario_abertura || "").slice(0, 5),
    "time",
    true
  );

  const campoFechamento = criarCampo(
    "Horário de fechamento",
    (restaurante.horario_fechamento || "").slice(0, 5),
    "time",
    true
  );

  // DIAS DE FUNCIONAMENTO

  const areaDias = document.createElement("div");

  areaDias.style.margin = "15px 0";
  areaDias.style.padding = "13px";
  areaDias.style.border = "1px solid #ddd";
  areaDias.style.borderRadius = "10px";

  const tituloDias = document.createElement("strong");
  tituloDias.textContent = "📅 Dias de funcionamento";

  const diasAtuais = Array.isArray(restaurante.dias_funcionamento)
    ? restaurante.dias_funcionamento
    : diasLigfood.map(dia => dia.id);

  areaDias.appendChild(tituloDias);

  const selecaoDias = [];

  diasLigfood.forEach(dia => {
    const linha = document.createElement("label");

    linha.style.display = "block";
    linha.style.margin = "9px 0";

    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.value = dia.id;
    checkbox.checked = diasAtuais.includes(dia.id);

    checkbox.style.marginRight = "8px";

    linha.append(
      checkbox,
      document.createTextNode(dia.nome)
    );

    areaDias.appendChild(linha);
    selecaoDias.push(checkbox);
  });

  formulario.appendChild(areaDias);

  // IMAGENS ATUAIS

  const logoAtual = restaurante.logo_url ||
                    restaurante.imagem_url || "";

  const capaAtual = restaurante.capa_url || "";

  const informacaoImagens = document.createElement("p");

  informacaoImagens.textContent =
    "As imagens atuais serão mantidas caso você não escolha outras.";

  informacaoImagens.style.fontSize = "13px";
  informacaoImagens.style.color = "#666";

  formulario.appendChild(informacaoImagens);

  // NOVO LOGOTIPO

  const campoLogo = document.createElement("div");

  const labelLogo = document.createElement("label");
  labelLogo.textContent = "🏪 Alterar logotipo";
  labelLogo.style.display = "block";
  labelLogo.style.fontWeight = "bold";
  labelLogo.style.marginBottom = "6px";

  const arquivoLogo = document.createElement("input");
  arquivoLogo.type = "file";
  arquivoLogo.accept = "image/jpeg,image/png,image/webp";

  campoLogo.style.marginBottom = "15px";
  campoLogo.append(labelLogo, arquivoLogo);

  if (logoAtual) {
    const textoLogo = document.createElement("p");
    textoLogo.textContent = "Já existe um logotipo cadastrado.";
    textoLogo.style.fontSize = "12px";
    campoLogo.appendChild(textoLogo);
  }

  formulario.appendChild(campoLogo);

  // NOVA CAPA

  const campoCapa = document.createElement("div");

  const labelCapa = document.createElement("label");
  labelCapa.textContent = "🖼️ Alterar foto de capa";
  labelCapa.style.display = "block";
  labelCapa.style.fontWeight = "bold";
  labelCapa.style.marginBottom = "6px";

  const arquivoCapa = document.createElement("input");
  arquivoCapa.type = "file";
  arquivoCapa.accept = "image/jpeg,image/png,image/webp";

  campoCapa.style.marginBottom = "18px";
  campoCapa.append(labelCapa, arquivoCapa);

  if (capaAtual) {
    const textoCapa = document.createElement("p");
    textoCapa.textContent = "Já existe uma foto de capa cadastrada.";
    textoCapa.style.fontSize = "12px";
    campoCapa.appendChild(textoCapa);
  }

  formulario.appendChild(campoCapa);

  // MENSAGEM DO FORMULÁRIO

  const mensagem = document.createElement("p");
  mensagem.style.fontWeight = "bold";
  mensagem.style.fontSize = "14px";

  formulario.appendChild(mensagem);

  // BOTÕES

  const areaBotoes = document.createElement("div");

  areaBotoes.style.display = "flex";
  areaBotoes.style.flexWrap = "wrap";
  areaBotoes.style.gap = "10px";
  areaBotoes.style.marginTop = "15px";

  const botaoSalvar = document.createElement("button");

  botaoSalvar.type = "submit";
  botaoSalvar.textContent = "💾 SALVAR ALTERAÇÕES";
  botaoSalvar.style.flex = "1";
  botaoSalvar.style.padding = "13px";
  botaoSalvar.style.background = "#168a45";
  botaoSalvar.style.color = "#fff";
  botaoSalvar.style.border = "none";
  botaoSalvar.style.borderRadius = "8px";
  botaoSalvar.style.fontWeight = "bold";

  const botaoCancelar = document.createElement("button");

  botaoCancelar.type = "button";
  botaoCancelar.textContent = "CANCELAR";
  botaoCancelar.style.flex = "1";
  botaoCancelar.style.padding = "13px";
  botaoCancelar.style.background = "#eeeeee";
  botaoCancelar.style.color = "#333";
  botaoCancelar.style.border = "none";
  botaoCancelar.style.borderRadius = "8px";

  areaBotoes.append(botaoSalvar, botaoCancelar);
  formulario.appendChild(areaBotoes);

  // FECHAR EDITOR

  function fecharEditor() {
    fundo.remove();
  }

  botaoCancelar.addEventListener("click", fecharEditor);

  fundo.addEventListener("click", evento => {
    if (evento.target === fundo) {
      fecharEditor();
    }
  });

  // SALVAR ALTERAÇÕES

  formulario.addEventListener("submit", async evento => {
    evento.preventDefault();

    const diasSelecionados = selecaoDias
      .filter(checkbox => checkbox.checked)
      .map(checkbox => checkbox.value);

    if (diasSelecionados.length === 0) {
      mensagem.textContent =
        "Selecione pelo menos um dia de funcionamento.";
      mensagem.style.color = "#c62828";
      return;
    }

    if (!Number.isInteger(Number(campoOrdemExibicao.value)) ||
        Number(campoOrdemExibicao.value) < 1) {
      mensagem.textContent = "Informe uma posição inteira a partir de 1.";
      mensagem.style.color = "#c62828";
      return;
    }

    if (!campoNome.value.trim() ||
        !campoCategoria.value.trim() ||
        !campoEndereco.value.trim() ||
        !campoTelefone.value.trim()) {
      mensagem.textContent =
        "Preencha todos os campos obrigatórios.";
      mensagem.style.color = "#c62828";
      return;
    }

    if (!campoAbertura.value || !campoFechamento.value) {
      mensagem.textContent =
        "Informe os horários de funcionamento.";
      mensagem.style.color = "#c62828";
      return;
    }

    botaoSalvar.disabled = true;
    botaoCancelar.disabled = true;
    botaoSalvar.textContent = "SALVANDO...";

    mensagem.textContent = "Atualizando informações...";
    mensagem.style.color = "#168a45";

    try {
      const dadosAtualizados = {
        ordem_exibicao: Number(campoOrdemExibicao.value),
        nome: campoNome.value.trim(),
        categoria: campoCategoria.value.trim(),
        descricao: campoDescricao.value.trim(),
        endereco: campoEndereco.value.trim(),
        telefone: campoTelefone.value.trim(),
        horario_abertura: campoAbertura.value,
        horario_fechamento: campoFechamento.value,
        dias_funcionamento: diasSelecionados
      };

      // ENVIAR NOVO LOGOTIPO, SE ESCOLHIDO

      if (arquivoLogo.files?.[0]) {
        const novaLogo = await enviarImagemLigfood(
          arquivoLogo.files[0],
          "restaurantes"
        );

        dadosAtualizados.logo_url = novaLogo;
        dadosAtualizados.imagem_url = novaLogo;
      }

      // ENVIAR NOVA CAPA, SE ESCOLHIDA

      if (arquivoCapa.files?.[0]) {
        const novaCapa = await enviarImagemLigfood(
          arquivoCapa.files[0],
          "restaurantes"
        );

        dadosAtualizados.capa_url = novaCapa;
      }

      const { error } = await banco
        .from("restaurantes")
        .update(dadosAtualizados)
        .eq("id", restaurante.id);

      if (error) throw error;

      mensagem.textContent =
        "Restaurante atualizado com sucesso!";

      mensagem.style.color = "#168a45";

      await carregarRestaurantesAdminLigfood();
      await carregarRestaurantes();

      fecharEditor();

      informarMasterLigfood(
        "Dados do restaurante atualizados!"
      );

    } catch (erro) {
      console.error("Erro ao editar restaurante:", erro);

      mensagem.textContent =
        "Não foi possível salvar. Confira os dados e as imagens.";

      mensagem.style.color = "#c62828";

      botaoSalvar.disabled = false;
      botaoCancelar.disabled = false;
      botaoSalvar.textContent = "💾 SALVAR ALTERAÇÕES";
    }
  });

  // MOSTRAR EDITOR

  painel.appendChild(formulario);
  fundo.appendChild(painel);
  document.body.appendChild(fundo);

  painel.scrollTop = 0;
}

/* =========================================================
   BLOCO 16 — FIM
   ========================================================= */



        

/* =========================================================
   BLOCO 17 — GERENCIAR RESTAURANTES
   INÍCIO
   ========================================================= */

async function alterarAtivoRestauranteLigfood(id, ativo) {
  const banco = obterBancoLigfood();
  if (!banco) return;

  const { error } = await banco
    .from("restaurantes")
    .update({ ativo })
    .eq("id", id);

  if (error) {
    console.error("Erro ao alterar restaurante:", error);
    informarMasterLigfood("Não foi possível alterar o restaurante.", true);
    return;
  }

  await carregarRestaurantesAdminLigfood();
  await carregarRestaurantes();

  informarMasterLigfood(
    ativo ? "Restaurante ativado." : "Restaurante desativado."
  );
}

// EXCLUIR SOMENTE QUANDO NÃO EXISTIREM VÍNCULOS
async function excluirRestauranteLigfood(id) {
  const banco = obterBancoLigfood();
  if (!banco) return;

  const confirmar = confirm(
    "Deseja realmente excluir este restaurante?\n\n" +
    "A exclusão só será permitida se ele não possuir produtos ou pedidos vinculados."
  );

  if (!confirmar) return;

  try {
    const { count: totalProdutos, error: erroProdutos } = await banco
      .from("produtos")
      .select("id", { count: "exact", head: true })
      .eq("restaurante_id", id);

    if (erroProdutos) throw erroProdutos;

    const { count: totalPedidos, error: erroPedidos } = await banco
      .from("pedidos")
      .select("id", { count: "exact", head: true })
      .eq("restaurante_id", id);

    if (erroPedidos) throw erroPedidos;

    if (totalProdutos > 0 || totalPedidos > 0) {
      informarMasterLigfood(
        "Este restaurante possui produtos ou pedidos vinculados. Desative-o em vez de excluí-lo.",
        true
      );
      return;
    }

    const { error } = await banco
      .from("restaurantes")
      .delete()
      .eq("id", id);

    if (error) throw error;

    informarMasterLigfood("Restaurante excluído.");

    await carregarRestaurantesAdminLigfood();
    await carregarRestaurantes();

  } catch (erro) {
    console.error("Erro ao excluir restaurante:", erro);
    informarMasterLigfood("Não foi possível excluir o restaurante.", true);
  }
}

/* =========================================================
   BLOCO 17 — FIM
   ========================================================= */

           

/* =========================================================
   BLOCO 18 — CADASTRO PROFISSIONAL DE PRODUTOS
   INÍCIO
   ========================================================= */

function criarFormularioProdutoLigfood(restaurante) {

  // =======================================================
  // FORMULÁRIO PRINCIPAL
  // =======================================================

  const formulario = criarElementoLigfood(
    "form",
    "form-produto-restaurante"
  );

  formulario.dataset.restauranteId = restaurante.id;

  formulario.style.width = "100%";
  formulario.style.maxWidth = "100%";
  formulario.style.boxSizing = "border-box";
  formulario.style.padding = "15px";
  formulario.style.marginTop = "18px";
  formulario.style.border = "1px solid #dce8df";
  formulario.style.borderRadius = "12px";
  formulario.style.background = "#ffffff";

  // TÍTULO

  const titulo = criarElementoLigfood(
    "h4",
    "",
    "➕ Adicionar produto ao cardápio"
  );

  titulo.style.color = "#168a45";
  titulo.style.marginTop = "0";
  titulo.style.marginBottom = "15px";

  formulario.appendChild(titulo);

  // =======================================================
  // FUNÇÃO PARA CRIAR CAMPOS ORGANIZADOS
  // =======================================================

  function criarGrupo(rotulo, campo) {

    const grupo = document.createElement("div");

    grupo.style.width = "100%";
    grupo.style.minWidth = "0";
    grupo.style.marginBottom = "14px";

    const label = document.createElement("label");

    label.textContent = rotulo;
    label.style.display = "block";
    label.style.fontWeight = "bold";
    label.style.marginBottom = "6px";
    label.style.color = "#333";

    campo.style.width = "100%";
    campo.style.maxWidth = "100%";
    campo.style.minWidth = "0";
    campo.style.padding = "12px";
    campo.style.border = "1px solid #ccc";
    campo.style.borderRadius = "8px";
    campo.style.boxSizing = "border-box";
    campo.style.fontSize = "15px";

    grupo.append(label, campo);

    return grupo;
  }

  // =======================================================
  // NOME DO PRODUTO
  // =======================================================

  const nome = document.createElement("input");

  nome.type = "text";
  nome.name = "nome";
  nome.placeholder = "Ex.: X-Bacon Especial";
  nome.maxLength = 100;
  nome.required = true;

  formulario.appendChild(
    criarGrupo("Nome do produto *", nome)
  );

  // =======================================================
  // DESCRIÇÃO
  // =======================================================

  const descricao = document.createElement("textarea");

  descricao.name = "descricao";
  descricao.placeholder =
    "Descreva os ingredientes e detalhes do produto...";
  descricao.rows = 3;
  descricao.maxLength = 500;

  descricao.style.resize = "vertical";

  formulario.appendChild(
    criarGrupo("Descrição do produto", descricao)
  );

  // =======================================================
  // CATEGORIA PERSONALIZÁVEL
  // =======================================================

  const categoria = document.createElement("input");

  categoria.type = "text";
  categoria.name = "categoria";
  categoria.placeholder = "Escolha ou digite uma categoria";
  categoria.setAttribute(
    "list",
    "produto-categorias-" + restaurante.id
  );
  categoria.maxLength = 60;
  categoria.required = true;

  const opcoesCategoria = document.createElement("datalist");

  opcoesCategoria.id =
    "produto-categorias-" + restaurante.id;

  [
    "Hambúrguer",
    "Pizza",
    "Lanches",
    "Porções",
    "Bebidas",
    "Sobremesas",
    "Doces",
    "Açaí",
    "Salgados",
    "Comida brasileira",
    "Marmitas",
    "Pizzas doces",
    "Outros"
  ].forEach(nomeCategoria => {

    const opcao = document.createElement("option");

    opcao.value = nomeCategoria;

    opcoesCategoria.appendChild(opcao);

  });

  formulario.append(
    criarGrupo("Categoria do produto *", categoria),
    opcoesCategoria
  );

  // =======================================================
  // PREÇO
  // =======================================================

  const preco = document.createElement("input");

  preco.type = "number";
  preco.name = "preco";
  preco.placeholder = "Ex.: 25.90";
  preco.min = "0.01";
  preco.step = "0.01";
  preco.inputMode = "decimal";
  preco.required = true;

  formulario.appendChild(
    criarGrupo("Preço de venda (R$) *", preco)
  );

  // =======================================================
  // FOTO DO PRODUTO
  // =======================================================

  const imagem = document.createElement("input");

  imagem.type = "file";
  imagem.name = "imagem";
  imagem.accept = "image/jpeg,image/png,image/webp";

  const grupoImagem = document.createElement("div");

  grupoImagem.style.width = "100%";
  grupoImagem.style.marginBottom = "15px";

  const labelImagem = document.createElement("label");

  labelImagem.textContent = "📷 Foto do produto";
  labelImagem.style.display = "block";
  labelImagem.style.fontWeight = "bold";
  labelImagem.style.marginBottom = "6px";

  imagem.style.width = "100%";
  imagem.style.maxWidth = "100%";
  imagem.style.boxSizing = "border-box";

  const ajudaImagem = criarElementoLigfood(
    "p",
    "",
    "Formatos aceitos: JPG, PNG ou WEBP. Máximo de 5 MB."
  );

  ajudaImagem.style.fontSize = "12px";
  ajudaImagem.style.color = "#666";
  ajudaImagem.style.margin = "6px 0";

  // ÁREA DE PRÉ-VISUALIZAÇÃO

  const previaImagem = document.createElement("img");

  previaImagem.alt = "Pré-visualização do produto";
  previaImagem.style.display = "none";
  previaImagem.style.width = "140px";
  previaImagem.style.height = "140px";
  previaImagem.style.objectFit = "cover";
  previaImagem.style.borderRadius = "12px";
  previaImagem.style.marginTop = "10px";
  previaImagem.style.border = "1px solid #ddd";

  let urlTemporariaImagem = "";

  imagem.addEventListener("change", () => {

    if (urlTemporariaImagem) {
      URL.revokeObjectURL(urlTemporariaImagem);
      urlTemporariaImagem = "";
    }

    const arquivo = imagem.files?.[0];

    if (!arquivo) {
      previaImagem.removeAttribute("src");
      previaImagem.style.display = "none";
      return;
    }

    const tiposPermitidos = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!tiposPermitidos.includes(arquivo.type)) {

      imagem.value = "";

      previaImagem.style.display = "none";

      informarMensagem(
        "Formato inválido. Escolha JPG, PNG ou WEBP.",
        true
      );

      return;
    }

    if (arquivo.size > 5 * 1024 * 1024) {

      imagem.value = "";

      previaImagem.style.display = "none";

      informarMensagem(
        "A imagem deve ter no máximo 5 MB.",
        true
      );

      return;
    }

    urlTemporariaImagem =
      URL.createObjectURL(arquivo);

    previaImagem.src = urlTemporariaImagem;
    previaImagem.style.display = "block";

    informarMensagem("", false);

  });

  grupoImagem.append(
    labelImagem,
    imagem,
    ajudaImagem,
    previaImagem
  );

  formulario.appendChild(grupoImagem);

  // =======================================================
  // DISPONIBILIDADE DO PRODUTO
  // =======================================================

  const grupoDisponibilidade =
    document.createElement("label");

  grupoDisponibilidade.style.display = "flex";
  grupoDisponibilidade.style.alignItems = "center";
  grupoDisponibilidade.style.gap = "9px";
  grupoDisponibilidade.style.margin = "15px 0";
  grupoDisponibilidade.style.fontWeight = "bold";

  const disponibilidade = document.createElement("input");

  disponibilidade.type = "checkbox";
  disponibilidade.name = "ativo";
  disponibilidade.checked = true;

  disponibilidade.style.width = "19px";
  disponibilidade.style.height = "19px";
  disponibilidade.style.flexShrink = "0";

  grupoDisponibilidade.append(
    disponibilidade,
    document.createTextNode(
      "Produto disponível no cardápio"
    )
  );

  formulario.appendChild(grupoDisponibilidade);

  // =======================================================
  // MENSAGEM DE RETORNO
  // =======================================================

  const mensagem = document.createElement("p");

  mensagem.style.fontSize = "14px";
  mensagem.style.fontWeight = "bold";
  mensagem.style.margin = "10px 0";
  mensagem.setAttribute("role", "status");
  mensagem.setAttribute("aria-live", "polite");

  function informarMensagem(texto, erro) {

    mensagem.textContent = texto;

    mensagem.style.color = erro
      ? "#c62828"
      : "#168a45";

  }

  formulario.appendChild(mensagem);

  // =======================================================
  // BOTÃO CADASTRAR
  // =======================================================

  const botao = criarElementoLigfood(
    "button",
    "botao-principal",
    "➕ CADASTRAR PRODUTO"
  );

  botao.type = "submit";
  botao.style.width = "100%";
  botao.style.padding = "14px";
  botao.style.boxSizing = "border-box";
  botao.style.fontWeight = "bold";

  formulario.appendChild(botao);

  // =======================================================
  // ENVIAR CADASTRO PARA O SUPABASE
  // =======================================================

  formulario.addEventListener("submit", async evento => {

    evento.preventDefault();

    const banco = obterBancoLigfood();

    if (!banco) {
      informarMensagem(
        "Conexão com o banco indisponível.",
        true
      );
      return;
    }

    const nomeProduto = nome.value.trim();

    const descricaoProduto = descricao.value.trim();

    const precoProduto = Number(preco.value);

    const categoriaProduto = categoria.value.trim();

    const arquivo = imagem.files?.[0];

    if (
      !nomeProduto ||
      !categoriaProduto ||
      !Number.isFinite(precoProduto) ||
      precoProduto <= 0
    ) {

      informarMensagem(
        "Preencha nome, categoria e preço válido.",
        true
      );

      return;
    }

    botao.disabled = true;
    botao.textContent = "CADASTRANDO...";
    botao.style.opacity = "0.7";

    informarMensagem(
      "Preparando o cadastro do produto...",
      false
    );

    try {

      let imagemUrl = "";

      // ENVIAR FOTO, SE EXISTIR

      if (arquivo) {

        informarMensagem(
          "Enviando imagem do produto...",
          false
        );

        imagemUrl = await enviarImagemLigfood(
          arquivo,
          "produtos"
        );

      }

      // DADOS DO PRODUTO

      const novoProduto = {

        restaurante_id: restaurante.id,

        nome: nomeProduto,

        descricao: descricaoProduto,

        preco: precoProduto,

        categoria: categoriaProduto,

        imagem_url: imagemUrl,

        ativo: disponibilidade.checked

      };

      // SALVAR NO BANCO

      const { error } = await banco
        .from("produtos")
        .insert([novoProduto]);

      if (error) throw error;

      // LIMPAR FORMULÁRIO

      formulario.reset();

      if (urlTemporariaImagem) {
        URL.revokeObjectURL(urlTemporariaImagem);
        urlTemporariaImagem = "";
      }

      previaImagem.removeAttribute("src");
      previaImagem.style.display = "none";

      informarMensagem(
        "Produto cadastrado com sucesso!",
        false
      );

      informarMasterLigfood(
        "Produto cadastrado no restaurante " +
        restaurante.nome + "."
      );

      // ATUALIZAR LISTAS

      await carregarRestaurantesAdminLigfood();

      await carregarRestaurantes();

    } catch (erro) {

      console.error(
        "Erro ao cadastrar produto:",
        erro
      );

      informarMensagem(
        "Não foi possível cadastrar. Confira os dados e a imagem.",
        true
      );

    } finally {

      botao.disabled = false;
      botao.textContent = "➕ CADASTRAR PRODUTO";
      botao.style.opacity = "1";

    }

  });

  return formulario;
}

/* =========================================================
   BLOCO 18 — FIM
   ========================================================= */








/* =========================================================
   BLOCO 19 — ATIVAR, DESATIVAR E EXCLUIR PRODUTOS
   INÍCIO
   ========================================================= */

async function alterarAtivoProdutoLigfood(id, ativo) {
  const banco = obterBancoLigfood();
  if (!banco) return;

  const { error } = await banco
    .from("produtos")
    .update({ ativo })
    .eq("id", id);

  if (error) {
    console.error("Erro ao alterar produto:", error);
    alert("Não foi possível alterar o produto.");
    return;
  }

  await carregarRestaurantesAdminLigfood();
  await carregarRestaurantes();
}

async function excluirProdutoLigfood(id) {
  const confirmar = confirm(
    "Tem certeza de que deseja excluir este produto?"
  );

  if (!confirmar) return;

  const banco = obterBancoLigfood();
  if (!banco) return;

  const { error } = await banco
    .from("produtos")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Erro ao excluir produto:", error);
    alert("Não foi possível excluir o produto.");
    return;
  }

  await carregarRestaurantesAdminLigfood();
  await carregarRestaurantes();

  informarMasterLigfood("Produto excluído.");
}


/* =========================================================
   BLOCO 19 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 20 — PAINEL ADMINISTRATIVO DE RESTAURANTES
   VERSÃO COM CARTÕES EXPANSÍVEIS
   INÍCIO
   ========================================================= */

/* =========================================================
   LIGFOOD — ORGANIZADOR DE POSIÇÃO DOS RESTAURANTES (MASTER)
   ========================================================= */

function prepararOrganizadorRestaurantesMaster() {
  const secao = document.createElement("section");
  secao.id = "organizador-restaurantes-master";
  secao.style.cssText = "margin:18px 0;padding:16px;border:1px solid #cfe5d5;border-radius:14px;background:#f7fbf8;";

  const titulo = document.createElement("h3");
  titulo.textContent = "📋 ORGANIZAR RESTAURANTES";
  titulo.style.cssText = "margin:0 0 6px;color:#126b36;";

  const explicacao = document.createElement("p");
  explicacao.textContent = "Pesquise pelo nome e altere a posição diretamente no cartão de cada restaurante. Os demais serão ajustados automaticamente.";
  explicacao.style.cssText = "margin:0 0 12px;line-height:1.5;color:#475467;";

  const busca = document.createElement("input");
  busca.type = "search";
  busca.placeholder = "🔎 Buscar restaurante pelo nome";
  busca.setAttribute("aria-label", "Buscar restaurante pelo nome");
  busca.style.cssText = "box-sizing:border-box;width:100%;min-height:46px;padding:11px 12px;border:1px solid #cbd5ce;border-radius:10px;background:#fff;font-size:16px;";

  busca.addEventListener("input", () => {
    const termo = normalizarCategoriaLigfood(busca.value);
    document.querySelectorAll("#listaRestaurantesAdmin .restaurante-admin").forEach(cartao => {
      cartao.hidden = !normalizarCategoriaLigfood(cartao.dataset.nome || "").includes(termo);
    });
  });

  secao.append(titulo, explicacao, busca);
  return secao;
}

function criarControlesOrdemRestauranteMaster(restaurante, total) {
  const area = document.createElement("div");
  area.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0;padding:10px;border:1px solid #dce9df;border-radius:9px;background:#f7fbf8;";

  const rotulo = document.createElement("strong");
  rotulo.textContent = "Posição na vitrine:";
  rotulo.style.color = "#126b36";

  const campo = document.createElement("input");
  campo.type = "number";
  campo.min = "1";
  campo.max = String(total);
  campo.step = "1";
  campo.inputMode = "numeric";
  campo.value = String(Math.max(1, Number(restaurante.ordem_exibicao) || 1));
  campo.setAttribute("aria-label", "Posição de " + (restaurante.nome || "restaurante"));
  campo.style.cssText = "box-sizing:border-box;width:76px;min-height:42px;padding:8px;border:1px solid #cbd5ce;border-radius:8px;font-size:16px;";

  const botao = document.createElement("button");
  botao.type = "button";
  botao.textContent = "Mover";
  botao.style.cssText = "min-height:42px;padding:8px 14px;border:0;border-radius:8px;background:#168a45;color:#fff;font-weight:700;";

  botao.addEventListener("click", async () => {
    const posicao = Number(campo.value);
    if (!Number.isInteger(posicao) || posicao < 1 || posicao > total) {
      alert("Informe uma posição entre 1 e " + total + ".");
      campo.focus();
      return;
    }
    botao.disabled = true;
    campo.disabled = true;
    botao.textContent = "Salvando...";
    try {
      const banco = obterBancoLigfood();
      const { error } = await banco.rpc("ligfood_mover_restaurante", {
        p_restaurante_id: restaurante.id,
        p_nova_posicao: posicao
      });
      if (error) throw error;
      await carregarRestaurantesAdminLigfood();
    } catch (erro) {
      console.error("Erro ao reorganizar restaurantes:", erro);
      alert(erro.message || "Não foi possível alterar a posição.");
      botao.disabled = false;
      campo.disabled = false;
      botao.textContent = "Mover";
    }
  });

  area.append(rotulo, campo, botao);
  return area;
}


async function carregarOrganizadorRestaurantesMaster() {
  const banco = obterBancoLigfood();
  const lista = document.getElementById("lista-organizador-restaurantes-master");
  const aviso = document.getElementById("aviso-organizador-restaurantes-master");
  if (!banco || !lista || !aviso) return;

  aviso.textContent = "Carregando a ordem dos restaurantes...";
  aviso.style.color = "#126b36";
  lista.replaceChildren();

  try {
    const { data: restaurantes, error } = await banco
      .from("restaurantes")
      .select("id,nome,ordem_exibicao,ativo")
      .order("ordem_exibicao", { ascending: true, nullsFirst: false })
      .order("nome", { ascending: true })
      .order("id", { ascending: true });

    if (error) throw error;

    if (!restaurantes || restaurantes.length === 0) {
      aviso.textContent = "Ainda não há restaurantes cadastrados.";
      return;
    }

    aviso.textContent = restaurantes.length + " restaurante(s). A posição 1 aparece primeiro na vitrine.";
    restaurantes.forEach((restaurante, indice) => {
      const linha = document.createElement("article");
      linha.dataset.organizadorNome = restaurante.nome || "";
      linha.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:12px;margin:9px 0;border:1px solid #e1e9e3;border-radius:11px;background:#fff;";

      const informacoes = document.createElement("div");
      informacoes.style.cssText = "min-width:0;";

      const nome = document.createElement("strong");
      nome.textContent = (indice + 1) + ". " + (restaurante.nome || "Restaurante sem nome");
      nome.style.cssText = "display:block;overflow-wrap:anywhere;color:#174d2b;";

      const situacao = document.createElement("small");
      situacao.textContent = restaurante.ativo ? "Ativo" : "Inativo";
      situacao.style.cssText = "display:block;margin-top:4px;color:" + (restaurante.ativo ? "#168a45" : "#8a6d3b") + ";";

      informacoes.append(nome, situacao);

      const controles = document.createElement("div");
      controles.style.cssText = "display:flex;gap:6px;align-items:center;";

      const campo = document.createElement("input");
      campo.type = "number";
      campo.min = "1";
      campo.max = String(restaurantes.length);
      campo.step = "1";
      campo.inputMode = "numeric";
      campo.value = String(indice + 1);
      campo.setAttribute("aria-label", "Nova posição para " + (restaurante.nome || "restaurante"));
      campo.style.cssText = "box-sizing:border-box;width:62px;min-height:42px;padding:7px;border:1px solid #cbd5ce;border-radius:8px;text-align:center;font-size:16px;";

      const botao = document.createElement("button");
      botao.type = "button";
      botao.textContent = "Mover";
      botao.style.cssText = "min-height:42px;padding:8px 11px;border:0;border-radius:8px;background:#168a45;color:#fff;font-weight:700;";

      botao.addEventListener("click", async () => {
        const posicao = Number(campo.value);
        if (!Number.isInteger(posicao) || posicao < 1 || posicao > restaurantes.length) {
          aviso.textContent = "Informe uma posição entre 1 e " + restaurantes.length + ".";
          aviso.style.color = "#b42318";
          campo.focus();
          return;
        }

        botao.disabled = true;
        campo.disabled = true;
        botao.textContent = "Salvando...";
        aviso.textContent = "Reorganizando a vitrine...";
        aviso.style.color = "#126b36";

        try {
          const { error: erroMover } = await banco.rpc("ligfood_mover_restaurante", {
            p_restaurante_id: restaurante.id,
            p_nova_posicao: posicao
          });
          if (erroMover) throw erroMover;

          aviso.textContent = "Ordem atualizada! Atualizando a lista...";
          aviso.style.color = "#168a45";
          await carregarOrganizadorRestaurantesMaster();
          await carregarRestaurantesAdminLigfood();
        } catch (erro) {
          console.error("Erro ao reorganizar restaurantes:", erro);
          aviso.textContent = erro.message || "Não foi possível alterar a ordem. Tente novamente.";
          aviso.style.color = "#b42318";
          botao.disabled = false;
          campo.disabled = false;
          botao.textContent = "Mover";
        }
      });

      controles.append(campo, botao);
      linha.append(informacoes, controles);
      lista.appendChild(linha);
    });
  } catch (erro) {
    console.error("Erro ao carregar organizador de restaurantes:", erro);
    aviso.textContent = erro.message || "Não foi possível carregar os restaurantes.";
    aviso.style.color = "#b42318";
  }
}

/* FIM — ORGANIZADOR DE POSIÇÃO DOS RESTAURANTES */


let versaoCarregamentoRestaurantesAdminLigfood = 0;

async function carregarRestaurantesAdminLigfood() {
  const banco = obterBancoLigfood();
  const lista = document.getElementById("listaRestaurantesAdmin");

  if (!banco || !lista) return;

  // Impede que consultas simultâneas desenhem os mesmos restaurantes duas vezes.
  const minhaVersao = ++versaoCarregamentoRestaurantesAdminLigfood;

   // PRESERVAR RESTAURANTES ABERTOS E POSIÇÃO DA TELA
const restaurantesExpandidos = new Set(
  Array.from(lista.querySelectorAll(".restaurante-admin"))
    .filter(cartao => cartao.querySelector("details[open]"))
    .map(cartao => String(cartao.dataset.restauranteId))
);

const posicaoRolagem = window.scrollY;

  lista.innerHTML = "<p>Carregando restaurantes e cardápios...</p>";

  try {
    const { data: restaurantes, error } = await banco
      .from("restaurantes")
      .select("*")
      .order("ordem_exibicao", { ascending: true })
      .order("nome", { ascending: true });

    if (error) throw error;

    // Se uma consulta mais recente começou, esta resposta antiga não pode renderizar.
    if (minhaVersao !== versaoCarregamentoRestaurantesAdminLigfood) return;

    lista.innerHTML = "";

    lista.appendChild(criarElementoLigfood(
      "h3",
      "",
      "Restaurantes e produtos cadastrados"
    ));

    if (!restaurantes || restaurantes.length === 0) {
      lista.appendChild(criarElementoLigfood(
        "p",
        "",
        "Nenhum restaurante cadastrado."
      ));

      atualizarIndicadoresMasterLigfood();
      return;
    }

    // =====================================================
    // CRIAR CARTÃO COMPACTO PARA CADA RESTAURANTE
    // =====================================================

    for (const restaurante of restaurantes) {
      const { data: produtos, error: erroProdutos } = await banco
        .from("produtos")
        .select("*")
        .eq("restaurante_id", restaurante.id)
        .order("nome");

      if (erroProdutos) {
        console.error("Erro ao buscar produtos:", erroProdutos);
      }

      // Não continuar montando cartões de uma chamada que ficou ultrapassada.
      if (minhaVersao !== versaoCarregamentoRestaurantesAdminLigfood) return;

      const produtosLista = produtos || [];

      const cartao = criarElementoLigfood(
        "section",
        "restaurante-admin"
      );

       cartao.dataset.restauranteId = String(restaurante.id);

      cartao.dataset.nome =
        normalizarCategoriaLigfood(restaurante.nome);

      cartao.style.width = "100%";
      cartao.style.boxSizing = "border-box";
      cartao.style.padding = "10px";
      cartao.style.margin = "12px 0";
      cartao.style.border = "1px solid #ddd";
      cartao.style.borderRadius = "12px";
      cartao.style.background = "#fff";

      // ===================================================
      // CABEÇALHO EXPANSÍVEL
      // ===================================================

      const detalhes = document.createElement("details");
       
       detalhes.open = restaurantesExpandidos.has(
  String(restaurante.id)
);

      detalhes.className = "detalhes-restaurante-admin";
      detalhes.style.width = "100%";

      const resumo = document.createElement("summary");

      resumo.style.cursor = "pointer";
      resumo.style.padding = "12px";
      resumo.style.borderRadius = "9px";
      resumo.style.background = "#f2f7f3";
      resumo.style.color = "#168a45";
      resumo.style.fontWeight = "bold";
      resumo.style.lineHeight = "1.6";

      const nomeResumo = criarElementoLigfood(
        "strong",
        "",
        "🏪 " + restaurante.nome
      );

      nomeResumo.style.display = "block";
      nomeResumo.style.fontSize = "16px";

      const estadoResumo = criarElementoLigfood(
        "span",
        "",
        restaurante.ativo
          ? "🟢 Restaurante ativo"
          : "🔴 Restaurante desativado"
      );

      estadoResumo.style.display = "block";
      estadoResumo.style.fontSize = "13px";

      const quantidadeResumo = criarElementoLigfood(
        "span",
        "",
        produtosLista.length +
        (produtosLista.length === 1
          ? " produto cadastrado"
          : " produtos cadastrados")
      );

      quantidadeResumo.style.display = "block";
      quantidadeResumo.style.fontSize = "12px";
      quantidadeResumo.style.color = "#555";
      quantidadeResumo.style.fontWeight = "normal";

      resumo.append(
        nomeResumo,
        estadoResumo,
        quantidadeResumo
      );

      detalhes.appendChild(resumo);
      cartao.appendChild(criarControlesOrdemRestauranteMaster(restaurante, restaurantes.length));

      // ===================================================
      // CONTEÚDO INTERNO DO RESTAURANTE
      // ===================================================

      const conteudo = criarElementoLigfood(
        "div",
        "conteudo-restaurante-admin"
      );

      conteudo.style.padding = "12px 4px 4px";
      conteudo.style.minWidth = "0";

      // LOGOTIPO

      const logo = restaurante.logo_url ||
                   restaurante.imagem_url || "";

      if (logo) {
        conteudo.appendChild(criarImagemLigfood(
          logo,
          "Logotipo de " + restaurante.nome,
          "logo-restaurante"
        ));
      }

      // CAPA

      if (restaurante.capa_url) {
        conteudo.appendChild(criarImagemLigfood(
          restaurante.capa_url,
          "Capa de " + restaurante.nome,
          "capa-restaurante"
        ));
      }

      // INFORMAÇÕES

      conteudo.appendChild(criarElementoLigfood(
        "p",
        "",
        "Categoria: " + (restaurante.categoria || "Não informada")
      ));

      conteudo.appendChild(criarElementoLigfood(
        "p",
        "",
        "Descrição: " + (restaurante.descricao || "Não informada")
      ));

      conteudo.appendChild(criarElementoLigfood(
        "p",
        "",
        "Endereço: " + (restaurante.endereco || "Não informado")
      ));

      conteudo.appendChild(criarElementoLigfood(
        "p",
        "",
        "Telefone: " + (restaurante.telefone || "Não informado")
      ));

      conteudo.appendChild(criarElementoLigfood(
        "p",
        "",
        "Funcionamento: " +
        (restaurante.horario_abertura || "--:--").slice(0, 5) +
        " até " +
        (restaurante.horario_fechamento || "--:--").slice(0, 5)
      ));

      const dias = Array.isArray(restaurante.dias_funcionamento)
        ? restaurante.dias_funcionamento
        : [];

      const nomesDias = diasLigfood
        .filter(dia => dias.includes(dia.id))
        .map(dia => dia.nome);

      conteudo.appendChild(criarElementoLigfood(
        "p",
        "",
        "Dias: " + (nomesDias.join(", ") || "Não informados")
      ));

      // ===================================================
      // BOTÃO EDITAR RESTAURANTE
      // ===================================================

      const botaoEditar = criarElementoLigfood(
        "button",
        "botao-secundario",
        "✏️ Editar restaurante"
      );

      botaoEditar.type = "button";

      botaoEditar.addEventListener("click", () =>
        editarRestauranteLigfood(restaurante)
      );

      // ===================================================
      // BOTÃO ATIVAR / DESATIVAR
      // ===================================================

      const botaoAtivo = criarElementoLigfood(
        "button",
        "botao-secundario",
        restaurante.ativo
          ? "Desativar restaurante"
          : "Ativar restaurante"
      );

      botaoAtivo.type = "button";

      botaoAtivo.addEventListener("click", () =>
        alterarAtivoRestauranteLigfood(
          restaurante.id,
          !restaurante.ativo
        )
      );

      // ===================================================
      // BOTÃO EXCLUIR RESTAURANTE
      // ===================================================

      const botaoExcluir = criarElementoLigfood(
        "button",
        "botao-secundario",
        "🗑️ Excluir restaurante"
      );

      botaoExcluir.type = "button";

      botaoExcluir.addEventListener("click", () =>
        excluirRestauranteLigfood(restaurante.id)
      );

      const areaAcoes = criarElementoLigfood(
        "div",
        "acoes-restaurante-admin"
      );

      areaAcoes.style.display = "flex";
      areaAcoes.style.flexWrap = "wrap";
      areaAcoes.style.gap = "8px";
      areaAcoes.style.margin = "15px 0";

      areaAcoes.append(
        botaoEditar,
        botaoAtivo,
        botaoExcluir
      );

      conteudo.appendChild(areaAcoes);

      // ===================================================
      // LISTA DE PRODUTOS
      // ===================================================

      const produtosArea = criarElementoLigfood(
        "div",
        "produtos-restaurante-admin"
      );

      produtosArea.style.marginTop = "18px";
      produtosArea.style.padding = "12px";
      produtosArea.style.border = "1px solid #e1e1e1";
      produtosArea.style.borderRadius = "10px";
      produtosArea.style.background = "#fafafa";

      produtosArea.appendChild(criarElementoLigfood(
        "h4",
        "",
        "📋 Produtos deste restaurante"
      ));

      if (produtosLista.length === 0) {
        produtosArea.appendChild(criarElementoLigfood(
          "p",
          "",
          "Nenhum produto cadastrado."
        ));
      }

      produtosLista.forEach(produto => {
        const produtoAdmin = criarElementoLigfood(
          "div",
          "produto-admin"
        );

        produtoAdmin.style.padding = "10px";
        produtoAdmin.style.margin = "10px 0";
        produtoAdmin.style.border = "1px solid #ddd";
        produtoAdmin.style.borderRadius = "9px";
        produtoAdmin.style.background = "#fff";

        produtoAdmin.appendChild(criarElementoLigfood(
          "strong",
          "",
          produto.nome
        ));

        produtoAdmin.appendChild(criarElementoLigfood(
          "p",
          "",
          dinheiroLigfood(produto.preco) +
          " • " +
          (produto.ativo ? "Ativo" : "Desativado")
        ));

        if (produto.imagem_url) {
          produtoAdmin.appendChild(criarImagemLigfood(
            produto.imagem_url,
            produto.nome,
            "produto"
          ));
        }
         
        // EDITAR PRODUTO

        const botaoEditarProduto = criarElementoLigfood(
          "button",
          "botao-secundario",
          "✏️ Editar produto"
        );

        botaoEditarProduto.type = "button";

        botaoEditarProduto.addEventListener("click", () =>
          editarProdutoLigfood(produto)
        );
         
        // ATIVAR / DESATIVAR PRODUTO

        const botaoProduto = criarElementoLigfood(
          "button",
          "botao-secundario",
          produto.ativo
            ? "Desativar produto"
            : "Ativar produto"
        );

        botaoProduto.type = "button";

        botaoProduto.addEventListener("click", () =>
          alterarAtivoProdutoLigfood(
            produto.id,
            !produto.ativo
          )
        );

        // EXCLUIR PRODUTO

        const botaoExcluirProduto = criarElementoLigfood(
          "button",
          "botao-secundario",
          "Excluir produto"
        );

        botaoExcluirProduto.type = "button";

        botaoExcluirProduto.addEventListener("click", () =>
          excluirProdutoLigfood(produto.id)
        );

       produtoAdmin.append(
          botaoEditarProduto,
          botaoProduto,
          botaoExcluirProduto
        );

        produtosArea.appendChild(produtoAdmin);
      });

      conteudo.appendChild(produtosArea);

      // ===================================================
      // FORMULÁRIO DE CADASTRO DE PRODUTOS
      // ===================================================

      const formularioProduto =
        criarFormularioProdutoLigfood(restaurante);

      if (formularioProduto) {
        conteudo.appendChild(formularioProduto);
      }

      // FINALIZAR CARTÃO

      detalhes.appendChild(conteudo);
      cartao.appendChild(detalhes);
      lista.appendChild(cartao);
    }
// RESTAURAR POSIÇÃO DA TELA APÓS ATUALIZAÇÃO
window.scrollTo(0, posicaoRolagem);
     
  } catch (erro) {
    console.error(
      "Erro ao carregar área administrativa:",
      erro
    );

    lista.innerHTML =
      "<p>Não foi possível carregar os restaurantes. Confira as permissões do banco.</p>";
  }

  atualizarIndicadoresMasterLigfood();
}

/* =========================================================
   BLOCO 20.1 — EDITAR PRODUTO
   INÍCIO
   ========================================================= */

function editarProdutoLigfood(produto) {

  const banco = obterBancoLigfood();

  if (!banco) {
    alert("Conexão com o banco indisponível.");
    return;
  }

  // EVITAR ABRIR DUAS JANELAS

  const janelaExistente =
    document.getElementById("janela-editar-produto");

  if (janelaExistente) janelaExistente.remove();

  // FUNDO DA JANELA

  const fundo = document.createElement("div");
  fundo.id = "janela-editar-produto";

  Object.assign(fundo.style, {
    position: "fixed",
    inset: "0",
    background: "rgba(0,0,0,0.65)",
    zIndex: "99999",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: "12px",
    boxSizing: "border-box"
  });

  // CARTÃO DA EDIÇÃO

  const painel = document.createElement("div");

  Object.assign(painel.style, {
    background: "#fff",
    width: "100%",
    maxWidth: "480px",
    maxHeight: "90vh",
    overflowY: "auto",
    padding: "20px",
    borderRadius: "16px",
    boxSizing: "border-box"
  });

  const titulo = criarElementoLigfood(
    "h3",
    "",
    "✏️ Editar produto"
  );

  titulo.style.color = "#168a45";

  painel.appendChild(titulo);

  const formulario = document.createElement("form");

  formulario.style.display = "flex";
  formulario.style.flexDirection = "column";
  formulario.style.gap = "12px";

  // FUNÇÃO PARA CRIAR CAMPOS

  function criarCampo(rotulo, tipo, valor) {

    const grupo = document.createElement("div");

    const label = document.createElement("label");

    label.textContent = rotulo;
    label.style.display = "block";
    label.style.fontWeight = "bold";
    label.style.marginBottom = "5px";

    const campo = document.createElement("input");

    campo.type = tipo;
    campo.value = valor || "";

    Object.assign(campo.style, {
      width: "100%",
      padding: "12px",
      border: "1px solid #ccc",
      borderRadius: "8px",
      boxSizing: "border-box",
      fontSize: "15px"
    });

    grupo.append(label, campo);
    formulario.appendChild(grupo);

    return campo;
  }

  // NOME

  const campoNome = criarCampo(
    "Nome do produto",
    "text",
    produto.nome
  );

  campoNome.required = true;

  // DESCRIÇÃO

  const campoDescricao = document.createElement("textarea");

  campoDescricao.value = produto.descricao || "";
  campoDescricao.placeholder = "Descrição do produto";

  Object.assign(campoDescricao.style, {
    width: "100%",
    minHeight: "85px",
    padding: "12px",
    border: "1px solid #ccc",
    borderRadius: "8px",
    boxSizing: "border-box",
    fontSize: "15px"
  });

  const grupoDescricao = document.createElement("div");

  grupoDescricao.appendChild(
    criarElementoLigfood("label", "", "Descrição")
  );

  grupoDescricao.appendChild(campoDescricao);

  formulario.appendChild(grupoDescricao);

  // CATEGORIA

  const campoCategoria = criarCampo(
    "Categoria",
    "text",
    produto.categoria
  );

  campoCategoria.required = true;

  // PREÇO

  const campoPreco = criarCampo(
    "Preço (R$)",
    "number",
    produto.preco
  );

  campoPreco.min = "0.01";
  campoPreco.step = "0.01";
  campoPreco.required = true;

  // IMAGEM ATUAL E PRÉVIA

  const grupoImagem = document.createElement("div");

  const labelImagem = criarElementoLigfood(
    "label",
    "",
    "Imagem do produto"
  );

  labelImagem.style.display = "block";
  labelImagem.style.fontWeight = "bold";
  labelImagem.style.marginBottom = "8px";

  grupoImagem.appendChild(labelImagem);

  const previa = document.createElement("img");

  previa.src = produto.imagem_url || "";

  Object.assign(previa.style, {
    width: "130px",
    height: "110px",
    objectFit: "cover",
    borderRadius: "10px",
    display: produto.imagem_url ? "block" : "none",
    marginBottom: "10px"
  });

  grupoImagem.appendChild(previa);

  const campoImagem = document.createElement("input");

  campoImagem.type = "file";
  campoImagem.accept = "image/jpeg,image/png,image/webp";

  grupoImagem.appendChild(campoImagem);

  formulario.appendChild(grupoImagem);

  let imagemTemporaria = "";

  campoImagem.addEventListener("change", () => {

    const arquivo = campoImagem.files[0];

    if (!arquivo) return;

    const tiposPermitidos = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!tiposPermitidos.includes(arquivo.type)) {
      alert("Use uma imagem JPG, PNG ou WEBP.");
      campoImagem.value = "";
      return;
    }

    if (arquivo.size > 5 * 1024 * 1024) {
      alert("A imagem deve ter no máximo 5 MB.");
      campoImagem.value = "";
      return;
    }

    if (imagemTemporaria) {
      URL.revokeObjectURL(imagemTemporaria);
    }

    imagemTemporaria = URL.createObjectURL(arquivo);

    previa.src = imagemTemporaria;
    previa.style.display = "block";
  });

  // DISPONIBILIDADE

  const grupoAtivo = document.createElement("label");

  grupoAtivo.style.display = "flex";
  grupoAtivo.style.alignItems = "center";
  grupoAtivo.style.gap = "10px";
  grupoAtivo.style.padding = "10px 0";

  const campoAtivo = document.createElement("input");

  campoAtivo.type = "checkbox";
  campoAtivo.checked = produto.ativo === true;

  const textoAtivo = document.createElement("span");

  textoAtivo.textContent = "Produto disponível para venda";

  grupoAtivo.append(campoAtivo, textoAtivo);

  formulario.appendChild(grupoAtivo);

  // MENSAGEM

  const mensagem = document.createElement("p");

  mensagem.style.fontWeight = "bold";

  formulario.appendChild(mensagem);

  // BOTÃO SALVAR

  const botaoSalvar = document.createElement("button");

  botaoSalvar.type = "submit";
  botaoSalvar.textContent = "💾 SALVAR ALTERAÇÕES";

  Object.assign(botaoSalvar.style, {
    background: "#168a45",
    color: "#fff",
    border: "none",
    borderRadius: "9px",
    padding: "14px",
    fontWeight: "bold",
    fontSize: "15px",
    cursor: "pointer"
  });

  formulario.appendChild(botaoSalvar);

  // BOTÃO CANCELAR

  const botaoCancelar = document.createElement("button");

  botaoCancelar.type = "button";
  botaoCancelar.textContent = "Cancelar";

  Object.assign(botaoCancelar.style, {
    background: "#eee",
    color: "#333",
    border: "none",
    borderRadius: "9px",
    padding: "12px",
    fontWeight: "bold",
    cursor: "pointer"
  });

  botaoCancelar.addEventListener("click", () => {
    fundo.remove();

    if (imagemTemporaria) {
      URL.revokeObjectURL(imagemTemporaria);
    }
  });

  formulario.appendChild(botaoCancelar);

  // SALVAR ALTERAÇÕES NO SUPABASE

  formulario.addEventListener("submit", async evento => {

    evento.preventDefault();

    const nome = campoNome.value.trim();
    const descricao = campoDescricao.value.trim();
    const categoria = campoCategoria.value.trim();
    const preco = Number(campoPreco.value);

    if (!nome || !categoria || !Number.isFinite(preco) || preco <= 0) {
      mensagem.style.color = "#c62828";
      mensagem.textContent =
        "Confira o nome, a categoria e o preço.";
      return;
    }

    botaoSalvar.disabled = true;
    botaoSalvar.textContent = "Salvando...";
    mensagem.textContent = "";

    try {

      let imagemUrl = produto.imagem_url || "";

      const arquivo = campoImagem.files[0];

      // ENVIAR NOVA IMAGEM, SE HOUVER

      if (arquivo) {
        mensagem.textContent = "Enviando imagem...";

        imagemUrl = await enviarImagemLigfood(
          arquivo,
          "produtos"
        );
      }

      // ATUALIZAR PRODUTO EXISTENTE

      const { error } = await banco
        .from("produtos")
        .update({
          nome: nome,
          descricao: descricao,
          categoria: categoria,
          preco: preco,
          imagem_url: imagemUrl,
          ativo: campoAtivo.checked
        })
        .eq("id", produto.id);

      if (error) throw error;

      mensagem.style.color = "#168a45";
      mensagem.textContent = "Produto atualizado com sucesso!";

      if (imagemTemporaria) {
        URL.revokeObjectURL(imagemTemporaria);
      }

      fundo.remove();

      if (typeof informarMasterLigfood === "function") {
        informarMasterLigfood(
          "Produto atualizado com sucesso!"
        );
      }

      await carregarRestaurantesAdminLigfood();

      if (typeof carregarRestaurantes === "function") {
        await carregarRestaurantes();
      }

    } catch (erro) {

      console.error("Erro ao editar produto:", erro);

      mensagem.style.color = "#c62828";
      mensagem.textContent =
        "Não foi possível salvar. Verifique a conexão e as permissões.";

      botaoSalvar.disabled = false;
      botaoSalvar.textContent = "💾 SALVAR ALTERAÇÕES";
    }
  });

  painel.appendChild(formulario);
  fundo.appendChild(painel);
  document.body.appendChild(fundo);
}

/* =========================================================
   BLOCO 20.1 — FIM
   ========================================================= */

/* =========================================================
   BLOCO 20 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 21 — INDICADORES E DESEMPENHO DO MASTER
   INÍCIO
   ========================================================= */

async function atualizarIndicadoresMasterLigfood() {

  const banco = obterBancoLigfood();

  if (!banco) {
    console.error("Banco LIGFOOD não disponível.");
    return;
  }

  try {

    /* BUSCAR DADOS DO SUPABASE */

    const [
      resultadoPedidos,
      resultadoRestaurantes,
      resultadoProdutos,
      resultadoEntregadores
    ] = await Promise.all([

      banco
        .from("pedidos")
        .select("id,status,restaurante_id,subtotal,taxa_entrega,desconto,total"),

      banco
        .from("restaurantes")
        .select("id,nome,ativo"),

      banco
        .from("produtos")
        .select("id,ativo,restaurante_id"),

      banco
        .from("entregadores")
        .select("id,ativo,disponivel")
    ]);

    if (resultadoPedidos.error) {
      console.error("Erro ao buscar pedidos:", resultadoPedidos.error);
    }

    if (resultadoRestaurantes.error) {
      console.error("Erro ao buscar restaurantes:", resultadoRestaurantes.error);
    }

    if (resultadoProdutos.error) {
      console.error("Erro ao buscar produtos:", resultadoProdutos.error);
    }

    if (resultadoEntregadores.error) {
      console.error("Erro ao buscar entregadores para os indicadores:", resultadoEntregadores.error);
    }

    const pedidos = resultadoPedidos.data || [];
    const restaurantes = resultadoRestaurantes.data || [];
    const produtos = resultadoProdutos.data || [];
    const entregadores = resultadoEntregadores.error ? [] : (resultadoEntregadores.data || []);

    /* INDICADORES GERAIS */

    const pedidosPendentes = pedidos.filter(p =>
      ["pending", "received"].includes(p.status)
    ).length;

    const totalPedidos = pedidos.length;

    const restaurantesAtivos = restaurantes.filter(r =>
      r.ativo === true
    ).length;

    const produtosAtivos = produtos.filter(p =>
      p.ativo === true
    ).length;

    // PAINEL DE OPERAÇÃO: números reais do banco, sem estimativas.
    const pedidosEmAndamento = pedidos.filter(p =>
      ["pending", "received", "preparing", "ready", "out_for_delivery"].includes(String(p.status || "").toLowerCase())
    ).length;
    const pedidosEmRota = pedidos.filter(p =>
      String(p.status || "").toLowerCase() === "out_for_delivery"
    ).length;
    const pedidosCancelados = pedidos.filter(p =>
      String(p.status || "").toLowerCase() === "cancelled"
    ).length;
    const pedidosEntregues = pedidos.filter(p =>
      String(p.status || "").toLowerCase() === "delivered"
    );
    const totalFreteEntregue = pedidosEntregues.reduce((soma, p) =>
      soma + (Number(p.taxa_entrega) || 0), 0
    );
    const taxaCancelamento = pedidos.length
      ? (pedidosCancelados / pedidos.length) * 100
      : 0;
    const entregadoresAtivos = entregadores.filter(e => e.ativo === true);
    const entregadoresOnline = entregadoresAtivos.filter(e => e.disponivel === true).length;
    const entregadoresOffline = entregadoresAtivos.filter(e => e.disponivel !== true).length;

    let painelOperacao = document.getElementById("painel-operacao-master");
    if (!painelOperacao) {
      painelOperacao = document.createElement("section");
      painelOperacao.id = "painel-operacao-master";
      painelOperacao.style.cssText = "margin:0 0 20px;padding:16px;border:1px solid #dce9df;border-radius:16px;background:#fff;box-shadow:0 3px 12px rgba(0,0,0,.04);";
      const destinoOperacao = document.getElementById("master-area-visao-geral") || document.getElementById("master-menu-principal");
      if (destinoOperacao) destinoOperacao.prepend(painelOperacao);
    }

    if (painelOperacao) {
      painelOperacao.replaceChildren();
      const tituloOperacao = document.createElement("h2");
      tituloOperacao.textContent = "📊 Central de operação";
      tituloOperacao.style.cssText = "margin:0 0 5px;color:#145c32;font-size:21px;";
      const subtituloOperacao = document.createElement("p");
      subtituloOperacao.textContent = "Resumo acumulado de todos os pedidos cadastrados e da equipe ativa.";
      subtituloOperacao.style.cssText = "margin:0 0 14px;color:#647268;font-size:13px;line-height:1.4;";
      const gradeOperacao = document.createElement("div");
      gradeOperacao.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;";
      const criarIndicadorOperacao = (rotulo, valor, detalhe, cor) => {
        const cartao = document.createElement("div");
        cartao.style.cssText = "min-width:0;padding:13px;border:1px solid #e2ebe4;border-radius:12px;background:#f8fbf8;";
        const nome = document.createElement("span");
        nome.textContent = rotulo;
        nome.style.cssText = "display:block;color:#526158;font-size:12px;font-weight:700;line-height:1.35;";
        const numero = document.createElement("strong");
        numero.textContent = valor;
        numero.style.cssText = "display:block;margin:6px 0 3px;color:" + (cor || "#176b36") + ";font-size:24px;font-weight:900;overflow-wrap:anywhere;";
        const observacao = document.createElement("small");
        observacao.textContent = detalhe || "";
        observacao.style.cssText = "display:block;color:#66756b;font-size:11px;line-height:1.35;";
        cartao.append(nome, numero, observacao);
        gradeOperacao.appendChild(cartao);
      };
      criarIndicadorOperacao("📦 Pedidos em andamento", String(pedidosEmAndamento), "Aguardando, preparando, prontos e em rota.");
      criarIndicadorOperacao("🛵 Entregadores ONLINE", String(entregadoresOnline), "Inclui disponíveis e em atendimento.", "#168a45");
      criarIndicadorOperacao("⚫ Entregadores OFFLINE", String(entregadoresOffline), "Entregadores ativos sem disponibilidade.", "#667085");
      criarIndicadorOperacao("🚴 Pedidos em rota", String(pedidosEmRota), "Entregas que já saíram do restaurante.", "#2563eb");
      criarIndicadorOperacao("✅ Pedidos entregues", String(pedidosEntregues.length), "Total histórico confirmado como entregue.");
      criarIndicadorOperacao("❌ Cancelamentos", String(pedidosCancelados), taxaCancelamento.toFixed(1).replace(".", ",") + "% do total de pedidos.", "#b42318");
      criarIndicadorOperacao("💰 Frete de entregas concluídas", totalFreteEntregue.toLocaleString("pt-BR", {style:"currency",currency:"BRL"}), "Soma da taxa_entrega dos pedidos entregues.");
      const notaDados = document.createElement("p");
      notaDados.textContent = "Ocorrências e quilômetros por entrega ainda não são contabilizados: o banco atual não possui registro de ocorrências nem coordenadas de origem e destino. Não exibimos números estimados para evitar informações falsas.";
      notaDados.style.cssText = "margin:13px 0 0;padding:11px 12px;border-radius:10px;background:#fff8e8;color:#76521a;font-size:12px;line-height:1.5;";
      painelOperacao.append(tituloOperacao, subtituloOperacao, gradeOperacao, notaDados);
    }

    let painelIndicadores = document.getElementById(
      "indicadores-master-ligfood"
    );

    if (!painelIndicadores) {

      painelIndicadores = document.createElement("div");

      painelIndicadores.id = "indicadores-master-ligfood";
      painelIndicadores.className = "indicadores-master-ligfood";

      const destino =
        document.getElementById("master-menu-principal") ||
        document.getElementById("master-painel");

      if (destino) {
        destino.prepend(painelIndicadores);
      }

    }

    if (painelIndicadores) {

      painelIndicadores.innerHTML = `
        <div class="indicador-master">
          <span>📦 Pedidos pendentes</span>
          <strong>${pedidosPendentes}</strong>
        </div>

        <div class="indicador-master">
          <span>📊 Total de pedidos</span>
          <strong>${totalPedidos}</strong>
        </div>

        <div class="indicador-master">
          <span>🏪 Restaurantes ativos</span>
          <strong>${restaurantesAtivos}</strong>
        </div>

        <div class="indicador-master">
          <span>🍔 Produtos ativos</span>
          <strong>${produtosAtivos}</strong>
        </div>
      `;

    }

    /* RESUMO GERAL DE PRODUTOS */

    const totalProdutos = produtos.length;

    const produtosInativos = produtos.filter(p =>
      p.ativo !== true
    ).length;

    const restaurantesComProdutos = new Set(
      produtos
        .filter(p => p.restaurante_id != null)
        .map(p => String(p.restaurante_id))
    ).size;

    const atualizarNumero = (id, valor) => {

      const elemento = document.getElementById(id);

      if (elemento) {
        elemento.textContent = valor;
      }

    };

    atualizarNumero("total-produtos-master", totalProdutos);
    atualizarNumero("produtos-ativos-master", produtosAtivos);
    atualizarNumero("produtos-inativos-master", produtosInativos);

    atualizarNumero(
      "restaurantes-com-produtos-master",
      restaurantesComProdutos
    );

    /* DESEMPENHO DOS PEDIDOS */

    const recebidos = pedidos.filter(p =>
      ["pending", "received"].includes(p.status)
    ).length;

    const emPreparacao = pedidos.filter(p =>
      p.status === "preparing"
    ).length;

    const entregues = pedidos.filter(p =>
      p.status === "delivered"
    ).length;

    const cancelados = pedidos.filter(p =>
      p.status === "cancelled"
    ).length;

    atualizarNumero("desempenho-total", totalPedidos);
    atualizarNumero("desempenho-recebidos", recebidos);
    atualizarNumero("desempenho-preparacao", emPreparacao);
    atualizarNumero("desempenho-entregues", entregues);
    atualizarNumero("desempenho-cancelados", cancelados);

    /* PEDIDOS POR RESTAURANTE */

    const listaPorRestaurante = document.getElementById(
      "pedidosPorRestauranteMaster"
    );

    if (listaPorRestaurante) {

      listaPorRestaurante.replaceChildren();

      const quantidadePorRestaurante = {};

      pedidos.forEach(pedido => {

        if (pedido.restaurante_id == null) return;

        const idRestaurante = String(pedido.restaurante_id);

        quantidadePorRestaurante[idRestaurante] =
          (quantidadePorRestaurante[idRestaurante] || 0) + 1;

      });

      const grupos = Object.entries(quantidadePorRestaurante)
        .map(([id, quantidade]) => {

          const restaurante = restaurantes.find(r =>
            String(r.id) === id
          );

          return {
            nome: restaurante
              ? restaurante.nome
              : "Restaurante #" + id,
            quantidade
          };

        })
        .sort((a, b) => b.quantidade - a.quantidade);

      if (grupos.length === 0) {

        const mensagem = document.createElement("p");

        mensagem.textContent =
          "Ainda não existem pedidos registrados por restaurante.";

        listaPorRestaurante.appendChild(mensagem);

      } else {

        grupos.forEach(grupo => {

          const cartao = document.createElement("div");
          cartao.className = "pedido-restaurante-desempenho";

          const nome = document.createElement("span");
          nome.textContent = grupo.nome;

          const quantidade = document.createElement("strong");

          quantidade.textContent =
            grupo.quantidade +
            (grupo.quantidade === 1 ? " pedido" : " pedidos");

          cartao.appendChild(nome);
          cartao.appendChild(quantidade);

          listaPorRestaurante.appendChild(cartao);

        });

      }

    }

    /* ATUALIZAR PAINEL FINANCEIRO */

    await atualizarFinanceiroMasterLigfood();
    

  } catch (erro) {

    console.error(
      "Erro ao atualizar indicadores do LIGFOOD:",
      erro
    );

  }

}

/* =========================================================
   BLOCO 21 — FIM
   ========================================================= */


      

/* =========================================================
   BLOCO 21.1 — ATUALIZAÇÃO FINANCEIRA DO MASTER
   INÍCIO
   ========================================================= */

async function atualizarFinanceiroMasterLigfood() {

  const banco = obterBancoLigfood();

  if (!banco) return;

  try {

    // CONECTAR O FILTRO DE PERÍODO.
    const periodoSelect = document.getElementById(
      "periodoFinanceiro"
    );

    if (
      periodoSelect &&
      periodoSelect.dataset.eventoLigfood !== "1"
    ) {

      periodoSelect.addEventListener(
        "change",
        atualizarFinanceiroMasterLigfood
      );

      periodoSelect.dataset.eventoLigfood = "1";

    }

    // CONECTAR O SELETOR DO RELATÓRIO DETALHADO.
    const seletorRelatorio = document.getElementById(
      "filtroRestauranteFinanceiro"
    );

     
    // CONECTAR BOTÃO DE IMPRESSÃO DO RELATÓRIO.
    const botaoImprimirRelatorio = document.getElementById(
      "botaoImprimirRelatorioRestaurante"
    );

    if (
      botaoImprimirRelatorio &&
      botaoImprimirRelatorio.dataset.eventoLigfood !== "1"
    ) {

      botaoImprimirRelatorio.addEventListener(
        "click",
        () => {
          window.print();
        }
      );

      botaoImprimirRelatorio.dataset.eventoLigfood = "1";

    }


    if (
      seletorRelatorio &&
      seletorRelatorio.dataset.eventoLigfood !== "1"
    ) {

      seletorRelatorio.addEventListener(
        "change",
        atualizarFinanceiroMasterLigfood
      );

      seletorRelatorio.dataset.eventoLigfood = "1";

    }

    // GUARDAR RESTAURANTE SELECIONADO.
    const restauranteSelecionado = seletorRelatorio
      ? seletorRelatorio.value
      : "";

    // IDENTIFICAR O PERÍODO SELECIONADO.
    const periodo = periodoSelect
      ? periodoSelect.value
      : "todo";

    let dataInicio = null;

    // CALCULAR A DATA INICIAL DO PERÍODO.
    if (periodo !== "todo") {

      const inicio = new Date();

      inicio.setHours(0, 0, 0, 0);

      if (periodo === "7dias") {
        inicio.setDate(inicio.getDate() - 6);
      }

      if (periodo === "30dias") {
        inicio.setDate(inicio.getDate() - 29);
      }

      dataInicio = inicio.toISOString();

    }

    // BUSCAR PEDIDOS ENTREGUES.
    let consulta = banco
      .from("pedidos")
      .select(
        "id,restaurante_id,criado_em,subtotal,taxa_entrega,desconto,total"
      )
      .eq("status", "delivered")
      .order("criado_em", { ascending: false });

    // APLICAR FILTRO DE DATA.
    if (dataInicio) {
      consulta = consulta.gte("criado_em", dataInicio);
    }

    const { data, error } = await consulta;

    if (error) {

      console.error(
        "Erro ao buscar pedidos financeiros:",
        error
      );

      return;

    }

    const pedidosEntregues = data || [];

    // BUSCAR NOMES DOS RESTAURANTES.
    const {
      data: restaurantes,
      error: erroRestaurantes
    } = await banco
      .from("restaurantes")
.select("id,nome,imagem_url");

    if (erroRestaurantes) {

      console.error(
        "Erro ao buscar restaurantes:",
        erroRestaurantes
      );

    }

    // CRIAR MAPA DE RESTAURANTES.
    const mapaRestaurantes = {};

    (restaurantes || []).forEach(restaurante => {

      mapaRestaurantes[String(restaurante.id)] =
        restaurante.nome;

    });

    // =================================================
    // PREENCHER CABEÇALHO PROFISSIONAL DO PDF
    // INÍCIO
    // =================================================

    const restaurantePdf = (restaurantes || []).find(
      restaurante =>
        String(restaurante.id) === restauranteSelecionado
    );

    const nomePdf = document.getElementById(
      "relatorio-nome-restaurante"
    );

    const logoPdf = document.getElementById(
      "relatorio-logo-restaurante"
    );

    const periodoPdf = document.getElementById(
      "relatorio-periodo-pdf"
    );

    const emissaoPdf = document.getElementById(
      "relatorio-data-emissao"
    );

    // NOME DO RESTAURANTE.
    if (nomePdf) {

      nomePdf.textContent = restaurantePdf
        ? restaurantePdf.nome
        : "Demonstrativo Financeiro";

    }

    // LOGOTIPO DO RESTAURANTE.
    if (logoPdf) {

      logoPdf.onerror = () => {
        logoPdf.style.display = "none";
      };

      if (restaurantePdf && restaurantePdf.imagem_url) {

        logoPdf.src = restaurantePdf.imagem_url;
        logoPdf.style.display = "block";

      } else {

        logoPdf.removeAttribute("src");
        logoPdf.style.display = "none";

      }

    }

    // PERÍODO DO RELATÓRIO.
    if (periodoPdf) {

      const nomesPeriodos = {
        "hoje": "Hoje",
        "7dias": "Últimos 7 dias",
        "30dias": "Últimos 30 dias",
        "todo": "Todo o período"
      };

      periodoPdf.textContent =
        nomesPeriodos[periodo] || "Todo o período";

    }

    // DATA E HORA DE EMISSÃO.
    if (emissaoPdf) {

      emissaoPdf.textContent =
        new Date().toLocaleString("pt-BR");

    }


         // =================================================
    // GERAR CÓDIGO ÚNICO DO RELATÓRIO
    // INÍCIO
    // =================================================

    const codigoRelatorio = document.getElementById(
      "codigoRelatorioLigfood"
    );

    if (codigoRelatorio) {
      const agora = new Date();

      const dataCodigo =
        agora.getFullYear().toString() +
        String(agora.getMonth() + 1).padStart(2, "0") +
        String(agora.getDate()).padStart(2, "0");

      const horaCodigo =
        String(agora.getHours()).padStart(2, "0") +
        String(agora.getMinutes()).padStart(2, "0") +
        String(agora.getSeconds()).padStart(2, "0");

      codigoRelatorio.textContent =
        "LIG-" + dataCodigo + "-" + horaCodigo;
    }

    // =================================================
    // GERAR CÓDIGO ÚNICO DO RELATÓRIO
    // FIM
    // =================================================

    // =================================================
    // PREENCHER CABEÇALHO PROFISSIONAL DO PDF
    // FIM
    // =================================================

     

    // FORMATAR VALORES EM REAIS.
    const formatarReais = valor => {

      return Number(valor).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
      });

    };

    // PROTEGER TEXTOS INSERIDOS NA TABELA.
    const escaparHTML = valor => {

      return String(valor ?? "").replace(
        /[&<>"']/g,
        caractere => ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;"
        })[caractere]
      );

    };

    // FORMATAR DATA DO PEDIDO.
    const formatarData = data => {

      if (!data) return "Data não informada";

      const dataPedido = new Date(data);

      if (Number.isNaN(dataPedido.getTime())) {
        return "Data inválida";
      }

      return dataPedido.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });

    };

    // =================================================
    // PREENCHER SELETOR DE RESTAURANTES
    // INÍCIO
    // =================================================

    if (seletorRelatorio) {

      const listaRestaurantes = [...(restaurantes || [])];

      listaRestaurantes.sort((a, b) =>
        String(a.nome || "").localeCompare(
          String(b.nome || ""),
          "pt-BR"
        )
      );

      seletorRelatorio.innerHTML = `
        <option value="">
          Selecione um restaurante
        </option>
      `;

      listaRestaurantes.forEach(restaurante => {

        const opcao = document.createElement("option");

        opcao.value = String(restaurante.id);

        opcao.textContent = restaurante.nome;

        seletorRelatorio.appendChild(opcao);

      });

      // RESTAURAR A SELEÇÃO ANTERIOR.
      if (
        restauranteSelecionado &&
        listaRestaurantes.some(
          restaurante =>
            String(restaurante.id) === restauranteSelecionado
        )
      ) {

        seletorRelatorio.value = restauranteSelecionado;

      }

    }

    // =================================================
    // PREENCHER SELETOR DE RESTAURANTES
    // FIM
    // =================================================

    // INICIALIZAR INDICADORES GERAIS.
    let vendas = 0;
    let fretes = 0;
    let descontos = 0;
    let total = 0;
    let comissaoLigfood = 0;
    let valorRestaurantes = 0;

    // CRIAR AGRUPAMENTO FINANCEIRO POR RESTAURANTE.
    const resumosPorRestaurante = {};

    // LOCALIZAR A TABELA DO HISTÓRICO.
    const tabelaHistorico = document.getElementById(
      "listaHistoricoFinanceiro"
    );

    let linhasHistorico = "";

    // PROCESSAR OS PEDIDOS ENTREGUES.
    pedidosEntregues.forEach(pedido => {

      const subtotal = Number(pedido.subtotal) || 0;
      const frete = Number(pedido.taxa_entrega) || 0;
      const desconto = Number(pedido.desconto) || 0;
      const totalPedido = Number(pedido.total) || 0;

      // BASE DA COMISSÃO APÓS DESCONTOS.
      const baseComissao = Math.max(
        0,
        subtotal - desconto
      );

      // COMISSÃO DE 10%, ARREDONDADA POR PEDIDO.
      const comissao =
        Math.round(baseComissao * 10) / 100;

      // VALOR LÍQUIDO DOS PRODUTOS DO RESTAURANTE.
      const liquidoRestaurante =
        baseComissao - comissao;

      // SOMAR INDICADORES GERAIS.
      vendas += subtotal;
      fretes += frete;
      descontos += desconto;
      total += totalPedido;

      comissaoLigfood += comissao;
      valorRestaurantes += liquidoRestaurante;

      // IDENTIFICAR RESTAURANTE.
      const idRestaurante = String(
        pedido.restaurante_id ?? "sem-id"
      );

      const nomeRestaurante =
        mapaRestaurantes[idRestaurante] ||
        "Restaurante #" + idRestaurante;

      // CRIAR RESUMO DO RESTAURANTE SE NÃO EXISTIR.
      if (!resumosPorRestaurante[idRestaurante]) {

        resumosPorRestaurante[idRestaurante] = {
          nome: nomeRestaurante,
          pedidos: 0,
          vendas: 0,
          descontos: 0,
          comissao: 0,
          liquido: 0
        };

      }

      // ATUALIZAR RESUMO INDIVIDUAL.
      const resumo = resumosPorRestaurante[idRestaurante];

      resumo.pedidos += 1;
      resumo.vendas += subtotal;
      resumo.descontos += desconto;
      resumo.comissao += comissao;
      resumo.liquido += liquidoRestaurante;

      // MONTAR LINHA DO HISTÓRICO.
      linhasHistorico += `
        <tr>
          <td>${formatarData(pedido.criado_em)}</td>
          <td>${escaparHTML(nomeRestaurante)}</td>
          <td>${formatarReais(subtotal)}</td>
          <td>${formatarReais(desconto)}</td>
          <td>${formatarReais(comissao)}</td>
          <td>${formatarReais(liquidoRestaurante)}</td>
          <td>${formatarReais(totalPedido)}</td>
        </tr>
      `;

    });

    // ATUALIZAR INDICADORES FINANCEIROS.
    const atualizarValor = (id, valor) => {

      const elemento = document.getElementById(id);

      if (elemento) {
        elemento.textContent = formatarReais(valor);
      }

    };

    atualizarValor("financeiro-vendas", vendas);
    atualizarValor("financeiro-fretes", fretes);
    atualizarValor("financeiro-descontos", descontos);
    atualizarValor("financeiro-total", total);

    atualizarValor(
      "financeiro-comissao",
      comissaoLigfood
    );

    atualizarValor(
      "financeiro-restaurantes",
      valorRestaurantes
    );

    // ATUALIZAR HISTÓRICO FINANCEIRO.
    if (tabelaHistorico) {

      if (pedidosEntregues.length === 0) {

        tabelaHistorico.innerHTML = `
          <tr>
            <td colspan="7">
              Nenhuma venda entregue registrada neste período.
            </td>
          </tr>
        `;

      } else {

        tabelaHistorico.innerHTML = linhasHistorico;

      }

    }

    // ================================================
    // RESUMO FINANCEIRO POR RESTAURANTE
    // INÍCIO
    // ================================================

    const tabelaResumo = document.getElementById(
      "listaResumoRestaurantesFinanceiro"
    );

    if (tabelaResumo) {

      const listaResumos = Object.values(
        resumosPorRestaurante
      );

      listaResumos.sort((a, b) =>
        a.nome.localeCompare(b.nome, "pt-BR")
      );

      if (listaResumos.length === 0) {

        tabelaResumo.innerHTML = `
          <tr>
            <td colspan="6">
              Nenhum faturamento registrado neste período.
            </td>
          </tr>
        `;

      } else {

        tabelaResumo.innerHTML = listaResumos.map(resumo => {

          return `
            <tr>
              <td>${escaparHTML(resumo.nome)}</td>
              <td>${resumo.pedidos}</td>
              <td>${formatarReais(resumo.vendas)}</td>
              <td>${formatarReais(resumo.descontos)}</td>
              <td>${formatarReais(resumo.comissao)}</td>
              <td>${formatarReais(resumo.liquido)}</td>
            </tr>
          `;

        }).join("");

      }

    }

    // ================================================
    // RESUMO FINANCEIRO POR RESTAURANTE
    // FIM
    // ================================================



    // =================================================
    // RELATÓRIO DETALHADO POR RESTAURANTE
    // INÍCIO
    // =================================================

    const tabelaRelatorio = document.getElementById(
      "listaPedidosRelatorioRestaurante"
    );

    if (tabelaRelatorio) {

      const idSelecionado = seletorRelatorio
        ? seletorRelatorio.value
        : "";

      // LOCALIZAR OS INDICADORES.
      const indicadorPedidos = document.getElementById(
        "relatorio-total-pedidos"
      );

      const indicadorVendas = document.getElementById(
        "relatorio-total-vendas"
      );

      const indicadorDescontos = document.getElementById(
        "relatorio-total-descontos"
      );

      const indicadorComissao = document.getElementById(
        "relatorio-total-comissao"
      );

      const indicadorLiquido = document.getElementById(
        "relatorio-total-liquido"
      );

      // FUNÇÃO PARA ATUALIZAR OS INDICADORES.
      const atualizarIndicadoresRelatorio = (
        quantidade,
        vendas,
        descontos,
        comissao,
        liquido
      ) => {

        if (indicadorPedidos) {
          indicadorPedidos.textContent = quantidade;
        }

        if (indicadorVendas) {
          indicadorVendas.textContent = formatarReais(vendas);
        }

        if (indicadorDescontos) {
          indicadorDescontos.textContent = formatarReais(descontos);
        }

        if (indicadorComissao) {
          indicadorComissao.textContent = formatarReais(comissao);
        }

        if (indicadorLiquido) {
          indicadorLiquido.textContent = formatarReais(liquido);
        }

      };

      // SEM RESTAURANTE SELECIONADO.
      if (!idSelecionado) {

        atualizarIndicadoresRelatorio(0, 0, 0, 0, 0);

        tabelaRelatorio.innerHTML = `
          <tr>
            <td colspan="6">
              Selecione um restaurante para consultar.
            </td>
          </tr>
        `;

      } else {

        // FILTRAR PEDIDOS DO RESTAURANTE SELECIONADO.
        const pedidosRestaurante = pedidosEntregues.filter(
          pedido =>
            String(pedido.restaurante_id) === idSelecionado
        );

        // INICIALIZAR TOTAIS DO RESTAURANTE.
        let totalPedidosRelatorio = 0;
        let totalVendasRelatorio = 0;
        let totalDescontosRelatorio = 0;
        let totalComissaoRelatorio = 0;
        let totalLiquidoRelatorio = 0;

        // SOMAR OS VALORES DE CADA PEDIDO.
        pedidosRestaurante.forEach(pedido => {

          const subtotal = Number(pedido.subtotal) || 0;
          const desconto = Number(pedido.desconto) || 0;

          const baseComissao = Math.max(
            0,
            subtotal - desconto
          );

          const comissao =
            Math.round(baseComissao * 10) / 100;

          const liquidoRestaurante =
            baseComissao - comissao;

          totalPedidosRelatorio += 1;
          totalVendasRelatorio += subtotal;
          totalDescontosRelatorio += desconto;
          totalComissaoRelatorio += comissao;
          totalLiquidoRelatorio += liquidoRestaurante;

        });

        // ATUALIZAR OS CINCO INDICADORES.
        atualizarIndicadoresRelatorio(
          totalPedidosRelatorio,
          totalVendasRelatorio,
          totalDescontosRelatorio,
          totalComissaoRelatorio,
          totalLiquidoRelatorio
        );

        // EXIBIR MENSAGEM SE NÃO HOUVER PEDIDOS.
        if (pedidosRestaurante.length === 0) {

          tabelaRelatorio.innerHTML = `
            <tr>
              <td colspan="6">
                Nenhum pedido entregue deste restaurante no período selecionado.
              </td>
            </tr>
          `;

        } else {

          // MONTAR LINHAS DO RELATÓRIO DETALHADO.
          tabelaRelatorio.innerHTML = pedidosRestaurante.map(pedido => {

            const subtotal = Number(pedido.subtotal) || 0;
            const desconto = Number(pedido.desconto) || 0;

            const baseComissao = Math.max(
              0,
              subtotal - desconto
            );

            const comissao =
              Math.round(baseComissao * 10) / 100;

            const liquidoRestaurante =
              baseComissao - comissao;

            return `
              <tr>
                <td>${formatarData(pedido.criado_em)}</td>
                <td>#${escaparHTML(pedido.id)}</td>
                <td>${formatarReais(subtotal)}</td>
                <td>${formatarReais(desconto)}</td>
                <td>${formatarReais(comissao)}</td>
                <td>${formatarReais(liquidoRestaurante)}</td>
              </tr>
            `;

          }).join("");

        }

        // =================================================
        // SALVAR RELATÓRIO NO HISTÓRICO DO SUPABASE
        // INÍCIO
        // =================================================

        const botaoSalvarHistorico = document.getElementById(
          "botaoSalvarHistoricoRelatorio"
        );

        if (
          botaoSalvarHistorico &&
          botaoSalvarHistorico.dataset.eventoLigfood !== "1"
        ) {

          botaoSalvarHistorico.addEventListener("click", async () => {

            if (botaoSalvarHistorico.dataset.salvando === "1") {
              return;
            }

            if (!idSelecionado || !restaurantePdf || !codigoRelatorio) {
              alert("Selecione um restaurante antes de salvar.");
              return;
            }

            const codigoAtual = codigoRelatorio.textContent.trim();

            if (!codigoAtual) {
              alert("Não foi possível identificar o código do relatório.");
              return;
            }

            botaoSalvarHistorico.dataset.salvando = "1";
            botaoSalvarHistorico.disabled = true;
            botaoSalvarHistorico.textContent = "Salvando...";

            try {

              const dadosRelatorio = {
                total_pedidos: totalPedidosRelatorio,
                total_vendas: totalVendasRelatorio,
                total_descontos: totalDescontosRelatorio,
                total_comissao: totalComissaoRelatorio,
                total_liquido: totalLiquidoRelatorio,

                pedidos: pedidosRestaurante.map(pedido => {

                  const subtotal = Number(pedido.subtotal) || 0;
                  const desconto = Number(pedido.desconto) || 0;

                  const baseComissao = Math.max(
                    0,
                    subtotal - desconto
                  );

                  const comissao =
                    Math.round(baseComissao * 10) / 100;

                  return {
                    pedido_id: pedido.id,
                    data: pedido.criado_em,
                    produtos: subtotal,
                    desconto: desconto,
                    comissao: comissao,
                    liquido: baseComissao - comissao
                  };

                })
              };

              const { error: erroSalvar } = await banco
                .from("relatorios_financeiros")
                .insert({
                  codigo: codigoAtual,
                  restaurante_id: idSelecionado,
                  nome_restaurante: restaurantePdf.nome,
                  periodo: periodo,
                  dados_relatorio: dadosRelatorio
                });

              if (erroSalvar) {

                if (erroSalvar.code === "23505") {
                  alert("Este relatório já está salvo no histórico.");
                } else {
                  throw erroSalvar;
                }

              } else {

                alert("Relatório salvo no histórico com sucesso!");

              }

            } catch (erro) {

              console.error("Erro ao salvar relatório:", erro);

              alert(
                "Não foi possível salvar o relatório. Verifique sua conexão e as permissões do Supabase."
              );

            } finally {

              botaoSalvarHistorico.disabled = false;
              botaoSalvarHistorico.textContent = "💾 Salvar no histórico";
              botaoSalvarHistorico.dataset.salvando = "0";

            }

          });

          botaoSalvarHistorico.dataset.eventoLigfood = "1";

        }

        // =================================================
        // SALVAR RELATÓRIO NO HISTÓRICO DO SUPABASE
        // FIM
        // =================================================

      }

    }

    // =================================================
    // RELATÓRIO DETALHADO POR RESTAURANTE
    // FIM
    // =================================================


  } catch (erro) {

    console.error(
      "Erro no painel financeiro:",
      erro
    );

  }

}

/* =========================================================
   BLOCO 21.1 — FIM
   ========================================================= */




/* =========================================================
   BLOCO 21.2 — CARREGAR HISTÓRICO DE RELATÓRIOS
   INÍCIO
   ========================================================= */

async function carregarHistoricoRelatoriosLigfood() {

  const banco = obterBancoLigfood();

  if (!banco) return;

  const tabela = document.getElementById(
    "listaRelatoriosFinanceirosSalvos"
  );

  if (!tabela) return;

  tabela.innerHTML = `
    <tr>
      <td colspan="5">
        Carregando relatórios salvos...
      </td>
    </tr>
  `;

  try {

    const { data, error } = await banco
      .from("relatorios_financeiros")
      .select(
        "id,codigo,restaurante_id,nome_restaurante,periodo,data_emissao"
      )
      .order("data_emissao", { ascending: false });

    if (error) {
      throw error;
    }

    if (!data || data.length === 0) {

      tabela.innerHTML = `
        <tr>
          <td colspan="5">
            Nenhum relatório salvo ainda.
          </td>
        </tr>
      `;

      return;

    }

    const nomesPeriodos = {
      hoje: "Hoje",
      "7dias": "Últimos 7 dias",
      "30dias": "Últimos 30 dias",
      todo: "Todo o período"
    };

    tabela.innerHTML = data.map(relatorio => {

      const dataEmissao = relatorio.data_emissao
        ? new Date(relatorio.data_emissao).toLocaleString("pt-BR")
        : "Não informada";

      const nomeRestaurante =
        relatorio.nome_restaurante || "Restaurante";

      const periodo =
        nomesPeriodos[relatorio.periodo] ||
        relatorio.periodo ||
        "Não informado";

      return `
        <tr>
          <td>${String(relatorio.codigo || "").replace(/[&<>"']/g, "")}</td>
          <td>${String(nomeRestaurante).replace(/[&<>"']/g, "")}</td>
          <td>${String(periodo).replace(/[&<>"']/g, "")}</td>
          <td>${dataEmissao}</td>
          <td>
            <button
              type="button"
              onclick="abrirRelatorioSalvoLigfood(${Number(relatorio.id)})"
            >
              👁️ Consultar
            </button>
          </td>
        </tr>
      `;

    }).join("");

  } catch (erro) {

    console.error(
      "Erro ao carregar histórico de relatórios:",
      erro
    );

    tabela.innerHTML = `
      <tr>
        <td colspan="5">
          Não foi possível carregar o histórico.
        </td>
      </tr>
    `;

  }

}

/* =========================================================
   BLOCO 21.2 — FIM
   ========================================================= */





/* =========================================================
   BLOCO 21.3 — CONSULTAR E IMPRIMIR RELATÓRIO FINANCEIRO
   INÍCIO
   ========================================================= */

async function abrirRelatorioSalvoLigfood(id) {

  const banco = obterBancoLigfood();

  if (!banco) {
    alert("Não foi possível conectar ao banco de dados.");
    return;
  }

  try {

    const { data: relatorio, error } = await banco
      .from("relatorios_financeiros")
      .select("*")
      .eq("id", id)
      .single();

    if (error) throw error;

    if (!relatorio) {
      alert("Relatório não encontrado.");
      return;
    }

    const dados = relatorio.dados_relatorio || {};

    const escapar = (valor) =>
      String(valor ?? "").replace(/[&<>"']/g, caractere => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      })[caractere]);

    const reais = valor =>
      Number(valor || 0).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
      });

    const dataEmissao = relatorio.data_emissao
      ? new Date(relatorio.data_emissao).toLocaleString("pt-BR")
      : "Não informada";

    const nomesPeriodos = {
      hoje: "Hoje",
      "7dias": "Últimos 7 dias",
      "30dias": "Últimos 30 dias",
      todo: "Todo o período"
    };

    const periodo =
      nomesPeriodos[relatorio.periodo] ||
      relatorio.periodo ||
      "Não informado";

    const pedidos = Array.isArray(dados.pedidos)
      ? dados.pedidos
      : [];

    /* =====================================================
       LINHAS DOS PEDIDOS
       Cada coluna agora possui seu próprio espaço.
       ===================================================== */

    const linhasPedidos = pedidos.map(pedido => `
      <tr>
        <td class="coluna-pedido">
          ${escapar(pedido.pedido_id)}
        </td>

        <td class="coluna-data">
          ${escapar(pedido.data)}
        </td>

        <td class="coluna-produtos">
          ${escapar(pedido.produtos)}
        </td>

        <td class="coluna-valor">
          ${reais(pedido.desconto)}
        </td>

        <td class="coluna-valor">
          ${reais(pedido.comissao)}
        </td>

        <td class="coluna-valor">
          ${reais(pedido.liquido)}
        </td>
      </tr>
    `).join("");

    const antigo = document.getElementById(
      "modalRelatorioSalvoLigfood"
    );

    if (antigo) antigo.remove();

    const modal = document.createElement("div");

    modal.id = "modalRelatorioSalvoLigfood";

    modal.style.cssText = `
      position:fixed;
      inset:0;
      z-index:99999;
      background:rgba(0,0,0,0.75);
      padding:15px;
      overflow-y:auto;
      box-sizing:border-box;
    `;

    modal.innerHTML = `

      <style>

        /* ===============================================
           ALINHAMENTO DAS COLUNAS DO RELATÓRIO
           =============================================== */

        #modalRelatorioSalvoLigfood table {
          width:100%;
          min-width:650px;
          border-collapse:collapse;
          table-layout:fixed;
        }

        #modalRelatorioSalvoLigfood th,
        #modalRelatorioSalvoLigfood td {
          box-sizing:border-box;
          padding:9px 6px;
          vertical-align:middle;
          overflow-wrap:anywhere;
          word-break:normal;
        }

        /* Largura individual das colunas */

        #modalRelatorioSalvoLigfood th:nth-child(1),
        #modalRelatorioSalvoLigfood td:nth-child(1) {
          width:9%;
          text-align:center;
        }

        #modalRelatorioSalvoLigfood th:nth-child(2),
        #modalRelatorioSalvoLigfood td:nth-child(2) {
          width:17%;
          text-align:center;
          white-space:normal;
          overflow-wrap:anywhere;
          padding-left:10px;
          padding-right:10px;
        }

        #modalRelatorioSalvoLigfood th:nth-child(3),
        #modalRelatorioSalvoLigfood td:nth-child(3) {
          width:29%;
          text-align:left;
          padding-left:10px;
          padding-right:10px;
        }

        #modalRelatorioSalvoLigfood th:nth-child(4),
        #modalRelatorioSalvoLigfood td:nth-child(4),
        #modalRelatorioSalvoLigfood th:nth-child(5),
        #modalRelatorioSalvoLigfood td:nth-child(5),
        #modalRelatorioSalvoLigfood th:nth-child(6),
        #modalRelatorioSalvoLigfood td:nth-child(6) {
          width:15%;
          text-align:center;
        }

        #modalRelatorioSalvoLigfood tbody tr {
          border-bottom:1px solid #e2e8e2;
          break-inside:avoid;
        }

        @media print {

          body > *:not(#modalRelatorioSalvoLigfood) {
            display:none !important;
          }

          #modalRelatorioSalvoLigfood {
            position:static !important;
            inset:auto !important;
            width:100% !important;
            height:auto !important;
            overflow:visible !important;
            padding:0 !important;
            margin:0 !important;
            background:#ffffff !important;
          }

          #modalRelatorioSalvoLigfood .conteudo-relatorio {
            width:100% !important;
            max-width:none !important;
            margin:0 !important;
            padding:10px !important;
            border:0 !important;
            border-radius:0 !important;
            box-shadow:none !important;
          }

          #modalRelatorioSalvoLigfood .botoes-relatorio {
            display:none !important;
          }

          #modalRelatorioSalvoLigfood table {
            width:100% !important;
            min-width:0 !important;
            font-size:9px !important;
          }

          #modalRelatorioSalvoLigfood th,
          #modalRelatorioSalvoLigfood td {
            padding:5px 4px !important;
            overflow-wrap:anywhere !important;
          }

          #modalRelatorioSalvoLigfood tr {
            break-inside:avoid;
          }

          #modalRelatorioSalvoLigfood h2,
          #modalRelatorioSalvoLigfood h3 {
            break-after:avoid;
          }

        }

      </style>

      <div class="conteudo-relatorio" style="
        background:#ffffff;
        max-width:950px;
        margin:20px auto;
        padding:20px;
        border-radius:15px;
        box-sizing:border-box;
        color:#26352b;
      ">

        <div class="botoes-relatorio" style="
          display:flex;
          justify-content:flex-end;
          gap:10px;
          flex-wrap:wrap;
          margin-bottom:15px;
        ">

          <button
            type="button"
            onclick="imprimirRelatorioSalvoLigfood()"
            style="
              background:#168a45;
              color:white;
              border:0;
              padding:11px 16px;
              border-radius:8px;
              font-weight:bold;
            "
          >
            📄 Salvar em PDF / Imprimir
          </button>

          <button
            type="button"
            onclick="compartilharRelatorioPDFLigfood()"
            style="
              background:#075e36;
              color:white;
              border:0;
              padding:11px 16px;
              border-radius:8px;
              font-weight:bold;
            "
          >
            📲 Compartilhar PDF pelo WhatsApp
          </button>

          <button
            type="button"
            id="fecharModalRelatorioSalvo"
            style="
              background:#b3261e;
              color:white;
              border:0;
              padding:11px 16px;
              border-radius:8px;
              font-weight:bold;
            "
          >
            ✖ Fechar
          </button>

        </div>

        <div style="text-align:center;">

          <h2 style="color:#168a45;margin-bottom:5px;">
            LIGFOOD MARKETPLACE
          </h2>

          <h3 style="margin-top:5px;">
            RELATÓRIO FINANCEIRO
          </h3>

          <p style="color:#66756b;">
            Demonstrativo financeiro do restaurante
          </p>

        </div>

        <hr>

        <p><strong>Código:</strong>
          ${escapar(relatorio.codigo)}
        </p>

        <p><strong>Restaurante:</strong>
          ${escapar(relatorio.nome_restaurante)}
        </p>

        <p><strong>Período:</strong>
          ${escapar(periodo)}
        </p>

        <p><strong>Data de emissão:</strong>
          ${escapar(dataEmissao)}
        </p>

        <hr>

        <h3>Resumo financeiro</h3>

        <p>Pedidos: <strong>
          ${Number(dados.total_pedidos || 0)}
        </strong></p>

        <p>Vendas: <strong>
          ${reais(dados.total_vendas)}
        </strong></p>

        <p>Descontos: <strong>
          ${reais(dados.total_descontos)}
        </strong></p>

        <p>Comissão LIGFOOD: <strong>
          ${reais(dados.total_comissao)}
        </strong></p>

        <p style="font-size:19px;color:#168a45;">
          Valor líquido: <strong>
            ${reais(dados.total_liquido)}
          </strong>
        </p>

        <hr>

        <h3>Detalhamento dos pedidos</h3>

        <div style="
          width:100%;
          overflow-x:auto;
        ">

          <table>

            <thead>
              <tr style="
                background:#168a45;
                color:white;
              ">
                <th>Pedido</th>
                <th>Data</th>
                <th>Produtos</th>
                <th>Desconto</th>
                <th>Comissão</th>
                <th>Líquido</th>
              </tr>
            </thead>

            <tbody>
              ${linhasPedidos || `
                <tr>
                  <td colspan="6" style="padding:12px;">
                    Nenhum pedido detalhado neste relatório.
                  </td>
                </tr>
              `}
            </tbody>

          </table>

        </div>

        <hr>

        <p style="
          margin-top:20px;
          color:#66756b;
          font-size:12px;
          text-align:center;
        ">
          Relatório histórico — dados originais salvos no LIGFOOD.
        </p>

        <p style="
          color:#66756b;
          font-size:11px;
          text-align:center;
        ">
          Documento emitido pelo sistema LIGFOOD Marketplace.
        </p>

      </div>
    `;

    document.body.appendChild(modal);

    document.getElementById(
      "fecharModalRelatorioSalvo"
    ).onclick = () => modal.remove();

    modal.addEventListener("click", evento => {
      if (evento.target === modal) {
        modal.remove();
      }
    });

  } catch (erro) {

    console.error(
      "Erro ao consultar relatório salvo:",
      erro
    );

    alert("Não foi possível abrir o relatório salvo.");

  }

}

/* =========================================================
   BLOCO 21.3 — FIM
   ========================================================= */
























/* =========================================================
   BLOCO 21.4 — PDF PROFISSIONAL LIGFOOD
   INÍCIO
   ========================================================= */

function imprimirRelatorioSalvoLigfood() {

  const conteudo = document.querySelector(
    "#modalRelatorioSalvoLigfood .conteudo-relatorio"
  );

  if (!conteudo) {
    alert("Não foi possível localizar o relatório.");
    return;
  }

  const janela = window.open("", "_blank");

  if (!janela) {
    alert(
      "O navegador bloqueou a página de impressão. " +
      "Permita a abertura de janelas para o site LIGFOOD."
    );
    return;
  }

  /* COPIAR O RELATÓRIO ORIGINAL */
  const copia = conteudo.cloneNode(true);

  /* REMOVER BOTÕES */
  const botoes = copia.querySelector(".botoes-relatorio");

  if (botoes) botoes.remove();

  /* REMOVER ESTILOS ANTIGOS */
  copia.querySelectorAll("style").forEach(estilo => {
    estilo.remove();
  });

  /* ORGANIZAR O RESUMO FINANCEIRO */
  const titulos = Array.from(copia.querySelectorAll("h3"));

  const tituloResumo = titulos.find(titulo =>
    titulo.textContent.includes("Resumo financeiro")
  );

  if (tituloResumo) {

    const resumo = document.createElement("div");

    resumo.className = "resumo-financeiro-pdf";

    let elemento = tituloResumo.nextElementSibling;

    while (elemento && elemento.tagName !== "HR" &&
           !elemento.matches("h3")) {

      const proximo = elemento.nextElementSibling;

      resumo.appendChild(elemento);

      elemento = proximo;
    }

    tituloResumo.after(resumo);

  }

  /* IDENTIFICAÇÃO INSTITUCIONAL */
  const cabecalho = document.createElement("div");

  cabecalho.className = "cabecalho-pdf";

  cabecalho.innerHTML = `
    <div class="marca-pdf">
      <div class="marca-simbolo">L</div>
      <div>
        <strong>LIGFOOD</strong>
        <span>MARKETPLACE</span>
      </div>
    </div>

    <div class="tipo-documento-pdf">
      <strong>DEMONSTRATIVO FINANCEIRO</strong>
      <span>Documento de controle e acompanhamento financeiro</span>
    </div>
  `;

  copia.insertBefore(cabecalho, copia.firstChild);

  /* RODAPÉ INSTITUCIONAL */
  const rodape = document.createElement("div");

  rodape.className = "rodape-profissional-pdf";

  rodape.innerHTML = `
    <div>
      <strong>LIGFOOD MARKETPLACE</strong>
      <span>Gestão de pedidos e demonstrativos financeiros</span>
    </div>

    <div class="rodape-direita-pdf">
      Documento emitido eletronicamente pelo sistema LIGFOOD.
      <br>
      Identificação visual de emissão — não constitui assinatura digital certificada.
    </div>
  `;

  copia.appendChild(rodape);

  /* DOCUMENTO PARA IMPRESSÃO */
  const documento = `
    <!DOCTYPE html>
    <html lang="pt-BR">

    <head>

      <meta charset="UTF-8">

      <meta
        name="viewport"
        content="width=device-width, initial-scale=1"
      >

      <title>Relatório Financeiro LIGFOOD</title>

      <style>

        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          padding: 22px;
          background: #ffffff;
          color: #26352b;
          font-family: Arial, sans-serif;
          font-size: 12px;
        }

        .conteudo-relatorio {
          max-width: 1100px;
          margin: auto;
          padding: 22px;
          background: #ffffff;
        }

        .cabecalho-pdf {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          padding: 18px 20px;
          margin-bottom: 22px;
          background: #096b35;
          color: #ffffff;
          border-radius: 10px;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        .marca-pdf {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .marca-simbolo {
          width: 43px;
          height: 43px;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 2px solid #ffffff;
          border-radius: 50%;
          font-size: 25px;
          font-weight: bold;
        }

        .marca-pdf strong {
          display: block;
          font-size: 23px;
          letter-spacing: 1px;
        }

        .marca-pdf span,
        .tipo-documento-pdf span {
          display: block;
          font-size: 9px;
          margin-top: 4px;
        }

        .tipo-documento-pdf {
          text-align: right;
        }

        .tipo-documento-pdf strong {
          font-size: 13px;
        }

        h2 {
          color: #168a45;
          font-size: 20px;
          margin-bottom: 5px;
        }

        h3 {
          color: #096b35;
          font-size: 15px;
          padding-bottom: 7px;
          border-bottom: 2px solid #dcebe0;
          margin-top: 20px;
        }

        p {
          line-height: 1.5;
          margin: 9px 0;
        }

        hr {
          border: 0;
          border-top: 1px solid #dcebe0;
          margin: 18px 0;
        }

        .resumo-financeiro-pdf {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 9px;
          margin: 12px 0 20px;
        }

        .resumo-financeiro-pdf p {
          margin: 0;
          padding: 12px;
          background: #f1f7f2;
          border: 1px solid #dcebe0;
          border-radius: 7px;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        .resumo-financeiro-pdf p:last-child {
          grid-column: 1 / -1;
          background: #e4f3e8;
          color: #096b35;
          font-size: 16px;
          border: 1px solid #b8ddc2;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          font-size: 9px;
          margin-top: 12px;
        }

        thead {
          display: table-header-group;
        }

        th {
          padding: 9px 5px;
          background: #168a45 !important;
          color: #ffffff !important;
          border: 1px solid #168a45;
          overflow-wrap: anywhere;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        td {
          padding: 8px 5px;
          border: 1px solid #dce5de;
          overflow-wrap: anywhere;
        }

        tbody tr:nth-child(even) {
          background: #f5f8f5;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        tr {
          break-inside: avoid;
        }

        .rodape-profissional-pdf {
          display: flex;
          justify-content: space-between;
          gap: 15px;
          border-top: 2px solid #168a45;
          padding-top: 12px;
          margin-top: 25px;
          color: #66756b;
          font-size: 9px;
        }

        .rodape-profissional-pdf strong,
        .rodape-profissional-pdf span {
          display: block;
          margin-bottom: 4px;
        }

        .rodape-direita-pdf {
          text-align: right;
        }

        @page {
          size: A4 landscape;
          margin: 12mm;
        }

        @media print {

          body {
            padding: 0;
          }

          .conteudo-relatorio {
            max-width: none;
            padding: 0;
          }

        }

      </style>

    </head>

    <body>

      ${copia.outerHTML}

    </body>

    </html>
  `;

  /* ABRIR O DOCUMENTO */
  janela.document.open();
  janela.document.write(documento);
  janela.document.close();

  /* AGUARDAR O DOCUMENTO ESTAR PRONTO */
  janela.onload = function() {

    janela.focus();

    janela.print();

  };

}

/* =========================================================
   BLOCO 21.4 — FIM
   ========================================================= */


















/* =========================================================
   BLOCO 21.5 — GERAR E COMPARTILHAR PDF PELO WHATSAPP
   INÍCIO
   ========================================================= */

/* CARREGAR BIBLIOTECA GRATUITA DE PDF */

function carregarBibliotecaPDFLigfood() {

  return new Promise((resolve, reject) => {

    if (typeof window.html2pdf === "function") {
      resolve();
      return;
    }

    const scriptExistente = document.querySelector(
      'script[data-ligfood-pdf="true"]'
    );

    if (scriptExistente) {

      scriptExistente.addEventListener(
        "load",
        () => {
          if (typeof window.html2pdf === "function") {
            resolve();
          } else {
            reject(new Error("Biblioteca PDF não carregada."));
          }
        },
        { once: true }
      );

      scriptExistente.addEventListener(
        "error",
        () => reject(new Error("Falha ao carregar biblioteca PDF.")),
        { once: true }
      );

      return;
    }

    const script = document.createElement("script");

    script.src =
      "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";

    script.async = true;
    script.dataset.ligfoodPdf = "true";

    script.onload = () => {

      if (typeof window.html2pdf === "function") {
        resolve();
      } else {
        reject(new Error("Biblioteca PDF indisponível."));
      }

    };

    script.onerror = () => {
      reject(new Error("Não foi possível carregar a biblioteca PDF."));
    };

    document.head.appendChild(script);

  });

}


/* FUNÇÃO PRINCIPAL DE COMPARTILHAMENTO */

async function compartilharRelatorioPDFLigfood() {

  const modal = document.getElementById(
    "modalRelatorioSalvoLigfood"
  );

  if (!modal) {
    alert("Abra primeiro um relatório financeiro.");
    return;
  }

  const conteudo = modal.querySelector(
    ".conteudo-relatorio"
  );

  if (!conteudo) {
    alert("Não foi possível localizar o relatório.");
    return;
  }

  const botao = Array.from(
    modal.querySelectorAll(".botoes-relatorio button")
  ).find(item =>
    item.textContent.includes("Compartilhar PDF")
  );

  if (botao && botao.disabled) return;

  const textoOriginal = botao
    ? botao.textContent
    : "";

  let areaTemporaria = null;

  try {

    if (botao) {
      botao.disabled = true;
      botao.textContent = "⏳ Preparando PDF...";
      botao.style.opacity = "0.7";
    }

    /* CARREGAR A BIBLIOTECA */

    await carregarBibliotecaPDFLigfood();

    /* COPIAR O RELATÓRIO ORIGINAL */

    const copia = conteudo.cloneNode(true);

    /* REMOVER BOTÕES */

    const botoes = copia.querySelector(
      ".botoes-relatorio"
    );

    if (botoes) {
      botoes.remove();
    }

    /* REMOVER ESTILOS ANTIGOS */

    copia.querySelectorAll("style").forEach(estilo => {
      estilo.remove();
    });

    /* IDENTIFICAR O CÓDIGO DO RELATÓRIO */

    const paragrafoCodigo = Array.from(
      copia.querySelectorAll("p")
    ).find(p =>
      p.textContent.includes("Código:")
    );

    const codigo = paragrafoCodigo
      ? paragrafoCodigo.textContent
          .replace("Código:", "")
          .trim()
      : "RELATORIO";

    const codigoSeguro = codigo.replace(
      /[^a-zA-Z0-9_-]/g,
      "_"
    );

    const nomeArquivo =
      "LIGFOOD_Relatorio_" + codigoSeguro + ".pdf";


    /* CABEÇALHO PROFISSIONAL */

    const cabecalho = document.createElement("div");

    cabecalho.className = "cabecalho-pdf";

    cabecalho.innerHTML = `
      <div class="marca-pdf">
        <div class="marca-simbolo">L</div>

        <div class="marca-texto-pdf">
          <strong>LIGFOOD</strong>
          <span>MARKETPLACE</span>
        </div>
      </div>

      <div class="tipo-documento-pdf">
        <strong>DEMONSTRATIVO FINANCEIRO</strong>
        <span>Relatório oficial de acompanhamento financeiro</span>
      </div>
    `;

    copia.insertBefore(cabecalho, copia.firstChild);


    /* RODAPÉ PROFISSIONAL */

    const rodape = document.createElement("div");

    rodape.className = "rodape-profissional-pdf";

    rodape.innerHTML = `
      <div class="rodape-esquerda-pdf">
        <strong>LIGFOOD MARKETPLACE</strong>
        <span>Gestão de pedidos e demonstrativos financeiros</span>
      </div>

      <div class="rodape-direita-pdf">
        Documento emitido eletronicamente pelo sistema LIGFOOD.
        <br>
        Documento de controle financeiro.
      </div>
    `;

    copia.appendChild(rodape);


    /* ESTILIZAÇÃO E AJUSTE DE LARGURA */

    const estilos = document.createElement("style");

    estilos.textContent = `

      * {
        box-sizing: border-box !important;
      }

      .conteudo-relatorio {
        width: 980px !important;
        min-width: 980px !important;
        max-width: 980px !important;
        padding: 28px 30px 24px !important;
        margin: 0 !important;
        background: #ffffff !important;
        color: #26352b !important;
        font-family: Arial, sans-serif !important;
        font-size: 13px !important;
        line-height: 1.5 !important;
        overflow: visible !important;
      }

      /* CABEÇALHO */

      .cabecalho-pdf {
        width: 100%;
        min-height: 90px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 25px;
        padding: 20px 25px;
        margin: 0 0 30px 0 !important;
        background: #096b35;
        color: #ffffff;
        border-radius: 10px;
      }

      .marca-pdf {
        display: flex;
        align-items: center;
        gap: 14px;
        flex-shrink: 0;
      }

      .marca-simbolo {
        width: 46px;
        height: 46px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 2px solid #ffffff;
        border-radius: 50%;
        font-size: 26px;
        font-weight: bold;
        flex-shrink: 0;
      }

      .marca-texto-pdf strong {
        display: block;
        font-size: 25px;
        line-height: 1.2;
        letter-spacing: 1px;
        color: #ffffff;
      }

      .marca-texto-pdf span {
        display: block;
        font-size: 10px;
        margin-top: 5px;
        color: #ffffff;
      }

      .tipo-documento-pdf {
        text-align: right;
        flex: 1;
        min-width: 0;
      }

      .tipo-documento-pdf strong {
        display: block;
        font-size: 14px;
        line-height: 1.4;
        color: #ffffff;
      }

      .tipo-documento-pdf span {
        display: block;
        font-size: 10px;
        line-height: 1.4;
        margin-top: 6px;
        color: #ffffff;
      }

      /* TÍTULOS E INFORMAÇÕES */

      .conteudo-relatorio h2 {
        color: #168a45 !important;
        font-size: 21px !important;
        line-height: 1.4 !important;
        margin: 12px 0 !important;
        padding: 0 !important;
        overflow-wrap: anywhere !important;
      }

      .conteudo-relatorio h3 {
        color: #096b35 !important;
        font-size: 15px !important;
        line-height: 1.5 !important;
        border-bottom: 2px solid #dcebe0 !important;
        padding: 0 0 9px !important;
        margin: 25px 0 15px !important;
        display: block !important;
        clear: both;
      }

      .conteudo-relatorio p {
        display: block !important;
        position: relative !important;
        line-height: 1.6 !important;
        margin: 10px 0 !important;
        padding: 3px 4px !important;
        overflow: visible !important;
        overflow-wrap: anywhere !important;
      }

      .conteudo-relatorio hr {
        display: block !important;
        height: 0 !important;
        border: 0 !important;
        border-top: 1px solid #dcebe0 !important;
        margin: 20px 0 !important;
      }

      /* TABELA DE PEDIDOS */

      .conteudo-relatorio table {
        width: 100% !important;
        min-width: 0 !important;
        border-collapse: collapse !important;
        table-layout: fixed !important;
        font-size: 10px !important;
        margin: 15px 0 20px !important;
      }

      .conteudo-relatorio thead {
        display: table-header-group;
      }

      .conteudo-relatorio th {
        background: #168a45 !important;
        color: #ffffff !important;
        padding: 10px 7px !important;
        border: 1px solid #168a45 !important;
        line-height: 1.4 !important;
        overflow-wrap: anywhere !important;
      }

      .conteudo-relatorio td {
        padding: 9px 7px !important;
        border: 1px solid #dce5de !important;
        line-height: 1.4 !important;
        overflow-wrap: anywhere !important;
        vertical-align: middle !important;
      }

      .conteudo-relatorio tbody tr:nth-child(even) {
        background: #f5f8f5 !important;
      }

      .conteudo-relatorio tr {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }

      /* RODAPÉ */

      .rodape-profissional-pdf {
        width: 100%;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 25px;
        border-top: 2px solid #168a45;
        padding: 14px 0 12px;
        margin: 28px 0 5px !important;
        color: #66756b;
        font-size: 10px;
        line-height: 1.5;
        break-inside: avoid;
        page-break-inside: avoid;
      }

      .rodape-esquerda-pdf,
      .rodape-direita-pdf {
        flex: 1;
        min-width: 0;
      }

      .rodape-direita-pdf {
        text-align: right;
      }

      .rodape-profissional-pdf strong,
      .rodape-profissional-pdf span {
        display: block;
        margin-bottom: 5px;
      }

    `;

    copia.prepend(estilos);


    /* ÁREA TEMPORÁRIA */

    areaTemporaria = document.createElement("div");

    areaTemporaria.style.cssText = `
      position: fixed;
      left: -15000px;
      top: 0;
      width: 980px;
      background: #ffffff;
      z-index: -1;
      overflow: visible;
    `;

    areaTemporaria.appendChild(copia);

    document.body.appendChild(areaTemporaria);


    /* CONFIGURAÇÃO DO PDF */

    const opcoes = {

      margin: [10, 12, 16, 12],

      filename: nomeArquivo,

      image: {
        type: "jpeg",
        quality: 0.98
      },

      html2canvas: {
        scale: 2,
        width: 980,
        windowWidth: 980,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        scrollX: 0,
        scrollY: 0
      },

      jsPDF: {
        unit: "mm",
        format: "a4",
        orientation: "landscape",
        compress: true
      },

      pagebreak: {
        mode: ["css", "legacy"],
        avoid: [
          "tr",
          "h3",
          ".rodape-profissional-pdf"
        ]
      }

    };


    /* GERAR ARQUIVO PDF */

    const pdfBlob = await window.html2pdf()
      .set(opcoes)
      .from(copia)
      .outputPdf("blob");

    if (!pdfBlob || pdfBlob.size === 0) {
      throw new Error("O arquivo PDF ficou vazio.");
    }


    /* CRIAR ARQUIVO PDF */

    const arquivo = new File(
      [pdfBlob],
      nomeArquivo,
      {
        type: "application/pdf"
      }
    );


    /* COMPARTILHAR PELO ANDROID */

    if (
      navigator.share &&
      (
        !navigator.canShare ||
        navigator.canShare({ files: [arquivo] })
      )
    ) {

      await navigator.share({

        files: [arquivo],

        title: "Relatório Financeiro LIGFOOD",

        text:
          "Segue o relatório financeiro do LIGFOOD em PDF."

      });

    } else {

      /* ALTERNATIVA: BAIXAR O PDF */

      const url = URL.createObjectURL(pdfBlob);

      const link = document.createElement("a");

      link.href = url;
      link.download = nomeArquivo;

      document.body.appendChild(link);

      link.click();

      link.remove();

      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 3000);

      alert(
        "O celular ou navegador não oferece compartilhamento de arquivos PDF diretamente.\n\n" +
        "O relatório foi preparado para download. " +
        "Abra o WhatsApp, escolha o contato e anexe o PDF pela opção Documento."
      );

    }

  } catch (erro) {

    if (erro.name === "AbortError") {
      return;
    }

    console.error(
      "Erro ao gerar ou compartilhar PDF LIGFOOD:",
      erro
    );

    alert(
      "Não foi possível gerar ou compartilhar o PDF.\n\n" +
      "Verifique sua conexão com a internet e tente novamente."
    );

  } finally {

    /* LIMPAR DOCUMENTO TEMPORÁRIO */

    if (areaTemporaria) {
      areaTemporaria.remove();
    }

    /* RESTAURAR BOTÃO */

    if (botao) {
      botao.disabled = false;
      botao.textContent = textoOriginal;
      botao.style.opacity = "1";
    }

  }

}

/* =========================================================
   BLOCO 21.5 — FIM
   ========================================================= */
































/* =========================================================
   BLOCO 21.6 — NOTIFICAÇÕES PUSH DO MASTER
   INÍCIO
   ========================================================= */

const CHAVE_PUBLICA_PUSH_LIGFOOD = "BIEBOspF-LJTSGL2Yhi8rm8CDhIr-CJVHSG6EaP0QI9hO88fY8KUBh7Dosp_riKwvtKTI89iAydfP2zdiWueGgQ";

function chaveVapidParaBytesLigfood(chave) {
  const padding = "=".repeat((4 - chave.length % 4) % 4);
  const base64 = (chave + padding).replace(/-/g, "+").replace(/_/g, "/");
  const binario = atob(base64);
  return Uint8Array.from(binario, caractere => caractere.charCodeAt(0));
}

async function registrarServiceWorkerLigfood() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("Este navegador não oferece suporte a notificações push.");
  }
  if (!window.isSecureContext) {
    throw new Error("As notificações exigem uma conexão HTTPS.");
  }
  return await navigator.serviceWorker.register("./service-worker.js", { scope: "./" });
}

function atualizarEstadoPushLigfood(mensagem, erro = false) {
  const estado = document.getElementById("estado-notificacoes-push");
  if (!estado) return;
  estado.textContent = mensagem;
  estado.style.color = erro ? "#b42318" : "#168a45";
}

async function atualizarBotaoPushLigfood() {
  const botao = document.getElementById("master-ativar-notificacoes");
  if (!botao) return;

  if (!("Notification" in window) || !("PushManager" in window)) {
    botao.disabled = true;
    atualizarEstadoPushLigfood("Este navegador não oferece suporte a notificações push.", true);
    return;
  }
  if (Notification.permission === "denied") {
    botao.disabled = true;
    atualizarEstadoPushLigfood("As notificações estão bloqueadas nas configurações do Chrome. Autorize o site nas permissões do navegador.", true);
    return;
  }

  try {
    const registro = await registrarServiceWorkerLigfood();
    const inscricao = await registro.pushManager.getSubscription();
    if (inscricao && Notification.permission === "granted") {
      botao.textContent = "✅ Notificações ativadas";
      atualizarEstadoPushLigfood("Este celular está cadastrado para receber avisos de novos pedidos.");
    } else {
      botao.textContent = "🔔 Ativar notificações no celular";
      atualizarEstadoPushLigfood("Ative as notificações para receber avisos de novos pedidos com a tela bloqueada.");
    }
  } catch (erro) {
    console.error("Erro ao preparar notificações push:", erro);
    atualizarEstadoPushLigfood(erro.message || "Não foi possível preparar as notificações.", true);
  }
}

async function ativarNotificacoesPushLigfood() {
  const banco = obterBancoLigfood();
  const botao = document.getElementById("master-ativar-notificacoes");
  if (!banco || !botao) return;

  const textoOriginal = botao.textContent;
  botao.disabled = true;
  botao.textContent = "⏳ Preparando...";

  try {
    const { data: sessaoDados, error: erroSessao } = await banco.auth.getSession();
    if (erroSessao) throw erroSessao;
    const usuario = sessaoDados?.session?.user;
    if (!usuario || !(await verificarMasterLigfood(usuario))) {
      throw new Error("Entre primeiro na sua conta Master para cadastrar este celular.");
    }

    const registro = await registrarServiceWorkerLigfood();
    let permissao = Notification.permission;
    if (permissao === "default") permissao = await Notification.requestPermission();
    if (permissao !== "granted") {
      throw new Error("Permissão de notificações não concedida. Autorize as notificações do LIGFOOD no Chrome.");
    }

    let inscricao = await registro.pushManager.getSubscription();
    if (!inscricao) {
      inscricao = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: chaveVapidParaBytesLigfood(CHAVE_PUBLICA_PUSH_LIGFOOD)
      });
    }

    const { error: erroSalvar } = await banco
      .from("push_subscriptions")
      .upsert({
        user_id: usuario.id,
        endpoint: inscricao.endpoint,
        subscription: inscricao.toJSON(),
        user_agent: navigator.userAgent,
        updated_at: new Date().toISOString()
      }, { onConflict: "endpoint" });

    if (erroSalvar) throw erroSalvar;

    botao.textContent = "✅ Notificações ativadas";
    atualizarEstadoPushLigfood("Celular cadastrado! O LIGFOOD poderá enviar avisos de novos pedidos para este dispositivo.");
  } catch (erro) {
    console.error("Erro ao ativar notificações push:", erro);
    atualizarEstadoPushLigfood(erro.message || "Não foi possível ativar as notificações.", true);
    botao.textContent = textoOriginal;
  } finally {
    botao.disabled = false;
  }
}

function iniciarNotificacoesPushLigfood() {
  const botao = document.getElementById("master-ativar-notificacoes");
  if (botao && botao.dataset.pushConfigurado !== "sim") {
    botao.dataset.pushConfigurado = "sim";
    botao.addEventListener("click", ativarNotificacoesPushLigfood);
  }

  if ("serviceWorker" in navigator && window.isSecureContext) {
    registrarServiceWorkerLigfood()
      .then(() => atualizarBotaoPushLigfood())
      .catch(erro => {
        console.error("Não foi possível registrar o Service Worker:", erro);
        atualizarEstadoPushLigfood("Não foi possível preparar o serviço de notificações.", true);
      });
  }
}

/* =========================================================
   BLOCO 21.6 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 22 — INICIAR PAINEL MASTER
   INÍCIO
   ========================================================= */


/* =========================================================
   LIGFOOD — GESTÃO DE TAXAS POR BAIRRO (MASTER)
   ========================================================= */
let taxasBairroMasterLigfoodIniciado = false;

async function carregarTaxasBairroMasterLigfood() {
  const banco = obterBancoLigfood();
  const lista = document.getElementById("ligfood-lista-taxas-bairro");
  if (!banco || !lista) return;

  lista.textContent = "Carregando bairros...";
  const { data, error } = await banco
    .from("ligfood_taxas_entrega_bairro")
    .select("id,restaurante_id,bairro,taxa,valor_entregador,ativo")
    .order("restaurante_id", { ascending: true })
    .order("bairro", { ascending: true });

  if (error) {
    lista.textContent = "Não foi possível carregar: " + error.message;
    return;
  }
  lista.innerHTML = "";
  if (!data?.length) {
    lista.textContent = "Nenhum bairro cadastrado.";
    return;
  }

  data.forEach(registro => {
    const linha = document.createElement("div");
    linha.style.cssText = "display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:8px;align-items:center;padding:10px;border-bottom:1px solid #e4ece6;";
    const info = document.createElement("div");
    info.innerHTML = "<strong></strong><small style='display:block;color:#64756a'></small>";
    info.querySelector("strong").textContent = registro.bairro;
    info.querySelector("small").textContent = "Restaurante #" + registro.restaurante_id + (registro.ativo ? " · Ativo" : " · Inativo");
    const cliente = document.createElement("div");
    cliente.innerHTML = "<small style='display:block;color:#64756a'>Cliente paga</small><strong></strong>";
    cliente.querySelector("strong").textContent = dinheiroLigfood(registro.taxa);
    const entregador = document.createElement("div");
    entregador.innerHTML = "<small style='display:block;color:#64756a'>Entregador recebe</small><strong></strong>";
    entregador.querySelector("strong").textContent = registro.valor_entregador == null ? "Não configurado" : dinheiroLigfood(registro.valor_entregador);
    const editar = document.createElement("button");
    editar.type = "button";
    editar.textContent = "Editar";
    editar.style.cssText = "border:0;border-radius:9px;padding:10px 12px;background:#eaf5ed;color:#176b39;font-weight:800;";
    editar.addEventListener("click", () => {
      document.getElementById("ligfood-taxa-id").value = registro.id;
      document.getElementById("ligfood-taxa-restaurante").value = registro.restaurante_id;
      document.getElementById("ligfood-taxa-bairro").value = registro.bairro;
      document.getElementById("ligfood-taxa-cliente").value = Number(registro.taxa).toFixed(2);
      document.getElementById("ligfood-taxa-entregador").value = registro.valor_entregador == null ? "" : Number(registro.valor_entregador).toFixed(2);
      document.getElementById("ligfood-taxa-ativo").checked = registro.ativo;
      document.getElementById("ligfood-taxa-salvar").textContent = "Salvar alterações";
      document.getElementById("ligfood-taxas-bairro").scrollIntoView({behavior:"smooth",block:"center"});
    });
    linha.append(info, cliente, entregador, editar);
    lista.appendChild(linha);
  });
}

function iniciarTaxasBairroMasterLigfood() {
  if (taxasBairroMasterLigfoodIniciado) {
    carregarTaxasBairroMasterLigfood();
    return;
  }
  const painel = document.getElementById("master-painel");
  if (!painel) return;
  taxasBairroMasterLigfoodIniciado = true;

  const secao = document.createElement("section");
  secao.id = "ligfood-taxas-bairro";
  secao.style.cssText = "margin:24px 0;padding:18px;border:1px solid #dce8df;border-radius:16px;background:#fff;";
  secao.innerHTML = `
    <h3>📍 Entrega por bairro</h3>
    <p style="color:#52665a;line-height:1.5">Defina separadamente quanto o cliente paga e quanto o entregador recebe. O valor do entregador será gravado no pedido no momento da compra.</p>
    <input type="hidden" id="ligfood-taxa-id">
    <label style="display:block;margin:9px 0 4px;font-weight:700">Restaurante</label>
    <select id="ligfood-taxa-restaurante" style="width:100%;padding:12px;border:1px solid #ccd9cf;border-radius:9px;background:#fff">
      <option value="">Carregando restaurantes...</option>
    </select>
    <label style="display:block;margin:9px 0 4px;font-weight:700">Nome do bairro</label>
    <input id="ligfood-taxa-bairro" type="text" placeholder="Ex.: Ponte Alta" style="width:100%;padding:12px;border:1px solid #ccd9cf;border-radius:9px">
    <label style="display:block;margin:9px 0 4px;font-weight:700">Valor cobrado do cliente (R$)</label>
    <input id="ligfood-taxa-cliente" type="number" min="0" step="0.01" placeholder="4.90" style="width:100%;padding:12px;border:1px solid #ccd9cf;border-radius:9px">
    <label style="display:block;margin:9px 0 4px;font-weight:700">Valor pago ao entregador (R$)</label>
    <input id="ligfood-taxa-entregador" type="number" min="0" step="0.01" placeholder="7.90" style="width:100%;padding:12px;border:1px solid #ccd9cf;border-radius:9px">
    <label style="display:flex;align-items:center;gap:8px;margin:12px 0"><input id="ligfood-taxa-ativo" type="checkbox" checked> Bairro disponível para pedidos</label>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="ligfood-taxa-salvar" type="button" style="border:0;border-radius:10px;padding:13px 16px;background:#168a45;color:#fff;font-weight:850">Cadastrar bairro</button>
      <button id="ligfood-taxa-limpar" type="button" style="border:1px solid #d5e2d8;border-radius:10px;padding:13px 16px;background:#fff;color:#365342;font-weight:800">Limpar</button>
    </div>
    <p id="ligfood-taxa-msg" role="status" style="font-size:13px"></p>
    <h4>Bairros cadastrados</h4>
    <div id="ligfood-lista-taxas-bairro"></div>
  `;
  painel.appendChild(secao);

  // MAPA DE COBERTURA: o Master desenha os limites e associa cada polígono
  // a uma tarifa já cadastrada. Nenhuma área é criada automaticamente.
  const secaoMapa = document.createElement("section");
  secaoMapa.id = "ligfood-mapa-areas-entrega";
  secaoMapa.style.cssText = "margin:18px 0;padding:18px;border:1px solid #dce8df;border-radius:16px;background:#fff;";
  secaoMapa.innerHTML = `
    <h3>🗺️ Áreas de entrega pelo mapa</h3>
    <p style="color:#52665a;line-height:1.5">Selecione um restaurante e depois um bairro dele. Desenhe e salve um polígono por bairro, separadamente. As áreas antigas continuam preservadas. Este mapa organiza os bairros; a disponibilidade do pedido continua sendo decidida pela rota real de motocicleta e pelo limite configurado pelo Master.</p>
    <label for="ligfood-area-restaurante" style="display:block;margin:9px 0 4px;font-weight:700">Restaurante</label>
    <select id="ligfood-area-restaurante" style="width:100%;padding:12px;border:1px solid #ccd9cf;border-radius:9px"><option value="">Carregando restaurantes...</option></select>
    <label for="ligfood-area-taxa" style="display:block;margin:9px 0 4px;font-weight:700">Bairro / tarifa deste restaurante</label>
    <select id="ligfood-area-taxa" style="width:100%;padding:12px;border:1px solid #ccd9cf;border-radius:9px"><option value="">Selecione primeiro o restaurante</option></select>
    <label for="ligfood-area-nome" style="display:block;margin:9px 0 4px;font-weight:700">Nome da área</label>
    <input id="ligfood-area-nome" type="text" maxlength="120" placeholder="Ex.: Área Inocoop" style="width:100%;padding:12px;border:1px solid #ccd9cf;border-radius:9px">
    <div id="ligfood-area-mapa" style="height:360px;margin-top:12px;border:1px solid #ccd9cf;border-radius:12px;overflow:hidden;background:#eef4ef"></div>
    <p style="font-size:13px;color:#52665a">Use o botão de desenho do mapa para marcar os pontos e fechar o polígono. Não desenhe áreas sobrepostas.</p>
    <section id="ligfood-area-ruas-bonsucesso" style="margin-top:14px;padding:14px;border:1px solid #dce8df;border-radius:12px;background:#f8fbf8">
      <h4 style="margin:0 0 6px;color:#075329">Ruas cadastradas — Bonsucesso (área 19)</h4>
      <p style="margin:0 0 10px;color:#52665a;font-size:13px">Consulta do cadastro do Master. Os nomes permanecem pendentes de conferência geográfica; esta lista não ativa a área para entregas.</p>
      <p id="ligfood-area-ruas-msg" role="status" style="font-size:13px;color:#52665a">Carregando ruas...</p>
      <div id="ligfood-area-ruas-lista"></div>
      <label style="display:flex;align-items:center;gap:8px;margin:12px 0 6px;font-size:14px;font-weight:700;color:#075329">
        <input id="ligfood-area-enderecos-visiveis" type="checkbox">
        Mostrar os endereços numerados de Bonsucesso no mapa
      </label>
      <p id="ligfood-area-enderecos-msg" role="status" style="font-size:13px;color:#52665a;margin:4px 0">232 endereços cadastrados. Marque acima para exibir os pontos. A área continua INATIVA.</p>
    </section>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button type="button" id="ligfood-area-apagar-desenho" style="border:1px solid #b42318;border-radius:10px;padding:13px 16px;background:#fff;color:#b42318;font-weight:850">Apagar desenho</button>
      <button type="button" id="ligfood-area-excluir-salva" style="border:1px solid #b42318;border-radius:10px;padding:13px 16px;background:#b42318;color:#fff;font-weight:850">Excluir área salva selecionada</button>
      <button type="button" id="ligfood-area-salvar" style="border:0;border-radius:10px;padding:13px 16px;background:#168a45;color:#fff;font-weight:850">Salvar área desenhada</button>
    </div>
    <p id="ligfood-area-msg" role="status" style="font-size:13px"></p>
  `;
  painel.appendChild(secaoMapa);

  (async function iniciarMapaAreasMaster() {
    const msg = document.getElementById("ligfood-area-msg");
    const select = document.getElementById("ligfood-area-taxa");
    const selectRestaurante = document.getElementById("ligfood-area-restaurante");
    const carregarScript = (src) => new Promise((resolve,reject) => {
      const existente = Array.from(document.scripts).find(x => x.src === src);
      if (existente) { if (existente.dataset.loaded === "1") resolve(); else { existente.addEventListener("load",resolve,{once:true}); existente.addEventListener("error",reject,{once:true}); } return; }
      const el = document.createElement("script"); el.src=src; el.onload=()=>{el.dataset.loaded="1";resolve();}; el.onerror=reject; document.head.appendChild(el);
    });
    const carregarCss = (href) => {
      if (document.querySelector('link[href="'+href+'"]')) return;
      const el=document.createElement("link");el.rel="stylesheet";el.href=href;document.head.appendChild(el);
    };
    try {
      const banco = obterBancoLigfood();
      const [{data:restaurantes,error:erroRestaurantes},{data:tarifas,error}] = await Promise.all([
        banco.from("restaurantes").select("id,nome").eq("ativo",true).is("arquivado_em",null).order("nome"),
        banco.from("ligfood_taxas_entrega_bairro").select("id,restaurante_id,bairro,taxa").eq("ativo",true).order("bairro")
      ]);
      if(erroRestaurantes) throw erroRestaurantes;
      if(error) throw error;
      selectRestaurante.innerHTML='<option value="">Selecione o restaurante</option>';
      (restaurantes||[]).forEach(r=>{
        const op=document.createElement("option");op.value=r.id;op.textContent=r.nome+" (#"+r.id+")";
        selectRestaurante.appendChild(op);
      });
      function atualizarTarifasDoRestaurante(){
        const restauranteId=Number(selectRestaurante.value);
        select.innerHTML='<option value="">Selecione o bairro</option>';
        (tarifas||[]).filter(t=>t.restaurante_id===restauranteId).forEach(t=>{
          const op=document.createElement("option");op.value=t.id;
          op.textContent=t.bairro+" — "+dinheiroLigfood(t.taxa);
          op.dataset.bairro=t.bairro;
          select.appendChild(op);
        });
        document.getElementById("ligfood-area-nome").value="";
        msg.style.color="#52665a";
        msg.textContent=restauranteId?"Escolha um bairro e desenhe somente o contorno desse bairro. Cada salvamento cria uma área independente.":"Selecione o restaurante para carregar seus bairros.";
      }
      selectRestaurante.addEventListener("change",atualizarTarifasDoRestaurante);
      select.addEventListener("change",()=>{
        const opcao=select.options[select.selectedIndex];
        if(opcao&&opcao.dataset.bairro) document.getElementById("ligfood-area-nome").value=opcao.dataset.bairro;
      });
      carregarCss("https://unpkg.com/leaflet@1.9.4/dist/leaflet.css");
      carregarCss("https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.css");
      await carregarScript("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js");
      await carregarScript("https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.js");
      async function carregarRuasBonsucessoMaster(){
        const lista=document.getElementById("ligfood-area-ruas-lista");
        const aviso=document.getElementById("ligfood-area-ruas-msg");
        try{
          const {data,error}=await banco.rpc("ligfood_master_listar_ruas_area",{p_area_id:19});
          if(error) throw error;
          const ruas=Array.isArray(data)?data:[];
          lista.replaceChildren();
          if(!ruas.length){aviso.textContent="Nenhuma rua cadastrada para esta área.";return;}
          const ul=document.createElement("ul");
          ul.style.cssText="margin:0;padding-left:20px;columns:2;column-gap:24px";
          ruas.forEach(rua=>{
            const li=document.createElement("li");
            li.style.cssText="break-inside:avoid;margin:0 0 6px;color:#294b35;font-size:13px";
            li.textContent=rua.nome_original+" — "+String(rua.situacao||"PENDENTE_CONFERENCIA_GEOGRAFICA").replaceAll("_"," ").toLowerCase();
            ul.appendChild(li);
          });
          lista.appendChild(ul);
          aviso.textContent=ruas.length+" rua(s) cadastrada(s). Bonsucesso continua INATIVO.";
        }catch(e){
          aviso.style.color="#b42318";
          aviso.textContent="Não foi possível carregar as ruas: "+(e.message||"erro de consulta");
        }
      }
      carregarRuasBonsucessoMaster();
      const mapa=L.map("ligfood-area-mapa").setView([-23.405,-46.405],12);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(mapa);
      // Endereços numerados de Bonsucesso: camada opcional e somente visual.
      // Não altera a camada de áreas ativas nem habilita a área 19.
      const camadaEnderecosBonsucesso=L.layerGroup();
      const controleEnderecos=document.getElementById("ligfood-area-enderecos-visiveis");
      const avisoEnderecos=document.getElementById("ligfood-area-enderecos-msg");
      let enderecosBonsucessoCarregados=false;
      let carregandoEnderecosBonsucesso=false;
      function textoSeguroEndereco(valor){
        return String(valor||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
      }
      async function carregarEnderecosBonsucessoMaster(){
        if(enderecosBonsucessoCarregados||carregandoEnderecosBonsucesso)return;
        carregandoEnderecosBonsucesso=true;
        avisoEnderecos.textContent="Carregando endereços cadastrados...";
        try{
          const {data,error}=await banco.rpc("ligfood_master_listar_enderecos_area",{p_area_id:19});
          if(error)throw error;
          const enderecos=Array.isArray(data)?data:[];
          enderecos.forEach(endereco=>{
            const lat=Number(endereco.latitude),lon=Number(endereco.longitude);
            if(!Number.isFinite(lat)||!Number.isFinite(lon))return;
            const marcador=L.circleMarker([lat,lon],{
              radius:5,color:"#075329",weight:1.5,fillColor:"#ff9f1c",fillOpacity:0.95
            });
            const enderecoTexto=[endereco.rua,endereco.numero].filter(Boolean).join(", ");
            const detalhes=[endereco.complemento,endereco.cep,endereco.cidade].filter(Boolean).join(" • ");
            marcador.bindPopup("<strong>"+textoSeguroEndereco(enderecoTexto)+"</strong>"+(detalhes?"<br>"+textoSeguroEndereco(detalhes):""));
            marcador.addTo(camadaEnderecosBonsucesso);
          });
          enderecosBonsucessoCarregados=true;
          avisoEnderecos.textContent=enderecos.length+" endereços carregados para visualização. Bonsucesso continua INATIVO; os pontos não liberam entregas.";
          if(controleEnderecos.checked)camadaEnderecosBonsucesso.addTo(mapa);
        }catch(e){
          avisoEnderecos.style.color="#b42318";
          avisoEnderecos.textContent="Não foi possível carregar os endereços: "+(e.message||"erro de consulta");
          controleEnderecos.checked=false;
        }finally{carregandoEnderecosBonsucesso=false;}
      }
      controleEnderecos.addEventListener("change",()=>{
        if(controleEnderecos.checked){
          carregarEnderecosBonsucessoMaster();
          if(enderecosBonsucessoCarregados)camadaEnderecosBonsucesso.addTo(mapa);
        }else{
          mapa.removeLayer(camadaEnderecosBonsucesso);
        }
      });
      const areasSalvas=L.featureGroup().addTo(mapa);
      const desenhos=new L.FeatureGroup().addTo(mapa);
      const coresAreas=["#168a45","#ff9f1c","#2878c8","#8b5cf6","#d94848"];
      let areaSalvaSelecionadaId=null;
      async function carregarAreasSalvas(ajustarMapa=true){
        msg.style.color="#52665a";msg.textContent="Carregando áreas já cadastradas...";
        const {data,error}=await banco.rpc("ligfood_master_listar_areas_entrega");
        if(error) throw error;
        areasSalvas.clearLayers();
        const areasAtivas=(data||[]).filter(area=>area.ativo===true || Number(area.id)===19);
        areasAtivas.forEach((area,indice)=>{
          if(!area.geojson) return;
          const camada=L.geoJSON(area.geojson,{
            style:{color:coresAreas[indice%coresAreas.length],weight:3,opacity:0.95,fillOpacity:area.ativo?0.18:0.06,dashArray:area.ativo?null:"6 5"}
          });
          camada.eachLayer(layer=>{
            layer.bindTooltip(String(area.nome_area||area.bairro||"Área")+(area.ativo?"":" (inativa)"));
            layer.bindPopup("<strong>"+String(area.nome_area||"Área").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))+"</strong><br>"+String(area.bairro||"").replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]))+"<br>Restaurante #"+area.restaurante_id+"<br>Tarifa cliente: "+dinheiroLigfood(area.taxa)+"<br>Status: "+(area.ativo?"Ativa":"Inativa")+"<br><small>Toque no contorno para selecionar esta área para exclusão.</small>");
            layer.on("click",()=>{
              areaSalvaSelecionadaId=Number(area.id);
              msg.style.color="#b42318";
              msg.textContent="Área selecionada: "+String(area.nome_area||area.bairro||"Área")+" (ID "+area.id+"). Para remover, use “Excluir área salva selecionada”.";
            });
          });
          camada.addTo(areasSalvas);
        });
        const total=areasAtivas.length;
        msg.style.color="#168a45";
        msg.textContent=total?total+" área(s) salva(s) exibida(s) no mapa.":"Nenhuma área salva encontrada.";
        if(ajustarMapa&&areasSalvas.getLayers().length){
          const limites=areasSalvas.getBounds();
          if(limites.isValid()) mapa.fitBounds(limites,{padding:[22,22],maxZoom:14});
        }
      }
      mapa.addControl(new L.Control.Draw({draw:{polygon:{allowIntersection:false,showArea:true},rectangle:false,polyline:false,circle:false,circlemarker:false,marker:false},edit:{featureGroup:desenhos,remove:true}}));
      mapa.on(L.Draw.Event.CREATED,e=>{
        desenhos.clearLayers();
        desenhos.addLayer(e.layer);
        msg.style.color="#52665a";
        msg.textContent="Desenho criado. Você pode apagar o desenho ou salvar a área.";
      });
      document.getElementById("ligfood-area-apagar-desenho").addEventListener("click",()=>{
        desenhos.clearLayers();
        msg.style.color="#168a45";
        msg.textContent="Desenho apagado. As áreas já salvas foram preservadas.";
      });
      document.getElementById("ligfood-area-excluir-salva").addEventListener("click",async()=>{
        if(!areaSalvaSelecionadaId){
          msg.style.color="#b42318";
          msg.textContent="Toque primeiro no contorno da área salva que deseja excluir.";
          return;
        }
        const alvo=areaSalvaSelecionadaId;
        if(!window.confirm("Confirma excluir somente a área selecionada (ID "+alvo+")? Esta ação não pode ser desfeita."))return;
        const botao=document.getElementById("ligfood-area-excluir-salva");
        botao.disabled=true;
        msg.style.color="#52665a";
        msg.textContent="Excluindo a área selecionada...";
        try{
          const {data,error}=await banco.rpc("ligfood_master_excluir_area_entrega",{p_id:alvo});
          if(error)throw error;
          if(!data||data.ok!==true)throw new Error("O banco não confirmou a exclusão.");
          areaSalvaSelecionadaId=null;
          await carregarAreasSalvas(false);
          msg.style.color="#168a45";
          msg.textContent="✓ Área ID "+alvo+" excluída. As demais áreas foram preservadas.";
        }catch(e){
          msg.style.color="#b42318";
          msg.textContent="Não foi possível excluir a área: "+(e.message||"erro");
        }finally{botao.disabled=false;}
      });
      mapa.on(L.Draw.Event.DELETED,()=>{
        msg.style.color="#168a45";
        msg.textContent="Desenho removido. As áreas já salvas foram preservadas.";
      });
      try{await carregarAreasSalvas(true);}catch(e){msg.style.color="#b42318";msg.textContent="Não foi possível carregar as áreas salvas: "+(e.message||"erro");}
      document.getElementById("ligfood-area-salvar").addEventListener("click",async()=>{
        const taxaId=Number(select.value),nome=document.getElementById("ligfood-area-nome").value.trim();
        const layer=desenhos.getLayers()[0];
        if(!taxaId||!nome||!layer){msg.style.color="#b42318";msg.textContent="Selecione a tarifa, informe o nome e desenhe a área no mapa.";return;}
        const geo=layer.toGeoJSON().geometry;
        if(geo.type!=="Polygon"){msg.style.color="#b42318";msg.textContent="O desenho precisa ser uma área fechada.";return;}
        const botao=document.getElementById("ligfood-area-salvar");botao.disabled=true;msg.textContent="Validando e salvando área...";
        try{
          const {data,error}=await banco.rpc("ligfood_master_salvar_area_entrega",{p_taxa_id:taxaId,p_nome_area:nome,p_geojson:geo});
          if(error) throw error;
          desenhos.clearLayers();document.getElementById("ligfood-area-nome").value="";
          await carregarAreasSalvas(true);
          msg.style.color="#168a45";msg.textContent="✓ Área salva e carregada novamente no mapa.";
        }catch(e){msg.style.color="#b42318";msg.textContent=e.message||"Não foi possível salvar ou recarregar a área.";}
        finally{botao.disabled=false;}
      });
      setTimeout(()=>mapa.invalidateSize(),250);
    }catch(e){msg.style.color="#b42318";msg.textContent="Não foi possível preparar o mapa: "+(e.message||"erro");}
  })();

  (async function carregarRestaurantesTaxasMaster() {
    const select = document.getElementById("ligfood-taxa-restaurante");
    const { data, error } = await obterBancoLigfood()
      .from("restaurantes").select("id,nome").eq("ativo", true).is("arquivado_em", null).order("nome");
    if (error) {
      select.innerHTML = '<option value="">Não foi possível carregar</option>';
      document.getElementById("ligfood-taxa-msg").textContent = error.message;
      return;
    }
    select.innerHTML = '<option value="">Selecione o restaurante</option>';
    (data || []).forEach(restaurante => {
      const op = document.createElement("option");
      op.value = restaurante.id;
      op.textContent = restaurante.nome + " (#" + restaurante.id + ")";
      select.appendChild(op);
    });
  })();

  const limpar = () => {
    ["ligfood-taxa-id","ligfood-taxa-restaurante","ligfood-taxa-bairro","ligfood-taxa-cliente","ligfood-taxa-entregador"].forEach(id => document.getElementById(id).value = "");
    document.getElementById("ligfood-taxa-ativo").checked = true;
    document.getElementById("ligfood-taxa-salvar").textContent = "Cadastrar bairro";
  };
  document.getElementById("ligfood-taxa-limpar").addEventListener("click", limpar);
  document.getElementById("ligfood-taxa-salvar").addEventListener("click", async () => {
    const banco = obterBancoLigfood();
    const id = document.getElementById("ligfood-taxa-id").value;
    const restauranteId = Number(document.getElementById("ligfood-taxa-restaurante").value);
    const bairro = document.getElementById("ligfood-taxa-bairro").value.trim();
    const taxa = Number(document.getElementById("ligfood-taxa-cliente").value);
    const valorEntregador = Number(document.getElementById("ligfood-taxa-entregador").value);
    const ativo = document.getElementById("ligfood-taxa-ativo").checked;
    const msg = document.getElementById("ligfood-taxa-msg");
    if (!restauranteId || !bairro || !Number.isFinite(taxa) || taxa < 0 ||
        document.getElementById("ligfood-taxa-entregador").value === "" ||
        !Number.isFinite(valorEntregador) || valorEntregador < 0) {
      msg.style.color = "#b42318";
      msg.textContent = "Preencha restaurante, bairro e os dois valores com números válidos.";
      return;
    }
    const registro = { restaurante_id:restauranteId, bairro, taxa, valor_entregador:valorEntregador, ativo };
    const botao = document.getElementById("ligfood-taxa-salvar");
    botao.disabled = true;
    msg.textContent = "Salvando...";
    try {
      const resposta = id
        ? await banco.from("ligfood_taxas_entrega_bairro").update(registro).eq("id",Number(id))
        : await banco.from("ligfood_taxas_entrega_bairro").insert(registro);
      if (resposta.error) throw resposta.error;
      msg.style.color = "#168a45";
      msg.textContent = "✓ Tarifa salva. Pedidos novos usarão os valores atualizados; pedidos antigos permanecem iguais.";
      limpar();
      await carregarTaxasBairroMasterLigfood();
    } catch (erro) {
      msg.style.color = "#b42318";
      msg.textContent = erro.message || "Não foi possível salvar a tarifa.";
    } finally {
      botao.disabled = false;
    }
  });
  carregarTaxasBairroMasterLigfood();
}


let eventosCentralOcorrenciasMasterLigfood = false;

function rotuloTipoOcorrenciaMasterLigfood(tipo) {
  const tipos = {
    cliente_nao_atende: "Cliente não atende",
    endereco_incorreto: "Endereço incorreto",
    restaurante_atrasado: "Restaurante atrasado",
    problema_pedido: "Problema com o pedido",
    problema_veiculo: "Problema com o veículo",
    acidente_emergencia: "Acidente / emergência",
    outro: "Outro problema"
  };
  return tipos[tipo] || "Ocorrência";
}

function rotuloStatusOcorrenciaMasterLigfood(status) {
  const estados = {
    aberta: "Aberta",
    em_analise: "Em análise",
    resolvida: "Resolvida",
    cancelada: "Cancelada"
  };
  return estados[status] || status || "—";
}

async function carregarOcorrenciasMasterLigfood() {
  const banco = obterBancoLigfood();
  const lista = document.getElementById("master-ocorrencias-lista");
  const mensagem = document.getElementById("master-ocorrencias-mensagem");
  if (!banco || !lista) return;

  lista.textContent = "Carregando ocorrências...";
  if (mensagem) mensagem.textContent = "";

  try {
    const { data, error } = await banco
      .from("ocorrencias_entregador")
      .select("id,entregador_id,pedido_id,tipo,descricao,status,resposta_master,criado_em,atualizado_em")
      .order("criado_em", { ascending: false })
      .limit(100);

    if (error) throw error;
    lista.replaceChildren();

    if (!data || !data.length) {
      const vazio = document.createElement("p");
      vazio.textContent = "Ainda não há ocorrências registradas.";
      lista.appendChild(vazio);
      return;
    }

    data.forEach(ocorrencia => {
      const cartao = document.createElement("article");
      cartao.style.cssText = "margin:12px 0;padding:15px;border:1px solid #dce8df;border-radius:12px;background:#fff;";
      
      const titulo = document.createElement("h4");
      titulo.style.cssText = "margin:0 0 8px;color:#176b39;";
      titulo.textContent = rotuloTipoOcorrenciaMasterLigfood(ocorrencia.tipo) + " • #" + ocorrencia.id;
      
      const meta = document.createElement("p");
      meta.style.cssText = "margin:4px 0;color:#52645a;font-size:13px;";
      const dataCriacao = ocorrencia.criado_em ? new Date(ocorrencia.criado_em).toLocaleString("pt-BR") : "Data não informada";
      meta.textContent = "Entregador ID: " + ocorrencia.entregador_id +
        (ocorrencia.pedido_id ? " • Pedido #" + ocorrencia.pedido_id : " • Sem pedido relacionado") +
        " • " + dataCriacao;

      const descricao = document.createElement("p");
      descricao.style.cssText = "margin:10px 0;white-space:pre-wrap;overflow-wrap:anywhere;";
      descricao.textContent = ocorrencia.descricao || "";

      const statusLabel = document.createElement("label");
      statusLabel.textContent = "Status da ocorrência";
      statusLabel.style.cssText = "display:block;margin:10px 0 5px;font-weight:700;";
      
      const status = document.createElement("select");
      status.style.cssText = "width:100%;max-width:360px;padding:10px;border:1px solid #cbd8ce;border-radius:8px;";
      [
        ["aberta","Aberta"],
        ["em_analise","Em análise"],
        ["resolvida","Resolvida"],
        ["cancelada","Cancelada"]
      ].forEach(([valor,texto]) => {
        const opcao = document.createElement("option");
        opcao.value = valor;
        opcao.textContent = texto;
        status.appendChild(opcao);
      });
      status.value = ocorrencia.status || "aberta";

      const respostaLabel = document.createElement("label");
      respostaLabel.textContent = "Resposta ao entregador";
      respostaLabel.style.cssText = "display:block;margin:12px 0 5px;font-weight:700;";
      
      const resposta = document.createElement("textarea");
      resposta.rows = 3;
      resposta.maxLength = 1200;
      resposta.placeholder = "Escreva uma orientação ou resposta para o entregador...";
      resposta.value = ocorrencia.resposta_master || "";
      resposta.style.cssText = "display:block;box-sizing:border-box;width:100%;padding:10px;border:1px solid #cbd8ce;border-radius:8px;resize:vertical;";

      const botao = document.createElement("button");
      botao.type = "button";
      botao.textContent = "Salvar atendimento";
      botao.style.cssText = "margin-top:10px;padding:11px 16px;border:0;border-radius:8px;background:#168a45;color:#fff;font-weight:700;";
      const retorno = document.createElement("p");
      retorno.setAttribute("role","status");
      retorno.style.cssText = "margin:8px 0 0;font-size:13px;";

      botao.addEventListener("click", async () => {
        botao.disabled = true;
        botao.textContent = "Salvando...";
        retorno.textContent = "";
        try {
          const novoStatus = status.value;
          const textoResposta = resposta.value.trim();
          const atualizacao = {
            status: novoStatus,
            resposta_master: textoResposta || null,
            atualizado_em: new Date().toISOString(),
            resolvido_em: novoStatus === "resolvida" ? new Date().toISOString() : null
          };
          const { error: erroAtualizacao } = await banco
            .from("ocorrencias_entregador")
            .update(atualizacao)
            .eq("id", ocorrencia.id);
          if (erroAtualizacao) throw erroAtualizacao;
          retorno.style.color = "#168a45";
          retorno.textContent = "✓ Atendimento salvo.";
          ocorrencia.status = novoStatus;
          ocorrencia.resposta_master = textoResposta;
        } catch (erro) {
          console.error("Erro ao atualizar ocorrência:", erro);
          retorno.style.color = "#b42318";
          retorno.textContent = erro.message || "Não foi possível salvar o atendimento.";
        } finally {
          botao.disabled = false;
          botao.textContent = "Salvar atendimento";
        }
      });

      cartao.append(titulo, meta, descricao, statusLabel, status, respostaLabel, resposta, botao, retorno);
      lista.appendChild(cartao);
    });
  } catch (erro) {
    console.error("Erro ao carregar ocorrências Master:", erro);
    lista.textContent = "Não foi possível carregar as ocorrências. Confira sua conexão e tente atualizar.";
    if (mensagem) mensagem.textContent = erro.message || "Acesso às ocorrências indisponível.";
  }
}

function iniciarCentralOcorrenciasMasterLigfood() {
  const botao = document.getElementById("master-ocorrencias-atualizar");
  if (botao && !eventosCentralOcorrenciasMasterLigfood) {
    eventosCentralOcorrenciasMasterLigfood = true;
    botao.addEventListener("click", carregarOcorrenciasMasterLigfood);
  }
  carregarOcorrenciasMasterLigfood();
}

let painelMasterIniciadoLigfood = false;

function iniciarPainelMasterLigfood() {

  if (painelMasterIniciadoLigfood) {

    // Reiniciar a consulta automática sempre que o Master entrar.
    iniciarAtualizacaoPedidosLigfood();

    carregarRestaurantesAdminLigfood();

    return;

  }

  painelMasterIniciadoLigfood = true;

  prepararMenuMasterLigfood();
  prepararCentralComunicadosMaster();

  iniciarTaxasBairroMasterLigfood();

  iniciarCadastroRestauranteLigfood();

  iniciarBotaoTesteSomLigfood();

  iniciarNotificacoesPushLigfood();

  iniciarCentralOcorrenciasMasterLigfood();

  iniciarAtualizacaoPedidosLigfood();

  carregarRestaurantesAdminLigfood();

  atualizarIndicadoresMasterLigfood();

}

/* =========================================================
   BLOCO 22 — FIM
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

/* =========================================================
   BLOCO 22.5 — FIM
   ========================================================= */


/* =========================================================
   BLOCO 23 — INICIALIZAÇÃO GERAL
   INÍCIO
   ========================================================= */

function iniciarAplicativoLigfood() {
  if (window.ligfoodAplicativoIniciado) return;

  window.ligfoodAplicativoIniciado = true;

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
  iniciarModulo("login Master", iniciarLoginMasterLigfood);
  iniciarModulo("som", iniciarLiberacaoAutomaticaSomLigfood);
  iniciarModulo("notificações", iniciarNotificacoesPushLigfood);

  // Abre a área Master ao tocar no link do menu ou do rodapé.
  document.querySelectorAll('.menu-principal a[href="#area-master"], .rodape a[href="#area-master"]').forEach(link => {
    link.addEventListener("click", () => {
      document.body.classList.add("master-login-aberto");
    });
  });

  iniciarModulo("painel Master", () => mostrarPainelMasterLigfood(false));
  iniciarModulo("sessão Master", restaurarSessaoMasterLigfood);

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
