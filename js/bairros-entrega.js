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
      .replace(/\\bii\\b/g, "2")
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

    const area = document.createElement("div");
    area.className = "ligfood-bairro-sugestoes-area";
    area.style.cssText = "position:relative;width:100%;z-index:1000;";
    const lista = document.createElement("div");
    lista.className = "ligfood-bairro-sugestoes-lista";
    lista.style.cssText = "display:none;position:absolute;top:0;left:0;right:0;max-height:220px;overflow-y:auto;background:#fff;border:1px solid #b9d8c1;border-radius:0 0 10px 10px;box-shadow:0 5px 14px rgba(0,0,0,.14);z-index:10000;";
    area.appendChild(lista);
    campo.insertAdjacentElement("afterend", area);

    function ocultar() { lista.style.display = "none"; }
    async function renderizar() {
      lista.replaceChildren();
      try {
        await carregar();
        const termo = normalizar(campo.value);
        const encontrados = nomes().filter(nome => !termo || normalizar(nome).includes(termo));
        if (!encontrados.length) {
          const vazio = document.createElement("div");
          vazio.textContent = nomes().length ? "Nenhum bairro correspondente encontrado." : "Nenhum bairro com taxa cadastrada.";
          vazio.style.cssText = "padding:12px;color:#66756b;font-size:14px;";
          lista.appendChild(vazio);
        } else {
          encontrados.forEach(nome => {
            const opcao = document.createElement("button");
            opcao.type = "button";
            opcao.textContent = nome;
            opcao.style.cssText = "display:block;width:100%;padding:12px;text-align:left;border:0;border-bottom:1px solid #edf2ee;background:#fff;color:#173d25;font:inherit;font-size:15px;";
            opcao.addEventListener("pointerdown", evento => evento.preventDefault());
            opcao.addEventListener("click", () => {
              campo.value = nome;
              ocultar();
              if (campo.id === "ligfood-bairro-entrega") salvar(nome);
              campo.dispatchEvent(new Event("change", { bubbles: true }));
            });
            lista.appendChild(opcao);
          });
        }
        lista.style.display = "block";
      } catch (erro) {
        const aviso = document.createElement("div");
        aviso.textContent = "Não foi possível carregar os bairros. Tente novamente.";
        aviso.style.cssText = "padding:12px;color:#9b2c2c;font-size:14px;";
        lista.appendChild(aviso);
        lista.style.display = "block";
        console.warn("LIGFOOD: erro ao carregar sugestões de bairros:", erro);
      }
    }

    campo.addEventListener("focus", renderizar);
    campo.addEventListener("input", () => {
      if (campo.id === "ligfood-bairro-entrega") limparLocalizacao();
      renderizar();
    });
    campo.addEventListener("blur", () => {
      window.setTimeout(ocultar, 180);
      const canonico = resolver(campo.value);
      if (canonico) campo.value = canonico;
    });
    campo.addEventListener("change", () => {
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

  // A posição GPS fica somente na memória desta página; não é gravada no banco/localStorage.
  let coordenadasCliente = null;
  let consultaGpsEmAndamento = false;

  function temLocalizacao() { return !!coordenadasCliente; }

  async function consultarArea(restauranteId) {
    if (!coordenadasCliente) return null;
    const banco = window.bancoLigfood || window.bancoClientesLigfood;
    if (!banco) throw new Error("Conexão com o sistema indisponível.");
    const { data, error } = await banco.rpc("ligfood_consultar_area_entrega", {
      p_restaurante_id: Number(restauranteId),
      p_latitude: coordenadasCliente.latitude,
      p_longitude: coordenadasCliente.longitude
    });
    if (error) throw error;
    const resultado = Array.isArray(data) ? data[0] : data;
    if (!resultado) return { ok: false, mensagem: "Não foi possível confirmar a área de entrega." };
    return { ...resultado, ok: resultado.ok === true, taxa: resultado.taxa == null ? null : Number(resultado.taxa) };
  }

  function ativarLocalizacao() {
    const botao = document.getElementById("ligfood-usar-localizacao");
    const status = document.getElementById("ligfood-status-localizacao");
    if (consultaGpsEmAndamento) return;
    if (!navigator.geolocation) {
      if (status) status.textContent = "Este aparelho/navegador não disponibiliza localização. Informe seu bairro manualmente.";
      return;
    }
    consultaGpsEmAndamento = true;
    if (botao) { botao.disabled = true; botao.textContent = "Localizando..."; }
    if (status) status.textContent = "Aguardando sua autorização de localização...";
    navigator.geolocation.getCurrentPosition(posicao => {
      coordenadasCliente = { latitude: Number(posicao.coords.latitude), longitude: Number(posicao.coords.longitude) };
      consultaGpsEmAndamento = false;
      if (botao) { botao.disabled = false; botao.textContent = "✓ Localização autorizada"; }
      if (status) status.textContent = "Localização encontrada. Consulte as taxas nos restaurantes. Você pode alterar o endereço quando quiser.";
      window.dispatchEvent(new CustomEvent("ligfood:localizacao-alterada"));
    }, erro => {
      consultaGpsEmAndamento = false;
      coordenadasCliente = null;
      if (botao) { botao.disabled = false; botao.textContent = "📍 Usar minha localização"; }
      if (status) status.textContent = erro.code === 1
        ? "Permissão não concedida. Você ainda pode informar seu bairro manualmente."
        : "Não foi possível obter a localização. Confira o GPS e tente novamente ou informe seu bairro.";
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  function limparLocalizacao() {
    if (!coordenadasCliente) return;
    coordenadasCliente = null;
    const botao = document.getElementById("ligfood-usar-localizacao");
    const status = document.getElementById("ligfood-status-localizacao");
    if (botao) { botao.disabled = false; botao.textContent = "📍 Usar minha localização"; }
    if (status) status.textContent = "Endereço manual selecionado. Informe seu bairro para consultar a taxa.";
    window.dispatchEvent(new CustomEvent("ligfood:localizacao-alterada"));
  }

  window.ligfoodBairrosEntrega = { carregar, nomes, resolver, salvar, atual, taxa, prepararCampo, iniciar, temLocalizacao, consultarArea, ativarLocalizacao, limparLocalizacao };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
