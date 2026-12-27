/* LIGFOOD — FONTE ÚNICA DE BAIRROS E TAXAS DE ENTREGA
   Usa somente bairros/tarifas ativos já cadastrados pelo Master.
   Não cria tabelas nem altera valores no banco. */
(function () {
  "use strict";
  const ALIASES = {
    "jardim ponte alta": ["jd ponte alta", "jd. ponte alta", "ponte alta"],
    "jardim triunfo": ["jd triunfo", "jd. triunfo", "triunfo"],
    "bonsucesso": ["jd bonsucesso", "jd. bonsucesso", "jardim bonsucesso"]
  };
  let linhas = [];
  let carregamento = null;

  function normalizar(valor) {
    return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/\b(jd|jardim)\.?\s*/g, "jardim ")
      .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  }

  async function carregar(forcar) {
    if (linhas.length && !forcar) return linhas;
    if (carregamento && !forcar) return carregamento;
    carregamento = (async () => {
      const banco = window.bancoLigfood || window.bancoClientesLigfood;
      if (!banco) throw new Error("Conexão com o sistema indisponível.");
      const { data, error } = await banco.from("ligfood_taxas_entrega_bairro")
        .select("restaurante_id,bairro,taxa").eq("ativo", true).order("bairro");
      if (error) throw error;
      linhas = (data || []).filter(item => item.bairro && item.restaurante_id != null)
        .map(item => ({ restauranteId: String(item.restaurante_id), bairro: String(item.bairro).trim(), taxa: Number(item.taxa) }));
      return linhas;
    })();
    try { return await carregamento; }
    finally { carregamento = null; }
  }

  function nomes() {
    const mapa = new Map();
    linhas.forEach(item => {
      const chave = normalizar(item.bairro);
      if (chave && !mapa.has(chave)) mapa.set(chave, item.bairro);
    });
    return Array.from(mapa.values()).sort((a,b) => a.localeCompare(b, "pt-BR"));
  }

  function resolver(valor) {
    const chave = normalizar(valor);
    if (!chave) return "";
    const lista = nomes();
    const exato = lista.find(nome => normalizar(nome) === chave);
    if (exato) return exato;
    for (const [oficial, aliases] of Object.entries(ALIASES)) {
      if (![oficial, ...aliases].some(alias => normalizar(alias) === chave)) continue;
      const correspondente = lista.find(nome => normalizar(nome) === normalizar(oficial));
      if (correspondente) return correspondente;
      const correspondencias = lista.filter(nome => normalizar(nome).endsWith(normalizar(oficial)) || normalizar(oficial).endsWith(normalizar(nome)));
      if (correspondencias.length === 1) return correspondencias[0];
    }
    return "";
  }

  function salvar(valor) {
    const canonico = resolver(valor);
    if (!canonico) return "";
    try { localStorage.setItem("ligfood-bairro-entrega-v1", canonico); } catch (_) {}
    window.dispatchEvent(new CustomEvent("ligfood:bairro-alterado", { detail: { bairro: canonico } }));
    return canonico;
  }

  function atual() {
    try { return resolver(localStorage.getItem("ligfood-bairro-entrega-v1") || ""); } catch (_) { return ""; }
  }

  function taxa(restauranteId, bairro) {
    const canonico = resolver(bairro);
    if (!canonico) return null;
    const registro = linhas.find(item => item.restauranteId === String(restauranteId) && normalizar(item.bairro) === normalizar(canonico));
    return registro ? registro.taxa : null;
  }

  function prepararCampo(campo) {
    if (!campo || campo.dataset.ligfoodBairrosPreparado === "1") return;
    campo.dataset.ligfoodBairrosPreparado = "1";
    const listaId = "ligfood-lista-bairros-oficiais";
    let lista = document.getElementById(listaId);
    if (!lista) {
      lista = document.createElement("datalist");
      lista.id = listaId;
      document.body.appendChild(lista);
    }
    campo.setAttribute("list", listaId);
    carregar().then(() => {
      lista.replaceChildren();
      nomes().forEach(nome => {
        const op = document.createElement("option");
        op.value = nome;
        lista.appendChild(op);
      });
      const canonico = resolver(campo.value);
      if (canonico) campo.value = canonico;
    }).catch(erro => console.warn("LIGFOOD: não foi possível carregar sugestões de bairros:", erro));
    campo.addEventListener("change", () => {
      const canonico = resolver(campo.value);
      if (canonico) campo.value = canonico;
    });
    campo.addEventListener("blur", () => {
      const canonico = resolver(campo.value);
      if (canonico) campo.value = canonico;
    });
  }

  async function iniciar() {
    const campoHome = document.getElementById("ligfood-bairro-entrega");
    const campoPerfil = document.getElementById("clientePerfilBairro");
    prepararCampo(campoHome);
    prepararCampo(campoPerfil);
    try { await carregar(); } catch (erro) {
      console.warn("LIGFOOD: bairros ainda não disponíveis para seleção:", erro);
    }
    const bairroSalvo = atual();
    if (campoHome && bairroSalvo) campoHome.value = bairroSalvo;
    if (campoHome) {
      campoHome.addEventListener("change", () => {
        const canonico = salvar(campoHome.value);
        if (canonico) campoHome.value = canonico;
      });
      campoHome.addEventListener("blur", () => {
        const canonico = salvar(campoHome.value);
        if (canonico) campoHome.value = canonico;
      });
    }
  }

  window.ligfoodBairrosEntrega = { carregar, nomes, resolver, salvar, atual, taxa, prepararCampo, iniciar };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();