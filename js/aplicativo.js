
/* ==================================================
   LIGFOOD — APLICATIVO DO CLIENTE
   ARQUIVO: js/aplicativo.js
   VERSÃO: CORRIGIDA — VISUAL + CARRINHO + FILTROS
   ================================================== */


// ==================================================
// BLOCO 1 — CONFIGURAÇÕES
// INÍCIO
// ==================================================

window.carrinhoLigfood = window.carrinhoLigfood || [];
window.carrinhoAbertoLigfood = false;

const FRETE_LIGFOOD = 5.00;

// ==================================================
// BLOCO 1 — FIM
// ==================================================


// ==================================================
// BLOCO 2 — FUNÇÕES AUXILIARES
// INÍCIO
// ==================================================

function dinheiroLigfood(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}


function criarElementoLigfood(tag, classe, texto) {
  const elemento = document.createElement(tag);

  if (classe) {
    elemento.className = classe;
  }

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


function categoriaCorrespondeLigfood(
  categoriaProduto,
  categoriaSelecionada
) {
  const produto = normalizarCategoriaLigfood(categoriaProduto);
  const selecionada = normalizarCategoriaLigfood(categoriaSelecionada);

  if (!produto || !selecionada) return false;

  if (selecionada === "todos") return true;

  const equivalencias = {
    hamburguer: ["hamburguer", "hamburgueres", "lanche", "lanches"],
    pizza: ["pizza", "pizzas"],
    frango: ["frango", "frangos", "aves"],
    marmitex: ["marmitex", "marmita", "marmitas"],
    saladas: ["salada", "saladas"],
    sobremesas: ["sobremesa", "sobremesas", "doce", "doces"]
  };

  const grupo = equivalencias[selecionada] || [selecionada];

  return grupo.some(categoria =>
    produto === categoria || produto.includes(categoria)
  );
}


// ==================================================
// BLOCO 2 — FIM
// ==================================================


// ==================================================
// BLOCO 3 — CRIAR IMAGENS
// INÍCIO
// ==================================================

function criarImagemLigfood(url, textoAlternativo, tipo) {
  const imagem = document.createElement("img");

  imagem.alt = textoAlternativo || "Imagem do LIGFOOD";
  imagem.loading = "lazy";
  imagem.decoding = "async";

  // LOGOTIPO DO RESTAURANTE
  if (tipo === "logo") {
    imagem.className = "logo-restaurante";

    imagem.style.width = "112px";
    imagem.style.height = "112px";
    imagem.style.minWidth = "112px";
    imagem.style.borderRadius = "50%";
    imagem.style.objectFit = "cover";
    imagem.style.border = "4px solid #ffffff";
    imagem.style.outline = "3px solid #d8efdf";
    imagem.style.background = "#f1faf4";
    imagem.style.margin = "8px auto 17px";
  }

  // CAPA DO RESTAURANTE
  else if (tipo === "capa") {
    imagem.className = "capa-restaurante";

    imagem.style.display = "block";
    imagem.style.width = "100%";
    imagem.style.height = "180px";
    imagem.style.objectFit = "cover";
    imagem.style.borderRadius = "14px";
    imagem.style.marginBottom = "15px";
  }

  // FOTO DO PRODUTO
  else if (tipo === "produto") {
    imagem.className = "imagem-produto";

    imagem.style.display = "block";
    imagem.style.width = "100%";
    imagem.style.height = "190px";
    imagem.style.minHeight = "190px";
    imagem.style.objectFit = "cover";
    imagem.style.borderRadius = "13px";
    imagem.style.marginBottom = "12px";
    imagem.style.background = "#f1f5f1";
  }

  // IMAGEM PADRÃO
  else {
    imagem.style.width = "100%";
    imagem.style.objectFit = "cover";
  }

  if (url) {
    imagem.src = url;

    imagem.onerror = function() {
      imagem.removeAttribute("src");
      imagem.alt = "Imagem indisponível";
      imagem.style.objectFit = "contain";
      imagem.style.padding = "15px";
    };
  } else {
    imagem.alt = "Imagem não cadastrada";
    imagem.style.objectFit = "contain";
    imagem.style.padding = "15px";
  }

  return imagem;
}


// ==================================================
// BLOCO 3 — FIM
// ==================================================


// ==================================================
// BLOCO 4 — PREPARAR CARRINHO
// INÍCIO
// ==================================================

function prepararCarrinhoLigfood() {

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
}


// ==================================================
// BLOCO 4 — FIM
// ==================================================


// ==================================================
// BLOCO 5 — ATUALIZAR BARRA DO CARRINHO
// INÍCIO
// ==================================================

function atualizarBarraCarrinhoLigfood() {

  const barra = document.getElementById("barraCarrinhoLigfood");

  if (!barra) return;

  const quantidade = window.carrinhoLigfood.reduce(
    (soma, produto) =>
      soma + Number(produto.quantidade || 0),
    0
  );

  const subtotal = window.carrinhoLigfood.reduce(
    (soma, produto) =>
      soma +
      Number(produto.preco || 0) *
      Number(produto.quantidade || 0),
    0
  );

  if (quantidade === 0) {
    barra.hidden = true;
    barra.innerHTML = "";
    return;
  }

  barra.hidden = false;
  barra.innerHTML = "";

  const informacoes = criarElementoLigfood(
    "div",
    "barra-carrinho-informacoes"
  );

  informacoes.appendChild(
    criarElementoLigfood(
      "span",
      "barra-carrinho-quantidade",
      quantidade +
      (quantidade === 1 ? " produto" : " produtos")
    )
  );

  informacoes.appendChild(
    criarElementoLigfood(
      "strong",
      "barra-carrinho-valor",
      dinheiroLigfood(subtotal)
    )
  );

  const botao = criarElementoLigfood(
    "button",
    "botao-abrir-carrinho",
    "Ver meu carrinho"
  );

  botao.type = "button";

  botao.addEventListener("click", abrirCarrinhoLigfood);

  barra.appendChild(informacoes);
  barra.appendChild(botao);
}


// ==================================================
// BLOCO 5 — FIM
// ==================================================


// ==================================================
// BLOCO 6 — ABRIR E FECHAR CARRINHO
// INÍCIO
// ==================================================

function abrirCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = true;
  mostrarCarrinhoLigfood();
}


function fecharCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = false;

  const painel = document.getElementById("carrinhoLigfood");

  if (painel) {
    painel.hidden = true;
  }

  atualizarBarraCarrinhoLigfood();
}


// ==================================================
// BLOCO 6 — FIM
// ==================================================


// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE E REMOVER PRODUTOS
// INÍCIO
// ==================================================

function alterarQuantidadeLigfood(indice, alteracao) {

  const produto = window.carrinhoLigfood[indice];

  if (!produto) return;

  produto.quantidade =
    Number(produto.quantidade || 1) + alteracao;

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


// ==================================================
// BLOCO 7 — FIM
// ==================================================


// ==================================================
// FIM DA PARTE 1
// AGUARDAR PARTE 2
// ==================================================




// ==================================================
// BLOCO 8 — MOSTRAR CARRINHO COMPLETO
// INÍCIO
// ==================================================

function mostrarCarrinhoLigfood() {

  const painel = document.getElementById("carrinhoLigfood");

  if (!painel) return;

  painel.innerHTML = "";
  painel.hidden = false;

  const cabecalho = criarElementoLigfood(
    "div",
    "cabecalho-carrinho"
  );

  cabecalho.appendChild(
    criarElementoLigfood("h2", "", "Meu carrinho")
  );

  const fechar = criarElementoLigfood(
    "button",
    "botao-fechar-carrinho",
    "✕"
  );

  fechar.type = "button";
  fechar.addEventListener("click", fecharCarrinhoLigfood);

  cabecalho.appendChild(fechar);
  painel.appendChild(cabecalho);

  if (window.carrinhoLigfood.length === 0) {

    painel.appendChild(
      criarElementoLigfood(
        "p",
        "carrinho-vazio",
        "Seu carrinho está vazio."
      )
    );

    atualizarBarraCarrinhoLigfood();
    return;
  }

  const lista = criarElementoLigfood(
    "div",
    "lista-itens-carrinho"
  );

  let subtotal = 0;

  window.carrinhoLigfood.forEach((produto, indice) => {

    const quantidade = Number(produto.quantidade || 1);
    const preco = Number(produto.preco || 0);
    const totalProduto = preco * quantidade;

    subtotal += totalProduto;

    const item = criarElementoLigfood(
      "div",
      "item-carrinho"
    );

    item.appendChild(
      criarElementoLigfood(
        "h3",
        "nome-item-carrinho",
        produto.nome
      )
    );

    item.appendChild(
      criarElementoLigfood(
        "p",
        "",
        dinheiroLigfood(preco) + " cada"
      )
    );

    const controles = criarElementoLigfood(
      "div",
      "controles-quantidade-carrinho"
    );

    const diminuir = criarElementoLigfood(
      "button",
      "",
      "−"
    );

    diminuir.type = "button";
    diminuir.addEventListener("click", () =>
      alterarQuantidadeLigfood(indice, -1)
    );

    const numero = criarElementoLigfood(
      "span",
      "",
      String(quantidade)
    );

    const aumentar = criarElementoLigfood(
      "button",
      "",
      "+"
    );

    aumentar.type = "button";
    aumentar.addEventListener("click", () =>
      alterarQuantidadeLigfood(indice, 1)
    );

    controles.appendChild(diminuir);
    controles.appendChild(numero);
    controles.appendChild(aumentar);

    item.appendChild(controles);

    item.appendChild(
      criarElementoLigfood(
        "strong",
        "total-item-carrinho",
        dinheiroLigfood(totalProduto)
      )
    );

    const remover = criarElementoLigfood(
      "button",
      "botao-remover-item",
      "Remover"
    );

    remover.type = "button";
    remover.addEventListener("click", () =>
      removerProdutoLigfood(indice)
    );

    item.appendChild(remover);
    lista.appendChild(item);
  });

  painel.appendChild(lista);

  const formulario = criarElementoLigfood(
    "div",
    "formulario-finalizacao"
  );

  formulario.appendChild(
    criarElementoLigfood(
      "h3",
      "",
      "Dados para entrega"
    )
  );

  function criarCampo(id, placeholder, tipo) {

    const campo = document.createElement("input");

    campo.id = id;
    campo.type = tipo || "text";
    campo.placeholder = placeholder;
    campo.required = true;

    return campo;
  }

  formulario.appendChild(
    criarCampo("clienteNome", "Seu nome completo")
  );

  formulario.appendChild(
    criarCampo("clienteTelefone", "Seu telefone", "tel")
  );

  formulario.appendChild(
    criarCampo("clienteRua", "Rua ou avenida")
  );

  formulario.appendChild(
    criarCampo("clienteNumero", "Número")
  );

  formulario.appendChild(
    criarCampo("clienteBairro", "Bairro")
  );

  formulario.appendChild(
    criarCampo("clienteComplemento", "Complemento (opcional)")
  );

  const pagamento = document.createElement("select");
  pagamento.id = "clientePagamento";
  pagamento.required = true;

  [
    ["", "Escolha a forma de pagamento"],
    ["Pix", "Pix"],
    ["Dinheiro", "Dinheiro"],
    ["Cartão na entrega", "Cartão na entrega"]
  ].forEach(opcao => {

    const item = document.createElement("option");

    item.value = opcao[0];
    item.textContent = opcao[1];

    pagamento.appendChild(item);
  });

  formulario.appendChild(pagamento);

  const observacoes = document.createElement("textarea");

  observacoes.id = "clienteObservacoes";
  observacoes.placeholder = "Observações do pedido (opcional)";

  formulario.appendChild(observacoes);

  painel.appendChild(formulario);

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = criarElementoLigfood(
    "div",
    "resumo-carrinho"
  );

  resumo.appendChild(
    criarElementoLigfood(
      "p",
      "",
      "Subtotal: " + dinheiroLigfood(subtotal)
    )
  );

  resumo.appendChild(
    criarElementoLigfood(
      "p",
      "",
      "Entrega: " + dinheiroLigfood(frete)
    )
  );

  resumo.appendChild(
    criarElementoLigfood(
      "h3",
      "",
      "Total: " + dinheiroLigfood(total)
    )
  );

  painel.appendChild(resumo);

  const finalizar = criarElementoLigfood(
    "button",
    "botao-finalizar-pedido",
    "FINALIZAR PEDIDO"
  );

  finalizar.type = "button";

  finalizar.addEventListener("click", finalizarPedidoLigfood);

  painel.appendChild(finalizar);

  atualizarBarraCarrinhoLigfood();
}


// ==================================================
// BLOCO 8 — FIM
// ==================================================


// ==================================================
// BLOCO 9 — ENVIAR PEDIDO PARA O SUPABASE
// INÍCIO
// ==================================================

async function finalizarPedidoLigfood() {

  const banco = window.bancoLigfood;

  if (!banco) {
    alert("Não foi possível conectar ao sistema. Tente novamente.");
    return;
  }

  if (window.carrinhoLigfood.length === 0) {
    alert("Seu carrinho está vazio.");
    return;
  }

  const nome = document.getElementById("clienteNome")?.value.trim();
  const telefone = document.getElementById("clienteTelefone")?.value.trim();
  const rua = document.getElementById("clienteRua")?.value.trim();
  const numero = document.getElementById("clienteNumero")?.value.trim();
  const bairro = document.getElementById("clienteBairro")?.value.trim();
  const complemento = document.getElementById("clienteComplemento")?.value.trim();
  const pagamento = document.getElementById("clientePagamento")?.value;
  const observacoes = document.getElementById("clienteObservacoes")?.value.trim();

  if (!nome || !telefone || !rua || !numero || !bairro || !pagamento) {
    alert("Preencha seu nome, telefone, endereço e forma de pagamento.");
    return;
  }

  const subtotal = window.carrinhoLigfood.reduce(
    (soma, produto) =>
      soma +
      Number(produto.preco || 0) *
      Number(produto.quantidade || 1),
    0
  );

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const endereco = [
    rua,
    "Nº " + numero,
    bairro,
    complemento
  ].filter(Boolean).join(", ");

  const restauranteId = window.carrinhoLigfood[0].restaurante_id;

  const itens = window.carrinhoLigfood.map(produto => ({
    produto_id: produto.id,
    nome: produto.nome,
    preco: Number(produto.preco),
    quantidade: Number(produto.quantidade)
  }));

  const pedido = {
    restaurante_id: restauranteId,
    nome_cliente: nome,
    telefone_cliente: telefone,
    endereco_entrega: endereco,
    itens: itens,
    subtotal: subtotal,
    taxa_entrega: frete,
    desconto: 0,
    total: total,
    forma_pagamento: pagamento,
    observacoes: observacoes || "",
    status: "pending"
  };

  const botao = document.querySelector(".botao-finalizar-pedido");

  if (botao) {
    botao.disabled = true;
    botao.textContent = "ENVIANDO PEDIDO...";
  }

  try {

    const { error } = await banco
      .from("pedidos")
      .insert([pedido]);

    if (error) {
      console.error("Erro ao enviar pedido:", error);
      alert("Não foi possível enviar o pedido. Tente novamente.");

      if (botao) {
        botao.disabled = false;
        botao.textContent = "FINALIZAR PEDIDO";
      }

      return;
    }

    alert("Pedido enviado com sucesso! Obrigado por comprar no LIGFOOD.");

    window.carrinhoLigfood = [];

    fecharCarrinhoLigfood();

    atualizarBarraCarrinhoLigfood();

  } catch (erro) {

    console.error("Erro inesperado:", erro);

    alert("Ocorreu um erro ao enviar seu pedido.");

    if (botao) {
      botao.disabled = false;
      botao.textContent = "FINALIZAR PEDIDO";
    }
  }
}


// ==================================================
// BLOCO 9 — FIM
// ==================================================


// ==================================================
// BLOCO 10 — CARREGAR RESTAURANTES E PRODUTOS
// INÍCIO
// ==================================================

async function carregarRestaurantes() {

  const lista = document.getElementById("listaRestaurantes");

  if (!lista) {
    console.error("LIGFOOD: Área listaRestaurantes não encontrada.");
    return;
  }

  const banco = window.bancoLigfood;

  if (!banco) {
    lista.textContent = "Conexão com o sistema indisponível.";
    return;
  }

  lista.innerHTML = "<p>Carregando restaurantes...</p>";

  try {

    const { data: restaurantes, error } = await banco
      .from("restaurantes")
      .select("*")
      .eq("ativo", true)
      .order("nome");

    if (error) throw error;

    lista.innerHTML = "";

    // Remove a grade externa duplicada, se existir.
    if (
      lista.parentElement &&
      lista.parentElement.classList.contains("grade-cartoes")
    ) {
      lista.parentElement.classList.remove("grade-cartoes");
    }

    lista.classList.add("grade-cartoes");

    if (!restaurantes || restaurantes.length === 0) {

      lista.appendChild(
        criarElementoLigfood(
          "p",
          "mensagem-sem-restaurantes",
          "Nenhum restaurante disponível no momento."
        )
      );

      return;
    }

    for (const restaurante of restaurantes) {

      const { data: produtos, error: erroProdutos } = await banco
        .from("produtos")
        .select("*")
        .eq("restaurante_id", restaurante.id)
        .eq("ativo", true)
        .order("nome");

      if (erroProdutos) {
        console.error("Erro ao carregar produtos:", erroProdutos);
      }

      const produtosRestaurante = produtos || [];

      const cartao = criarElementoLigfood(
        "article",
        "cartao-restaurante"
      );

      cartao.dataset.restaurante = restaurante.nome || "";
      cartao.dataset.categoria = restaurante.categoria || "";

      cartao._produtosLigfood = produtosRestaurante;

      const conteudo = criarElementoLigfood(
        "div",
        "cartao-conteudo"
      );

      const logoUrl =
        restaurante.logo_url ||
        restaurante.imagem_url ||
        "";

      if (logoUrl) {
        conteudo.appendChild(
          criarImagemLigfood(
            logoUrl,
            "Logo de " + restaurante.nome,
            "logo"
          )
        );
      } else {
        conteudo.appendChild(
          criarElementoLigfood(
            "div",
            "logo-restaurante logo-sem-imagem",
            "🍽️"
          )
        );
      }

      conteudo.appendChild(
        criarElementoLigfood(
          "h2",
          "cartao-titulo",
          restaurante.nome
        )
      );

      conteudo.appendChild(
        criarElementoLigfood(
          "p",
          "cartao-descricao",
          restaurante.descricao || "Conheça nosso cardápio."
        )
      );

      conteudo.appendChild(
        criarElementoLigfood(
          "p",
          "categoria-restaurante",
          restaurante.categoria || "Restaurante"
        )
      );

      const botaoCardapio = criarElementoLigfood(
        "button",
        "botao-principal",
        "VER CARDÁPIO"
      );

      botaoCardapio.type = "button";

      conteudo.appendChild(botaoCardapio);

      cartao.appendChild(conteudo);

      const cardapio = criarElementoLigfood(
        "div",
        "cardapio"
      );

      cardapio.hidden = true;

      const capaUrl =
        restaurante.capa_url ||
        restaurante.imagem_url ||
        "";

      if (capaUrl) {
        cardapio.appendChild(
          criarImagemLigfood(
            capaUrl,
            "Capa de " + restaurante.nome,
            "capa"
          )
        );
      }

      cardapio.appendChild(
        criarElementoLigfood(
          "h3",
          "titulo-cardapio",
          "Cardápio de " + restaurante.nome
        )
      );

      const gradeProdutos = criarElementoLigfood(
        "div",
        "grade-produtos"
      );

      if (produtosRestaurante.length === 0) {

        gradeProdutos.appendChild(
          criarElementoLigfood(
            "p",
            "",
            "Este restaurante ainda não possui produtos cadastrados."
          )
        );

      } else {

        produtosRestaurante.forEach(produto => {

          const produtoCard = criarElementoLigfood(
            "article",
            "produto"
          );

          if (produto.imagem_url) {
            produtoCard.appendChild(
              criarImagemLigfood(
                produto.imagem_url,
                produto.nome,
                "produto"
              )
            );
          }

          produtoCard.appendChild(
            criarElementoLigfood(
              "h4",
              "produto-titulo",
              produto.nome
            )
          );

          produtoCard.appendChild(
            criarElementoLigfood(
              "p",
              "descricao-produto",
              produto.descricao || ""
            )
          );

          produtoCard.appendChild(
            criarElementoLigfood(
              "strong",
              "cartao-preco",
              dinheiroLigfood(produto.preco)
            )
          );

          const adicionar = criarElementoLigfood(
            "button",
            "botao-principal botao-adicionar",
            "ADICIONAR AO CARRINHO"
          );

          adicionar.type = "button";

          adicionar.addEventListener("click", () => {
            adicionarProdutoLigfood(produto, restaurante);
          });

          produtoCard.appendChild(adicionar);

          gradeProdutos.appendChild(produtoCard);
        });
      }

      cardapio.appendChild(gradeProdutos);
      cartao.appendChild(cardapio);

      botaoCardapio.addEventListener("click", () => {

        const aberto = !cardapio.hidden;

        cardapio.hidden = aberto;

        botaoCardapio.textContent = aberto
          ? "VER CARDÁPIO"
          : "FECHAR CARDÁPIO";

      });

      lista.appendChild(cartao);
    }

    aplicarFiltroCategoriaLigfood();

  } catch (erro) {

    console.error("Erro ao carregar restaurantes:", erro);

    lista.innerHTML =
      "<p>Não foi possível carregar os restaurantes. Atualize a página.</p>";
  }
}


// ==================================================
// BLOCO 10 — FIM
// ==================================================


// ==================================================
// FIM DA PARTE 2
// AGUARDAR PARTE 3
// ==================================================



// ==================================================
// BLOCO 11 — FILTRO REAL DE CATEGORIAS
// INÍCIO
// ==================================================

function aplicarFiltroCategoriaLigfood() {

  const lista = document.getElementById("listaRestaurantes");

  if (!lista) return;

  const botoes = document.querySelectorAll(
    ".categoria-item[data-categoria]"
  );

  let categoriaSelecionada = "TODOS";

  botoes.forEach(botao => {

    if (botao.classList.contains("ativa")) {
      categoriaSelecionada = botao.dataset.categoria;
    }

  });

  const restaurantes = lista.querySelectorAll(
    ".cartao-restaurante"
  );

  restaurantes.forEach(restaurante => {

    if (normalizarCategoriaLigfood(categoriaSelecionada) === "todos") {
      restaurante.style.display = "";
      return;
    }

    const produtos = restaurante._produtosLigfood || [];

    const encontrou = produtos.some(produto =>
      categoriaCorrespondeLigfood(
        produto.categoria,
        categoriaSelecionada
      )
    );

    restaurante.style.display = encontrou ? "" : "none";
  });

}


function iniciarFiltrosCategoriaLigfood() {

  const botoes = document.querySelectorAll(
    ".categoria-item[data-categoria]"
  );

  botoes.forEach(botao => {

    botao.addEventListener("click", () => {

      botoes.forEach(item =>
        item.classList.remove("ativa")
      );

      botao.classList.add("ativa");

      aplicarFiltroCategoriaLigfood();

    });

  });

}


// ==================================================
// BLOCO 11 — FIM
// ==================================================


// ==================================================
// BLOCO 12 — ADICIONAR PRODUTOS AO CARRINHO
// INÍCIO
// ==================================================

function adicionarProdutoLigfood(produto, restaurante) {

  if (!produto || !restaurante) return;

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

    if (!confirmar) return;

    window.carrinhoLigfood = [];
  }

  const existente = window.carrinhoLigfood.find(item =>
    String(item.id) === String(produto.id)
  );

  if (existente) {

    existente.quantidade =
      Number(existente.quantidade || 1) + 1;

  } else {

    window.carrinhoLigfood.push({

      id: produto.id,
      restaurante_id: restaurante.id,
      restaurante_nome: restaurante.nome,
      nome: produto.nome,
      preco: Number(produto.preco || 0),
      quantidade: 1,
      imagem_url: produto.imagem_url || ""

    });

  }

  atualizarBarraCarrinhoLigfood();

  const barra = document.getElementById(
    "barraCarrinhoLigfood"
  );

  if (barra) {
    barra.scrollIntoView({
      behavior: "smooth",
      block: "nearest"
    });
  }

}


// ==================================================
// BLOCO 12 — FIM
// ==================================================


// ==================================================
// BLOCO 13 — INICIALIZAÇÃO DO LIGFOOD
// INÍCIO
// ==================================================

function iniciarAplicativoLigfood() {

  prepararCarrinhoLigfood();

  iniciarFiltrosCategoriaLigfood();

  carregarRestaurantes();

  console.log("LIGFOOD iniciado com sucesso.");
}


if (document.readyState === "loading") {

  document.addEventListener(
    "DOMContentLoaded",
    iniciarAplicativoLigfood
  );

} else {

  iniciarAplicativoLigfood();

}


// ==================================================
// BLOCO 13 — FIM
// ==================================================


// ==================================================
// FIM DO ARQUIVO aplicativo.js
// LIGFOOD MARKETPLACE
// ==================================================


