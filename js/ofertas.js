(() => {
  const banco = window.bancoLigfood;
  const porId = new Map();
  let todasOfertas = [];
  let exibidas = 0;
  const lote = 8;
  const moeda = valor => Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const normalizar = valor => String(valor || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").trim().toLowerCase();
  const el = id => document.getElementById(id);

  function montarSelect(select, valores, textoInicial) {
    select.innerHTML = "";
    const inicial = document.createElement("option");
    inicial.value = "";
    inicial.textContent = textoInicial;
    select.appendChild(inicial);
    valores.forEach(item => {
      const opcao = document.createElement("option");
      opcao.value = String(item.id);
      opcao.textContent = item.nome;
      select.appendChild(opcao);
    });
  }

  function criarCard(registro) {
    const { produto, restaurante, oferta, categoria } = registro;
    const card = document.createElement("article");
    card.className = "card-oferta-pagina";
    const imagemWrap = document.createElement("div");
    imagemWrap.className = "oferta-imagem-wrap";
    if (produto.imagem_url) {
      const img = document.createElement("img");
      img.src = produto.imagem_url;
      img.alt = produto.nome || "Produto em oferta";
      img.loading = "lazy";
      img.decoding = "async";
      imagemWrap.appendChild(img);
    } else {
      const semFoto = document.createElement("div");
      semFoto.className = "oferta-sem-imagem";
      semFoto.textContent = "🍽️";
      imagemWrap.appendChild(semFoto);
    }
    const percentual = oferta.precoNormal > 0
      ? Math.round(((oferta.precoNormal - oferta.precoApp) / oferta.precoNormal) * 100)
      : 0;
    const selo = document.createElement("span");
    selo.className = "oferta-selo-percentual";
    selo.textContent = percentual > 0 ? percentual + "% OFF" : "OFERTA";
    imagemWrap.appendChild(selo);
    card.appendChild(imagemWrap);
    const loja = document.createElement("small");
    loja.textContent = restaurante.nome || "Restaurante parceiro";
    card.appendChild(loja);
    const nome = document.createElement("h2");
    nome.textContent = produto.nome || "Produto";
    card.appendChild(nome);
    const categoriaEl = document.createElement("span");
    categoriaEl.className = "oferta-categoria";
    categoriaEl.textContent = categoria || "Outras ofertas";
    card.appendChild(categoriaEl);
    const antigo = document.createElement("s");
    antigo.textContent = moeda(oferta.precoNormal);
    card.appendChild(antigo);
    const atual = document.createElement("strong");
    atual.textContent = moeda(oferta.precoApp);
    card.appendChild(atual);
    const desconto = document.createElement("span");
    desconto.className = "oferta-desconto";
    desconto.textContent = "Você economiza " + moeda(oferta.precoNormal - oferta.precoApp);
    card.appendChild(desconto);

    const limite = produto.promocao_limite_unidades == null ? null : Number(produto.promocao_limite_unidades);
    const vendidas = Number(produto.promocao_unidades_vendidas || 0);
    const restantes = limite == null ? null : Math.max(0, limite - vendidas);
    if (restantes !== null && restantes > 0 && (restantes <= 5 || restantes <= Math.max(1, Math.ceil(limite * 0.2)))) {
      const urgencia = document.createElement("span");
      urgencia.className = "oferta-urgencia";
      urgencia.textContent = restantes === 1 ? "Última unidade disponível!" : "Últimas " + restantes + " unidades!";
      card.appendChild(urgencia);
    }
    if (produto.promocao_fim) {
      const validade = document.createElement("small");
      validade.className = "oferta-validade";
      validade.textContent = "Oferta válida até " + new Date(produto.promocao_fim).toLocaleDateString("pt-BR");
      card.appendChild(validade);
    }

    const link = document.createElement("a");
    link.className = "botao-principal botao-oferta-pagina";
    link.href = "./index.html#restaurantes";
    link.textContent = "VER RESTAURANTE";
    link.setAttribute("aria-label", "Ver restaurante " + (restaurante.nome || ""));
    card.appendChild(link);
    return card;
  }

  function filtrar() {
    const termo = normalizar(el("ofertas-busca").value);
    const categoriaId = el("ofertas-categoria").value;
    const restauranteId = el("ofertas-restaurante").value;
    const ordem = el("ofertas-ordem").value;
    let filtradas = todasOfertas.filter(item =>
      (!termo || normalizar(item.produto.nome).includes(termo) || normalizar(item.restaurante.nome).includes(termo)) &&
      (!categoriaId || String(item.produto.categoria_id || "") === categoriaId) &&
      (!restauranteId || String(item.restaurante.id) === restauranteId)
    );
    if (ordem === "desconto") filtradas.sort((a,b) => (b.oferta.desconto - a.oferta.desconto) || (a.produto.nome || "").localeCompare(b.produto.nome || "", "pt-BR"));
    else if (ordem === "preco") filtradas.sort((a,b) => a.oferta.precoApp - b.oferta.precoApp);
    el("ofertas-lista").innerHTML = "";
    exibidas = 0;
    el("ofertas-contagem").textContent = filtradas.length + (filtradas.length === 1 ? " oferta encontrada" : " ofertas encontradas");
    el("ofertas-mensagem").textContent = filtradas.length ? "" : "Não encontramos ofertas com esses filtros.";
    el("ofertas-carregar-mais").hidden = filtradas.length <= lote;
    el("ofertas-lista")._filtradas = filtradas;
    carregarLote();
  }

  function carregarLote() {
    const filtradas = el("ofertas-lista")._filtradas || [];
    filtradas.slice(exibidas, exibidas + lote).forEach(item => { const card=criarCard(item); el("ofertas-lista").appendChild(card); window.registrarVisualizacaoOfertaLigfood?.(card,item.produto); });
    exibidas = Math.min(exibidas + lote, filtradas.length);
    el("ofertas-carregar-mais").hidden = exibidas >= filtradas.length;
  }

  async function iniciar() {
    if (!banco) {
      el("ofertas-mensagem").textContent = "Não foi possível conectar ao LIGFOOD. Atualize a página e tente novamente.";
      el("ofertas-contagem").textContent = "";
      return;
    }
    try {
      const { data: restaurantes, error: erroRestaurantes } = await banco.from("restaurantes")
        .select("id,nome,ativo").eq("ativo", true).order("nome");
      if (erroRestaurantes) throw erroRestaurantes;
      if (!restaurantes || !restaurantes.length) {
        el("ofertas-contagem").textContent = "Nenhuma oferta disponível no momento.";
        return;
      }
      restaurantes.forEach(item => porId.set(String(item.id), item));
      const ids = restaurantes.map(item => item.id);
      const [{ data: produtos, error: erroProdutos }, { data: categorias, error: erroCategorias }] = await Promise.all([
        banco.from("produtos").select("*").in("restaurante_id", ids).eq("ativo", true).order("nome"),
        banco.from("ligfood_categorias").select("id,restaurante_id,nome,ativo").in("restaurante_id", ids).eq("ativo", true).order("ordem").order("nome")
      ]);
      if (erroProdutos) throw erroProdutos;
      if (erroCategorias) throw erroCategorias;
      const categoriasPorId = new Map((categorias || []).map(item => [String(item.id), item]));
      const categoriasUnicas = new Map();
      (categorias || []).forEach(item => categoriasUnicas.set(String(item.id), { id:item.id, nome:item.nome }));
      todasOfertas = (produtos || []).flatMap(produto => {
        const oferta = obterOfertaAtivaLigfood(produto);
        const restaurante = porId.get(String(produto.restaurante_id));
        if (!oferta || !restaurante) return [];
        const categoria = categoriasPorId.get(String(produto.categoria_id));
        return [{ produto, restaurante, oferta, categoria: categoria?.nome || produto.categoria || "Outras ofertas" }];
      });
      const restaurantesComOferta = [...new Map(todasOfertas.map(item => [String(item.restaurante.id), item.restaurante])).values()].sort((a,b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
      const categoriasComOferta = [...new Map(todasOfertas.filter(item => item.produto.categoria_id && categoriasPorId.has(String(item.produto.categoria_id))).map(item => {
        const c = categoriasPorId.get(String(item.produto.categoria_id)); return [String(c.id), {id:c.id,nome:c.nome}];
      })).values()].sort((a,b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
      montarSelect(el("ofertas-restaurante"), restaurantesComOferta, "Todos os restaurantes");
      montarSelect(el("ofertas-categoria"), categoriasComOferta, "Todas as categorias");
      filtrar();
    } catch (erro) {
      console.error("LIGFOOD: erro ao carregar ofertas:", erro);
      el("ofertas-contagem").textContent = "";
      el("ofertas-mensagem").textContent = "Não foi possível carregar as ofertas agora. Tente novamente.";
    }
  }

  ["ofertas-busca","ofertas-categoria","ofertas-restaurante","ofertas-ordem"].forEach(id => {
    el(id).addEventListener(id === "ofertas-busca" ? "input" : "change", filtrar);
  });
  el("ofertas-carregar-mais").addEventListener("click", carregarLote);
  iniciar();
})();