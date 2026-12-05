/* ==================================================
   LIGFOOD — APLICATIVO DO CLIENTE
   ARQUIVO: js/aplicativo.js
   VERSÃO: IMAGENS + CARRINHO FIXO + PAINEL DE COMPRA
   ================================================== */

// ==================================================
 // BLOCO 1 — CONFIGURAÇÕES
 // INÍCIO
 // ==================================================

window.carrinhoLigfood = window.carrinhoLigfood || [];
window.carrinhoAbertoLigfood = false;

const FRETE_LIGFOOD = 5.00;

// ==================================================
// BLOCO 1 — CONFIGURAÇÕES
// FIM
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

  if (classe) elemento.className = classe;

  if (texto !== undefined && texto !== null) {
    elemento.textContent = texto;
  }

  return elemento;
}

// ==================================================
// BLOCO 2 — FUNÇÕES AUXILIARES
// FIM
// ==================================================


// ==================================================
// CRIAR IMAGENS COM ALTERNATIVA LIGFOOD
// INÍCIO
// ==================================================

function criarImagemLigfood(url, textoAlternativo, tipo) {

  const area = document.createElement("div");

  area.className = "imagem-ligfood imagebm-ligfood-" + tipo;

  area.style.position = "relative";
  area.style.overflow = "hidden";
  area.style.background = "#edf3ef";
  area.style.display = "flex";
  area.style.alignItems = "center";
  area.style.justifyContent = "center";
  area.style.borderRadius = "12px";
  area.style.flexShrink = "0";

  // TAMANHO DA CAPA
  if (tipo === "capa") {
    area.style.width = "100%";
    area.style.height = "180px";
    area.style.marginBottom = "15px";
    area.style.borderRadius = "14px";
  }

  // TAMANHO DO PRODUTO
  if (tipo === "produto") {
    area.style.width = "100%";
    area.style.height = "150px";
    area.style.marginBottom = "12px";
    area.style.borderRadius = "12px";
  }

  // LOGO REDONDO DO RESTAURANTE
  if (tipo === "logo") {
    area.classList.add("logo-restaurante");

    area.style.width = "100px";
    area.style.height = "100px";
    area.style.minWidth = "100px";
    area.style.minHeight = "100px";
    area.style.borderRadius = "50%";
    area.style.overflow = "hidden";
    area.style.margin = "0 auto 12px";
    area.style.background = "#ffffff";
  }

  // NOME LIGFOOD QUANDO NÃO EXISTIR FOTO
  const alternativa = document.createElement("span");

  alternativa.textContent = "LIGFOOD";
  alternativa.style.color = "#168a45";
  alternativa.style.fontWeight = "bold";
  alternativa.style.fontSize = "15px";
  alternativa.style.letterSpacing = "1px";

  area.appendChild(alternativa);
// GARANTIR CÍRCULO QUANDO NÃO EXISTIR FOTO
if (tipo === "logo" && !url) {
  area.style.borderRadius = "50%";
  area.style.background = "#ffffff";
  area.style.border = "2px solid #168a45";
}
  // MOSTRAR FOTO QUANDO EXISTIR
  if (url) {

    const imagem = document.createElement("img");

    imagem.src = url;
    imagem.alt = textoAlternativo || "Imagem do LIGFOOD";
    imagem.loading = "lazy";
    imagem.decoding = "async";

    imagem.style.position = "absolute";
    imagem.style.inset = "0";
    imagem.style.width = "100%";
    imagem.style.height = "100%";
    imagem.style.objectFit = "cover";
    imagem.style.background = "#edf3ef";

    if (tipo === "logo") {
      imagem.style.borderRadius = "50%";
    }

    imagem.onerror = function() {
      imagem.remove();
    };

    area.appendChild(imagem);
  }

  return area;
}

// ==================================================
// CRIAR IMAGENS COM ALTERNATIVA LIGFOOD
// FIM
// ==================================================


// ==================================================
// BLOCO 3 — CRIAR BARRA FIXA E PAINEL DO CARRINHO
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
// BLOCO 3 — CRIAR BARRA FIXA E PAINEL DO CARRINHO
// FIM
// ==================================================




// ==================================================
// BLOCO 4 — ATUALIZAR BARRA FIXA
// INÍCIO
// ==================================================

function atualizarBarraCarrinhoLigfood() {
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

  if (quantidade === 0) {
    barra.hidden = true;
    return;
  }

  barra.hidden = false;
  barra.innerHTML = "";

  const informacoes = criarElementoLigfood(
    "div",
    "barra-carrinho-informacoes"
  );

  const quantidadeTexto = criarElementoLigfood(
    "span",
    "barra-carrinho-quantidade",
    quantidade + (quantidade === 1 ? " produto" : " produtos")
  );

  const valorTexto = criarElementoLigfood(
    "strong",
    "barra-carrinho-valor",
    dinheiroLigfood(subtotal)
  );

  informacoes.appendChild(quantidadeTexto);
  informacoes.appendChild(valorTexto);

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
// BLOCO 4 — ATUALIZAR BARRA FIXA
// FIM
// ==================================================


// ==================================================
// BLOCO 5 — ABRIR E FECHAR CARRINHO
// INÍCIO
// ==================================================

function abrirCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = true;
  mostrarCarrinhoLigfood();
}

function fecharCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = false;

  const painel = document.getElementById("carrinhoLigfood");

  if (painel) painel.hidden = true;
}

// ==================================================
// BLOCO 5 — ABRIR E FECHAR CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 6 — MOSTRAR PRODUTOS DO CARRINHO
// INÍCIO
// ==================================================

function mostrarCarrinhoLigfood() {
  prepararCarrinhoLigfood();

  const area = document.getElementById("carrinhoLigfood");

  if (!area) return;

  atualizarBarraCarrinhoLigfood();

  area.innerHTML = "";
  area.hidden = !window.carrinhoAbertoLigfood;

  if (!window.carrinhoAbertoLigfood) return;

  const fundo = criarElementoLigfood(
    "div",
    "fundo-painel-carrinho"
  );

  fundo.addEventListener("click", fecharCarrinhoLigfood);

  const conteudo = criarElementoLigfood(
    "div",
    "conteudo-painel-carrinho"
  );

  conteudo.addEventListener("click", evento => {
    evento.stopPropagation();
  });

  const cabecalho = criarElementoLigfood(
    "div",
    "cabecalho-carrinho"
  );

  const titulo = criarElementoLigfood(
    "h2",
    "",
    "Meu carrinho"
  );

  const fechar = criarElementoLigfood(
    "button",
    "botao-fechar-carrinho",
    "×"
  );

  fechar.type = "button";
  fechar.setAttribute("aria-label", "Fechar carrinho");
  fechar.addEventListener("click", fecharCarrinhoLigfood);

  cabecalho.appendChild(titulo);
  cabecalho.appendChild(fechar);
  conteudo.appendChild(cabecalho);

  // IDENTIFICAÇÃO DO RESTAURANTE NO CARRINHO

  const nomeRestauranteCarrinho = criarElementoLigfood(
    "p",
    "nome-restaurante-carrinho",
    "Pedido de: " +
    (window.carrinhoLigfood[0]?.restaurante_nome || "Restaurante")
  );

  conteudo.appendChild(nomeRestauranteCarrinho);

  if (window.carrinhoLigfood.length === 0) {
    const vazio = criarElementoLigfood(
      "p",
      "carrinho-vazio",
      "Seu carrinho está vazio. Escolha um produto para começar!"
    );

    conteudo.appendChild(vazio);
    area.appendChild(fundo);
    area.appendChild(conteudo);
    return;
  }

  const listaItens = criarElementoLigfood(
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

    const informacoes = criarElementoLigfood(
      "div",
      "item-carrinho-info"
    );

    const nome = criarElementoLigfood(
      "strong",
      "item-carrinho-nome",
      produto.nome
    );

    const precoTexto = criarElementoLigfood(
      "span",
      "item-carrinho-preco",
      dinheiroLigfood(preco) + " cada"
    );

    informacoes.appendChild(nome);
    informacoes.appendChild(precoTexto);

    const controles = criarElementoLigfood(
      "div",
      "controles-carrinho"
    );

    const diminuir = criarElementoLigfood(
      "button",
      "botao-quantidade-carrinho",
      "−"
    );

    diminuir.type = "button";
    diminuir.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, -1);
    });

    const quantidadeTexto = criarElementoLigfood(
      "span",
      "quantidade-carrinho",
      String(quantidade)
    );

    const aumentar = criarElementoLigfood(
      "button",
      "botao-quantidade-carrinho",
      "+"
    );

    aumentar.type = "button";
    aumentar.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, 1);
    });

    const remover = criarElementoLigfood(
      "button",
      "botao-remover-carrinho",
      "Remover"
    );

    remover.type = "button";
    remover.addEventListener("click", () => {
      removerProdutoLigfood(indice);
    });

    controles.appendChild(diminuir);
    controles.appendChild(quantidadeTexto);
    controles.appendChild(aumentar);
    controles.appendChild(remover);

    const totalItem = criarElementoLigfood(
      "strong",
      "total-item-carrinho",
      dinheiroLigfood(totalProduto)
    );

    item.appendChild(informacoes);
    item.appendChild(controles);
    item.appendChild(totalItem);

    listaItens.appendChild(item);
  });

  conteudo.appendChild(listaItens);

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = criarElementoLigfood(
    "div",
    "resumo-carrinho"
  );

  const linhaSubtotal = criarElementoLigfood(
    "p",
    "linha-resumo",
    "Subtotal: " + dinheiroLigfood(subtotal)
  );

  const linhaFrete = criarElementoLigfood(
    "p",
    "linha-resumo",
    "Entrega: " + dinheiroLigfood(frete)
  );

  const linhaTotal = criarElementoLigfood(
    "p",
    "total-carrinho",
    "Total: " + dinheiroLigfood(total)
  );

  resumo.appendChild(linhaSubtotal);
  resumo.appendChild(linhaFrete);
  resumo.appendChild(linhaTotal);

  conteudo.appendChild(resumo);

  // BOTÃO CONTINUAR COMPRANDO

  const botaoContinuar = criarElementoLigfood(
    "button",
    "botao-continuar-comprando",
    "← CONTINUAR COMPRANDO"
  );

  botaoContinuar.type = "button";

  botaoContinuar.addEventListener("click", () => {
    fecharCarrinhoLigfood();

    const cardapioAberto = document.querySelector(
      ".cardapio:not([hidden])"
    );

    if (cardapioAberto) {
      cardapioAberto.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }
  });

  conteudo.appendChild(botaoContinuar);

  const formulario = document.createElement("form");

  formulario.id = "formFinalizarPedido";
  formulario.className = "formulario";

  formulario.innerHTML = `
    <h3>Dados para entrega</h3>

    <div class="grupo-campo">
      <label for="clienteNome">Nome completo</label>
      <input id="clienteNome" type="text" required
        placeholder="Digite seu nome">
    </div>

    <div class="grupo-campo">
      <label for="clienteTelefone">Telefone / WhatsApp</label>
      <input id="clienteTelefone" type="tel" required
        placeholder="Digite seu telefone">
    </div>

    <div class="grupo-campo">
      <label for="clienteRua">Rua ou avenida</label>
      <input id="clienteRua" type="text" required
        placeholder="Nome da rua">
    </div>

    <div class="grupo-campo">
      <label for="clienteNumero">Número</label>
      <input id="clienteNumero" type="text" required
        placeholder="Número da residência">
    </div>

    <div class="grupo-campo">
      <label for="clienteBairro">Bairro</label>
      <input id="clienteBairro" type="text" required
        placeholder="Seu bairro">
    </div>

    <div class="grupo-campo">
      <label for="clienteComplemento">Complemento</label>
      <input id="clienteComplemento" type="text"
        placeholder="Apartamento, bloco ou referência">
    </div>

    <div class="grupo-campo">
      <label for="clientePagamento">Forma de pagamento</label>
      <select id="clientePagamento" required>
        <option value="">Escolha o pagamento</option>
        <option value="Pix">Pix</option>
        <option value="Dinheiro">Dinheiro</option>
        <option value="Cartão na entrega">Cartão na entrega</option>
      </select>
    </div>

    <div class="grupo-campo">
      <label for="clienteObservacoes">Observações do pedido</label>
      <textarea id="clienteObservacoes" rows="3"
        placeholder="Alguma informação adicional?"></textarea>
    </div>

    <button type="submit" class="botao botao-principal botao-largo">
      Finalizar pedido
    </button>

    <p id="mensagemCarrinhoLigfood" class="mensagem-carrinho"></p>
  `;

  formulario.addEventListener("submit", evento => {
    evento.preventDefault();

    const restauranteId =
      window.carrinhoLigfood[0].restaurante_id;

    finalizarPedidoLigfood(
      restauranteId,
      subtotal,
      frete,
      total
    );
  });

  conteudo.appendChild(formulario);

  area.appendChild(fundo);
  area.appendChild(conteudo);
}

// ==================================================
// BLOCO 6 — MOSTRAR PRODUTOS DO CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE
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

// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE
// FIM
// ==================================================


// ==================================================
// BLOCO 8 — REMOVER PRODUTO
// INÍCIO
// ==================================================

function removerProdutoLigfood(indice) {
  window.carrinhoLigfood.splice(indice, 1);
  mostrarCarrinhoLigfood();
}

// ==================================================
// BLOCO 8 — REMOVER PRODUTO
// FIM
// ==================================================


// ==================================================
// BLOCO 9 — FINALIZAR PEDIDO
// INÍCIO
// ==================================================

async function finalizarPedidoLigfood(
  restauranteId,
  subtotal,
  frete,
  total
) {
  const banco = window.bancoLigfood;

  if (!banco) {
    alert("Não foi possível conectar ao sistema. Tente novamente.");
    return;
  }

  const formulario =
    document.getElementById("formFinalizarPedido");

  const botao =
    formulario.querySelector('button[type="submit"]');

  const mensagem =
    document.getElementById("mensagemCarrinhoLigfood");

  const nome = document.getElementById("clienteNome").value.trim();
  const telefone = document.getElementById("clienteTelefone").value.trim();
  const rua = document.getElementById("clienteRua").value.trim();
  const numero = document.getElementById("clienteNumero").value.trim();
  const bairro = document.getElementById("clienteBairro").value.trim();
  const complemento = document.getElementById("clienteComplemento").value.trim();
  const pagamento = document.getElementById("clientePagamento").value;
  const observacoes = document.getElementById("clienteObservacoes").value.trim();

  if (!nome || !telefone || !rua || !numero || !bairro || !pagamento) {
    alert("Preencha todos os campos obrigatórios.");
    return;
  }

  const endereco = [
    rua,
    "Nº " + numero,
    bairro,
    complemento
  ].filter(Boolean).join(", ");

  const itens = window.carrinhoLigfood.map(produto => ({
    produto_id: produto.produto_id,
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
    subtotal: Number(subtotal),
    taxa_entrega: Number(frete),
    desconto: 0,
    total: Number(total),
    forma_pagamento: pagamento,
    observacoes: observacoes,
    status: "pending"
  };

  botao.disabled = true;
  botao.textContent = "Enviando pedido...";

  if (mensagem) {
    mensagem.textContent = "Enviando seu pedido...";
  }

  try {
    const { error } = await banco
      .from("pedidos")
      .insert([pedido]);

    if (error) throw error;

    alert("Pedido enviado com sucesso! Obrigado por comprar no LIGFOOD.");

    window.carrinhoLigfood = [];
    fecharCarrinhoLigfood();
    mostrarCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao finalizar pedido LIGFOOD:", erro);

    if (mensagem) {
      mensagem.textContent =
        "Não foi possível enviar o pedido. Confira sua conexão e tente novamente.";
    }

    alert("Não foi possível enviar seu pedido. Tente novamente.");

    botao.disabled = false;
    botao.textContent = "Finalizar pedido";
  }
}

// ==================================================
// BLOCO 9 — FINALIZAR PEDIDO
// FIM
// ==================================================



const botao = criarElementoLigfood(
            "button",
            "botao botao-principal botao-largo",
            "Adicionar ao carrinho"
          );

          botao.type = "button";

          botao.addEventListener("click", () => {
            adicionarCarrinhoLigfood(
              restaurante,
              produto,
              botao
            );
          });

          item.appendChild(imagemProduto);
          item.appendChild(nome);
          item.appendChild(preco);
          item.appendChild(botao);

          cardapio.appendChild(item);

        });
      }

      // BOTÃO VOLTAR AOS RESTAURANTES

      const botaoVoltar = criarElementoLigfood(
        "button",
        "botao botao-secundario botao-largo",
        "VOLTAR AOS RESTAURANTES"
      );

      botaoVoltar.style.display = "block";
      botaoVoltar.style.marginTop = "22px";
      botaoVoltar.style.marginBottom = "15px";

      botaoVoltar.type = "button";

      botaoVoltar.addEventListener("click", () => {

        cardapio.hidden = true;
        botaoCardapio.hidden = false;

        cartao.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });

      });

      cardapio.appendChild(botaoVoltar);

      // ABRIR CARDÁPIO

/* ==================================================
   LIGFOOD — APLICATIVO DO CLIENTE
   ARQUIVO: js/aplicativo.js
   VERSÃO: IMAGENS + CARRINHO FIXO + PAINEL DE COMPRA
   ================================================== */

// ==================================================
 // BLOCO 1 — CONFIGURAÇÕES
 // INÍCIO
 // ==================================================

window.carrinhoLigfood = window.carrinhoLigfood || [];
window.carrinhoAbertoLigfood = false;

const FRETE_LIGFOOD = 5.00;

// ==================================================
// BLOCO 1 — CONFIGURAÇÕES
// FIM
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

  if (classe) elemento.className = classe;

  if (texto !== undefined && texto !== null) {
    elemento.textContent = texto;
  }

  return elemento;
}

// ==================================================
// BLOCO 2 — FUNÇÕES AUXILIARES
// FIM
// ==================================================


// ==================================================
// CRIAR IMAGENS COM ALTERNATIVA LIGFOOD
// INÍCIO
// ==================================================

function criarImagemLigfood(url, textoAlternativo, tipo) {

  const area = document.createElement("div");

  area.className = "imagem-ligfood imagebm-ligfood-" + tipo;

  area.style.position = "relative";
  area.style.overflow = "hidden";
  area.style.background = "#edf3ef";
  area.style.display = "flex";
  area.style.alignItems = "center";
  area.style.justifyContent = "center";
  area.style.borderRadius = "12px";
  area.style.flexShrink = "0";

  // TAMANHO DA CAPA
  if (tipo === "capa") {
    area.style.width = "100%";
    area.style.height = "180px";
    area.style.marginBottom = "15px";
    area.style.borderRadius = "14px";
  }

  // TAMANHO DO PRODUTO
  if (tipo === "produto") {
    area.style.width = "100%";
    area.style.height = "150px";
    area.style.marginBottom = "12px";
    area.style.borderRadius = "12px";
  }

  // LOGO REDONDO DO RESTAURANTE
  if (tipo === "logo") {
    area.classList.add("logo-restaurante");

    area.style.width = "100px";
    area.style.height = "100px";
    area.style.minWidth = "100px";
    area.style.minHeight = "100px";
    area.style.borderRadius = "50%";
    area.style.overflow = "hidden";
    area.style.margin = "0 auto 12px";
    area.style.background = "#ffffff";
  }

  // NOME LIGFOOD QUANDO NÃO EXISTIR FOTO
  const alternativa = document.createElement("span");

  alternativa.textContent = "LIGFOOD";
  alternativa.style.color = "#168a45";
  alternativa.style.fontWeight = "bold";
  alternativa.style.fontSize = "15px";
  alternativa.style.letterSpacing = "1px";

  area.appendChild(alternativa);
// GARANTIR CÍRCULO QUANDO NÃO EXISTIR FOTO
if (tipo === "logo" && !url) {
  area.style.borderRadius = "50%";
  area.style.background = "#ffffff";
  area.style.border = "2px solid #168a45";
}
  // MOSTRAR FOTO QUANDO EXISTIR
  if (url) {

    const imagem = document.createElement("img");

    imagem.src = url;
    imagem.alt = textoAlternativo || "Imagem do LIGFOOD";
    imagem.loading = "lazy";
    imagem.decoding = "async";

    imagem.style.position = "absolute";
    imagem.style.inset = "0";
    imagem.style.width = "100%";
    imagem.style.height = "100%";
    imagem.style.objectFit = "cover";
    imagem.style.background = "#edf3ef";

    if (tipo === "logo") {
      imagem.style.borderRadius = "50%";
    }

    imagem.onerror = function() {
      imagem.remove();
    };

    area.appendChild(imagem);
  }

  return area;
}

// ==================================================
// CRIAR IMAGENS COM ALTERNATIVA LIGFOOD
// FIM
// ==================================================


// ==================================================
// BLOCO 3 — CRIAR BARRA FIXA E PAINEL DO CARRINHO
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
// BLOCO 3 — CRIAR BARRA FIXA E PAINEL DO CARRINHO
// FIM
// ==================================================




// ==================================================
// BLOCO 4 — ATUALIZAR BARRA FIXA
// INÍCIO
// ==================================================

function atualizarBarraCarrinhoLigfood() {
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

  if (quantidade === 0) {
    barra.hidden = true;
    return;
  }

  barra.hidden = false;
  barra.innerHTML = "";

  const informacoes = criarElementoLigfood(
    "div",
    "barra-carrinho-informacoes"
  );

  const quantidadeTexto = criarElementoLigfood(
    "span",
    "barra-carrinho-quantidade",
    quantidade + (quantidade === 1 ? " produto" : " produtos")
  );

  const valorTexto = criarElementoLigfood(
    "strong",
    "barra-carrinho-valor",
    dinheiroLigfood(subtotal)
  );

  informacoes.appendChild(quantidadeTexto);
  informacoes.appendChild(valorTexto);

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
// BLOCO 4 — ATUALIZAR BARRA FIXA
// FIM
// ==================================================


// ==================================================
// BLOCO 5 — ABRIR E FECHAR CARRINHO
// INÍCIO
// ==================================================

function abrirCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = true;
  mostrarCarrinhoLigfood();
}

function fecharCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = false;

  const painel = document.getElementById("carrinhoLigfood");

  if (painel) painel.hidden = true;
}

// ==================================================
// BLOCO 5 — ABRIR E FECHAR CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 6 — MOSTRAR PRODUTOS DO CARRINHO
// INÍCIO
// ==================================================

function mostrarCarrinhoLigfood() {
  prepararCarrinhoLigfood();

  const area = document.getElementById("carrinhoLigfood");

  if (!area) return;

  atualizarBarraCarrinhoLigfood();

  area.innerHTML = "";
  area.hidden = !window.carrinhoAbertoLigfood;

  if (!window.carrinhoAbertoLigfood) return;

  const fundo = criarElementoLigfood(
    "div",
    "fundo-painel-carrinho"
  );

  fundo.addEventListener("click", fecharCarrinhoLigfood);

  const conteudo = criarElementoLigfood(
    "div",
    "conteudo-painel-carrinho"
  );

  conteudo.addEventListener("click", evento => {
    evento.stopPropagation();
  });

  const cabecalho = criarElementoLigfood(
    "div",
    "cabecalho-carrinho"
  );

  const titulo = criarElementoLigfood(
    "h2",
    "",
    "Meu carrinho"
  );

  const fechar = criarElementoLigfood(
    "button",
    "botao-fechar-carrinho",
    "×"
  );

  fechar.type = "button";
  fechar.setAttribute("aria-label", "Fechar carrinho");
  fechar.addEventListener("click", fecharCarrinhoLigfood);

  cabecalho.appendChild(titulo);
  cabecalho.appendChild(fechar);
  conteudo.appendChild(cabecalho);

  // IDENTIFICAÇÃO DO RESTAURANTE NO CARRINHO

  const nomeRestauranteCarrinho = criarElementoLigfood(
    "p",
    "nome-restaurante-carrinho",
    "Pedido de: " +
    (window.carrinhoLigfood[0]?.restaurante_nome || "Restaurante")
  );

  conteudo.appendChild(nomeRestauranteCarrinho);

  if (window.carrinhoLigfood.length === 0) {
    const vazio = criarElementoLigfood(
      "p",
      "carrinho-vazio",
      "Seu carrinho está vazio. Escolha um produto para começar!"
    );

    conteudo.appendChild(vazio);
    area.appendChild(fundo);
    area.appendChild(conteudo);
    return;
  }

  const listaItens = criarElementoLigfood(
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

    const informacoes = criarElementoLigfood(
      "div",
      "item-carrinho-info"
    );

    const nome = criarElementoLigfood(
      "strong",
      "item-carrinho-nome",
      produto.nome
    );

    const precoTexto = criarElementoLigfood(
      "span",
      "item-carrinho-preco",
      dinheiroLigfood(preco) + " cada"
    );

    informacoes.appendChild(nome);
    informacoes.appendChild(precoTexto);

    const controles = criarElementoLigfood(
      "div",
      "controles-carrinho"
    );

    const diminuir = criarElementoLigfood(
      "button",
      "botao-quantidade-carrinho",
      "−"
    );

    diminuir.type = "button";
    diminuir.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, -1);
    });

    const quantidadeTexto = criarElementoLigfood(
      "span",
      "quantidade-carrinho",
      String(quantidade)
    );

    const aumentar = criarElementoLigfood(
      "button",
      "botao-quantidade-carrinho",
      "+"
    );

    aumentar.type = "button";
    aumentar.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, 1);
    });

    const remover = criarElementoLigfood(
      "button",
      "botao-remover-carrinho",
      "Remover"
    );

    remover.type = "button";
    remover.addEventListener("click", () => {
      removerProdutoLigfood(indice);
    });

    controles.appendChild(diminuir);
    controles.appendChild(quantidadeTexto);
    controles.appendChild(aumentar);
    controles.appendChild(remover);

    const totalItem = criarElementoLigfood(
      "strong",
      "total-item-carrinho",
      dinheiroLigfood(totalProduto)
    );

    item.appendChild(informacoes);
    item.appendChild(controles);
    item.appendChild(totalItem);

    listaItens.appendChild(item);
  });

  conteudo.appendChild(listaItens);

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = criarElementoLigfood(
    "div",
    "resumo-carrinho"
  );

  const linhaSubtotal = criarElementoLigfood(
    "p",
    "linha-resumo",
    "Subtotal: " + dinheiroLigfood(subtotal)
  );

  const linhaFrete = criarElementoLigfood(
    "p",
    "linha-resumo",
    "Entrega: " + dinheiroLigfood(frete)
  );

  const linhaTotal = criarElementoLigfood(
    "p",
    "total-carrinho",
    "Total: " + dinheiroLigfood(total)
  );

  resumo.appendChild(linhaSubtotal);
  resumo.appendChild(linhaFrete);
  resumo.appendChild(linhaTotal);

  conteudo.appendChild(resumo);

  // BOTÃO CONTINUAR COMPRANDO

  const botaoContinuar = criarElementoLigfood(
    "button",
    "botao-continuar-comprando",
    "← CONTINUAR COMPRANDO"
  );

  botaoContinuar.type = "button";

  botaoContinuar.addEventListener("click", () => {
    fecharCarrinhoLigfood();

    const cardapioAberto = document.querySelector(
      ".cardapio:not([hidden])"
    );

    if (cardapioAberto) {
      cardapioAberto.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }
  });

  conteudo.appendChild(botaoContinuar);

  const formulario = document.createElement("form");

  formulario.id = "formFinalizarPedido";
  formulario.className = "formulario";

  formulario.innerHTML = `
    <h3>Dados para entrega</h3>

    <div class="grupo-campo">
      <label for="clienteNome">Nome completo</label>
      <input id="clienteNome" type="text" required
        placeholder="Digite seu nome">
    </div>

    <div class="grupo-campo">
      <label for="clienteTelefone">Telefone / WhatsApp</label>
      <input id="clienteTelefone" type="tel" required
        placeholder="Digite seu telefone">
    </div>

    <div class="grupo-campo">
      <label for="clienteRua">Rua ou avenida</label>
      <input id="clienteRua" type="text" required
        placeholder="Nome da rua">
    </div>

    <div class="grupo-campo">
      <label for="clienteNumero">Número</label>
      <input id="clienteNumero" type="text" required
        placeholder="Número da residência">
    </div>

    <div class="grupo-campo">
      <label for="clienteBairro">Bairro</label>
      <input id="clienteBairro" type="text" required
        placeholder="Seu bairro">
    </div>

    <div class="grupo-campo">
      <label for="clienteComplemento">Complemento</label>
      <input id="clienteComplemento" type="text"
        placeholder="Apartamento, bloco ou referência">
    </div>

    <div class="grupo-campo">
      <label for="clientePagamento">Forma de pagamento</label>
      <select id="clientePagamento" required>
        <option value="">Escolha o pagamento</option>
        <option value="Pix">Pix</option>
        <option value="Dinheiro">Dinheiro</option>
        <option value="Cartão na entrega">Cartão na entrega</option>
      </select>
    </div>

    <div class="grupo-campo">
      <label for="clienteObservacoes">Observações do pedido</label>
      <textarea id="clienteObservacoes" rows="3"
        placeholder="Alguma informação adicional?"></textarea>
    </div>

    <button type="submit" class="botao botao-principal botao-largo">
      Finalizar pedido
    </button>

    <p id="mensagemCarrinhoLigfood" class="mensagem-carrinho"></p>
  `;

  formulario.addEventListener("submit", evento => {
    evento.preventDefault();

    const restauranteId =
      window.carrinhoLigfood[0].restaurante_id;

    finalizarPedidoLigfood(
      restauranteId,
      subtotal,
      frete,
      total
    );
  });

  conteudo.appendChild(formulario);

  area.appendChild(fundo);
  area.appendChild(conteudo);
}

// ==================================================
// BLOCO 6 — MOSTRAR PRODUTOS DO CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE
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

// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE
// FIM
// ==================================================


// ==================================================
// BLOCO 8 — REMOVER PRODUTO
// INÍCIO
// ==================================================

function removerProdutoLigfood(indice) {
  window.carrinhoLigfood.splice(indice, 1);
  mostrarCarrinhoLigfood();
}

// ==================================================
// BLOCO 8 — REMOVER PRODUTO
// FIM
// ==================================================


// ==================================================
// BLOCO 9 — FINALIZAR PEDIDO
// INÍCIO
// ==================================================

async function finalizarPedidoLigfood(
  restauranteId,
  subtotal,
  frete,
  total
) {
  const banco = window.bancoLigfood;

  if (!banco) {
    alert("Não foi possível conectar ao sistema. Tente novamente.");
    return;
  }

  const formulario =
    document.getElementById("formFinalizarPedido");

  const botao =
    formulario.querySelector('button[type="submit"]');

  const mensagem =
    document.getElementById("mensagemCarrinhoLigfood");

  const nome = document.getElementById("clienteNome").value.trim();
  const telefone = document.getElementById("clienteTelefone").value.trim();
  const rua = document.getElementById("clienteRua").value.trim();
  const numero = document.getElementById("clienteNumero").value.trim();
  const bairro = document.getElementById("clienteBairro").value.trim();
  const complemento = document.getElementById("clienteComplemento").value.trim();
  const pagamento = document.getElementById("clientePagamento").value;
  const observacoes = document.getElementById("clienteObservacoes").value.trim();

  if (!nome || !telefone || !rua || !numero || !bairro || !pagamento) {
    alert("Preencha todos os campos obrigatórios.");
    return;
  }

  const endereco = [
    rua,
    "Nº " + numero,
    bairro,
    complemento
  ].filter(Boolean).join(", ");

  const itens = window.carrinhoLigfood.map(produto => ({
    produto_id: produto.produto_id,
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
    subtotal: Number(subtotal),
    taxa_entrega: Number(frete),
    desconto: 0,
    total: Number(total),
    forma_pagamento: pagamento,
    observacoes: observacoes,
    status: "pending"
  };

  botao.disabled = true;
  botao.textContent = "Enviando pedido...";

  if (mensagem) {
    mensagem.textContent = "Enviando seu pedido...";
  }

  try {
    const { error } = await banco
      .from("pedidos")
      .insert([pedido]);

    if (error) throw error;

    alert("Pedido enviado com sucesso! Obrigado por comprar no LIGFOOD.");

    window.carrinhoLigfood = [];
    fecharCarrinhoLigfood();
    mostrarCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao finalizar pedido LIGFOOD:", erro);

    if (mensagem) {
      mensagem.textContent =
        "Não foi possível enviar o pedido. Confira sua conexão e tente novamente.";
    }

    alert("Não foi possível enviar seu pedido. Tente novamente.");

    botao.disabled = false;
    botao.textContent = "Finalizar pedido";
  }
}

// ==================================================
// BLOCO 9 — FINALIZAR PEDIDO
// FIM
// ==================================================



const botao = criarElementoLigfood(
            "button",
            "botao botao-principal botao-largo",
            "Adicionar ao carrinho"
          );

          botao.type = "button";

          botao.addEventListener("click", () => {
            adicionarCarrinhoLigfood(
              restaurante,
              produto,
              botao
            );
          });

          item.appendChild(imagemProduto);
          item.appendChild(nome);
          item.appendChild(preco);
          item.appendChild(botao);

          cardapio.appendChild(item);

        });
      }

      // BOTÃO VOLTAR AOS RESTAURANTES

      const botaoVoltar = criarElementoLigfood(
        "button",
        "botao botao-secundario botao-largo",
        "VOLTAR AOS RESTAURANTES"
      );

      botaoVoltar.style.display = "block";
      botaoVoltar.style.marginTop = "22px";
      botaoVoltar.style.marginBottom = "15px";

      botaoVoltar.type = "button";

      botaoVoltar.addEventListener("click", () => {

        cardapio.hidden = true;
        botaoCardapio.hidden = false;

        cartao.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });

      });

      cardapio.appendChild(botaoVoltar);

      

/* ==================================================
   LIGFOOD — APLICATIVO DO CLIENTE
   ARQUIVO: js/aplicativo.js
   VERSÃO: IMAGENS + CARRINHO FIXO + PAINEL DE COMPRA
   ================================================== */

// ==================================================
 // BLOCO 1 — CONFIGURAÇÕES
 // INÍCIO
 // ==================================================

window.carrinhoLigfood = window.carrinhoLigfood || [];
window.carrinhoAbertoLigfood = false;

const FRETE_LIGFOOD = 5.00;

// ==================================================
// BLOCO 1 — CONFIGURAÇÕES
// FIM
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

  if (classe) elemento.className = classe;

  if (texto !== undefined && texto !== null) {
    elemento.textContent = texto;
  }

  return elemento;
}

// ==================================================
// BLOCO 2 — FUNÇÕES AUXILIARES
// FIM
// ==================================================


// ==================================================
// CRIAR IMAGENS COM ALTERNATIVA LIGFOOD
// INÍCIO
// ==================================================

function criarImagemLigfood(url, textoAlternativo, tipo) {

  const area = document.createElement("div");

  area.className = "imagem-ligfood imagebm-ligfood-" + tipo;

  area.style.position = "relative";
  area.style.overflow = "hidden";
  area.style.background = "#edf3ef";
  area.style.display = "flex";
  area.style.alignItems = "center";
  area.style.justifyContent = "center";
  area.style.borderRadius = "12px";
  area.style.flexShrink = "0";

  // TAMANHO DA CAPA
  if (tipo === "capa") {
    area.style.width = "100%";
    area.style.height = "180px";
    area.style.marginBottom = "15px";
    area.style.borderRadius = "14px";
  }

  // TAMANHO DO PRODUTO
  if (tipo === "produto") {
    area.style.width = "100%";
    area.style.height = "150px";
    area.style.marginBottom = "12px";
    area.style.borderRadius = "12px";
  }

  // LOGO REDONDO DO RESTAURANTE
  if (tipo === "logo") {
    area.classList.add("logo-restaurante");

    area.style.width = "100px";
    area.style.height = "100px";
    area.style.minWidth = "100px";
    area.style.minHeight = "100px";
    area.style.borderRadius = "50%";
    area.style.overflow = "hidden";
    area.style.margin = "0 auto 12px";
    area.style.background = "#ffffff";
  }

  // NOME LIGFOOD QUANDO NÃO EXISTIR FOTO
  const alternativa = document.createElement("span");

  alternativa.textContent = "LIGFOOD";
  alternativa.style.color = "#168a45";
  alternativa.style.fontWeight = "bold";
  alternativa.style.fontSize = "15px";
  alternativa.style.letterSpacing = "1px";

  area.appendChild(alternativa);
// GARANTIR CÍRCULO QUANDO NÃO EXISTIR FOTO
if (tipo === "logo" && !url) {
  area.style.borderRadius = "50%";
  area.style.background = "#ffffff";
  area.style.border = "2px solid #168a45";
}
  // MOSTRAR FOTO QUANDO EXISTIR
  if (url) {

    const imagem = document.createElement("img");

    imagem.src = url;
    imagem.alt = textoAlternativo || "Imagem do LIGFOOD";
    imagem.loading = "lazy";
    imagem.decoding = "async";

    imagem.style.position = "absolute";
    imagem.style.inset = "0";
    imagem.style.width = "100%";
    imagem.style.height = "100%";
    imagem.style.objectFit = "cover";
    imagem.style.background = "#edf3ef";

    if (tipo === "logo") {
      imagem.style.borderRadius = "50%";
    }

    imagem.onerror = function() {
      imagem.remove();
    };

    area.appendChild(imagem);
  }

  return area;
}

// ==================================================
// CRIAR IMAGENS COM ALTERNATIVA LIGFOOD
// FIM
// ==================================================


// ==================================================
// BLOCO 3 — CRIAR BARRA FIXA E PAINEL DO CARRINHO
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
// BLOCO 3 — CRIAR BARRA FIXA E PAINEL DO CARRINHO
// FIM
// ==================================================




// ==================================================
// BLOCO 4 — ATUALIZAR BARRA FIXA
// INÍCIO
// ==================================================

function atualizarBarraCarrinhoLigfood() {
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

  if (quantidade === 0) {
    barra.hidden = true;
    return;
  }

  barra.hidden = false;
  barra.innerHTML = "";

  const informacoes = criarElementoLigfood(
    "div",
    "barra-carrinho-informacoes"
  );

  const quantidadeTexto = criarElementoLigfood(
    "span",
    "barra-carrinho-quantidade",
    quantidade + (quantidade === 1 ? " produto" : " produtos")
  );

  const valorTexto = criarElementoLigfood(
    "strong",
    "barra-carrinho-valor",
    dinheiroLigfood(subtotal)
  );

  informacoes.appendChild(quantidadeTexto);
  informacoes.appendChild(valorTexto);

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
// BLOCO 4 — ATUALIZAR BARRA FIXA
// FIM
// ==================================================


// ==================================================
// BLOCO 5 — ABRIR E FECHAR CARRINHO
// INÍCIO
// ==================================================

function abrirCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = true;
  mostrarCarrinhoLigfood();
}

function fecharCarrinhoLigfood() {
  window.carrinhoAbertoLigfood = false;

  const painel = document.getElementById("carrinhoLigfood");

  if (painel) painel.hidden = true;
}

// ==================================================
// BLOCO 5 — ABRIR E FECHAR CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 6 — MOSTRAR PRODUTOS DO CARRINHO
// INÍCIO
// ==================================================

function mostrarCarrinhoLigfood() {
  prepararCarrinhoLigfood();

  const area = document.getElementById("carrinhoLigfood");

  if (!area) return;

  atualizarBarraCarrinhoLigfood();

  area.innerHTML = "";
  area.hidden = !window.carrinhoAbertoLigfood;

  if (!window.carrinhoAbertoLigfood) return;

  const fundo = criarElementoLigfood(
    "div",
    "fundo-painel-carrinho"
  );

  fundo.addEventListener("click", fecharCarrinhoLigfood);

  const conteudo = criarElementoLigfood(
    "div",
    "conteudo-painel-carrinho"
  );

  conteudo.addEventListener("click", evento => {
    evento.stopPropagation();
  });

  const cabecalho = criarElementoLigfood(
    "div",
    "cabecalho-carrinho"
  );

  const titulo = criarElementoLigfood(
    "h2",
    "",
    "Meu carrinho"
  );

  const fechar = criarElementoLigfood(
    "button",
    "botao-fechar-carrinho",
    "×"
  );

  fechar.type = "button";
  fechar.setAttribute("aria-label", "Fechar carrinho");
  fechar.addEventListener("click", fecharCarrinhoLigfood);

  cabecalho.appendChild(titulo);
  cabecalho.appendChild(fechar);
  conteudo.appendChild(cabecalho);

  // IDENTIFICAÇÃO DO RESTAURANTE NO CARRINHO

  const nomeRestauranteCarrinho = criarElementoLigfood(
    "p",
    "nome-restaurante-carrinho",
    "Pedido de: " +
    (window.carrinhoLigfood[0]?.restaurante_nome || "Restaurante")
  );

  conteudo.appendChild(nomeRestauranteCarrinho);

  if (window.carrinhoLigfood.length === 0) {
    const vazio = criarElementoLigfood(
      "p",
      "carrinho-vazio",
      "Seu carrinho está vazio. Escolha um produto para começar!"
    );

    conteudo.appendChild(vazio);
    area.appendChild(fundo);
    area.appendChild(conteudo);
    return;
  }

  const listaItens = criarElementoLigfood(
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

    const informacoes = criarElementoLigfood(
      "div",
      "item-carrinho-info"
    );

    const nome = criarElementoLigfood(
      "strong",
      "item-carrinho-nome",
      produto.nome
    );

    const precoTexto = criarElementoLigfood(
      "span",
      "item-carrinho-preco",
      dinheiroLigfood(preco) + " cada"
    );

    informacoes.appendChild(nome);
    informacoes.appendChild(precoTexto);

    const controles = criarElementoLigfood(
      "div",
      "controles-carrinho"
    );

    const diminuir = criarElementoLigfood(
      "button",
      "botao-quantidade-carrinho",
      "−"
    );

    diminuir.type = "button";
    diminuir.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, -1);
    });

    const quantidadeTexto = criarElementoLigfood(
      "span",
      "quantidade-carrinho",
      String(quantidade)
    );

    const aumentar = criarElementoLigfood(
      "button",
      "botao-quantidade-carrinho",
      "+"
    );

    aumentar.type = "button";
    aumentar.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, 1);
    });

    const remover = criarElementoLigfood(
      "button",
      "botao-remover-carrinho",
      "Remover"
    );

    remover.type = "button";
    remover.addEventListener("click", () => {
      removerProdutoLigfood(indice);
    });

    controles.appendChild(diminuir);
    controles.appendChild(quantidadeTexto);
    controles.appendChild(aumentar);
    controles.appendChild(remover);

    const totalItem = criarElementoLigfood(
      "strong",
      "total-item-carrinho",
      dinheiroLigfood(totalProduto)
    );

    item.appendChild(informacoes);
    item.appendChild(controles);
    item.appendChild(totalItem);

    listaItens.appendChild(item);
  });

  conteudo.appendChild(listaItens);

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = criarElementoLigfood(
    "div",
    "resumo-carrinho"
  );

  const linhaSubtotal = criarElementoLigfood(
    "p",
    "linha-resumo",
    "Subtotal: " + dinheiroLigfood(subtotal)
  );

  const linhaFrete = criarElementoLigfood(
    "p",
    "linha-resumo",
    "Entrega: " + dinheiroLigfood(frete)
  );

  const linhaTotal = criarElementoLigfood(
    "p",
    "total-carrinho",
    "Total: " + dinheiroLigfood(total)
  );

  resumo.appendChild(linhaSubtotal);
  resumo.appendChild(linhaFrete);
  resumo.appendChild(linhaTotal);

  conteudo.appendChild(resumo);

  // BOTÃO CONTINUAR COMPRANDO

  const botaoContinuar = criarElementoLigfood(
    "button",
    "botao-continuar-comprando",
    "← CONTINUAR COMPRANDO"
  );

  botaoContinuar.type = "button";

  botaoContinuar.addEventListener("click", () => {
    fecharCarrinhoLigfood();

    const cardapioAberto = document.querySelector(
      ".cardapio:not([hidden])"
    );

    if (cardapioAberto) {
      cardapioAberto.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }
  });

  conteudo.appendChild(botaoContinuar);

  const formulario = document.createElement("form");

  formulario.id = "formFinalizarPedido";
  formulario.className = "formulario";

  formulario.innerHTML = `
    <h3>Dados para entrega</h3>

    <div class="grupo-campo">
      <label for="clienteNome">Nome completo</label>
      <input id="clienteNome" type="text" required
        placeholder="Digite seu nome">
    </div>

    <div class="grupo-campo">
      <label for="clienteTelefone">Telefone / WhatsApp</label>
      <input id="clienteTelefone" type="tel" required
        placeholder="Digite seu telefone">
    </div>

    <div class="grupo-campo">
      <label for="clienteRua">Rua ou avenida</label>
      <input id="clienteRua" type="text" required
        placeholder="Nome da rua">
    </div>

    <div class="grupo-campo">
      <label for="clienteNumero">Número</label>
      <input id="clienteNumero" type="text" required
        placeholder="Número da residência">
    </div>

    <div class="grupo-campo">
      <label for="clienteBairro">Bairro</label>
      <input id="clienteBairro" type="text" required
        placeholder="Seu bairro">
    </div>

    <div class="grupo-campo">
      <label for="clienteComplemento">Complemento</label>
      <input id="clienteComplemento" type="text"
        placeholder="Apartamento, bloco ou referência">
    </div>

    <div class="grupo-campo">
      <label for="clientePagamento">Forma de pagamento</label>
      <select id="clientePagamento" required>
        <option value="">Escolha o pagamento</option>
        <option value="Pix">Pix</option>
        <option value="Dinheiro">Dinheiro</option>
        <option value="Cartão na entrega">Cartão na entrega</option>
      </select>
    </div>

    <div class="grupo-campo">
      <label for="clienteObservacoes">Observações do pedido</label>
      <textarea id="clienteObservacoes" rows="3"
        placeholder="Alguma informação adicional?"></textarea>
    </div>

    <button type="submit" class="botao botao-principal botao-largo">
      Finalizar pedido
    </button>

    <p id="mensagemCarrinhoLigfood" class="mensagem-carrinho"></p>
  `;

  formulario.addEventListener("submit", evento => {
    evento.preventDefault();

    const restauranteId =
      window.carrinhoLigfood[0].restaurante_id;

    finalizarPedidoLigfood(
      restauranteId,
      subtotal,
      frete,
      total
    );
  });

  conteudo.appendChild(formulario);

  area.appendChild(fundo);
  area.appendChild(conteudo);
}

// ==================================================
// BLOCO 6 — MOSTRAR PRODUTOS DO CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE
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

// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE
// FIM
// ==================================================


// ==================================================
// BLOCO 8 — REMOVER PRODUTO
// INÍCIO
// ==================================================

function removerProdutoLigfood(indice) {
  window.carrinhoLigfood.splice(indice, 1);
  mostrarCarrinhoLigfood();
}

// ==================================================
// BLOCO 8 — REMOVER PRODUTO
// FIM
// ==================================================


// ==================================================
// BLOCO 9 — FINALIZAR PEDIDO
// INÍCIO
// ==================================================

async function finalizarPedidoLigfood(
  restauranteId,
  subtotal,
  frete,
  total
) {
  const banco = window.bancoLigfood;

  if (!banco) {
    alert("Não foi possível conectar ao sistema. Tente novamente.");
    return;
  }

  const formulario =
    document.getElementById("formFinalizarPedido");

  const botao =
    formulario.querySelector('button[type="submit"]');

  const mensagem =
    document.getElementById("mensagemCarrinhoLigfood");

  const nome = document.getElementById("clienteNome").value.trim();
  const telefone = document.getElementById("clienteTelefone").value.trim();
  const rua = document.getElementById("clienteRua").value.trim();
  const numero = document.getElementById("clienteNumero").value.trim();
  const bairro = document.getElementById("clienteBairro").value.trim();
  const complemento = document.getElementById("clienteComplemento").value.trim();
  const pagamento = document.getElementById("clientePagamento").value;
  const observacoes = document.getElementById("clienteObservacoes").value.trim();

  if (!nome || !telefone || !rua || !numero || !bairro || !pagamento) {
    alert("Preencha todos os campos obrigatórios.");
    return;
  }

  const endereco = [
    rua,
    "Nº " + numero,
    bairro,
    complemento
  ].filter(Boolean).join(", ");

  const itens = window.carrinhoLigfood.map(produto => ({
    produto_id: produto.produto_id,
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
    subtotal: Number(subtotal),
    taxa_entrega: Number(frete),
    desconto: 0,
    total: Number(total),
    forma_pagamento: pagamento,
    observacoes: observacoes,
    status: "pending"
  };

  botao.disabled = true;
  botao.textContent = "Enviando pedido...";

  if (mensagem) {
    mensagem.textContent = "Enviando seu pedido...";
  }

  try {
    const { error } = await banco
      .from("pedidos")
      .insert([pedido]);

    if (error) throw error;

    alert("Pedido enviado com sucesso! Obrigado por comprar no LIGFOOD.");

    window.carrinhoLigfood = [];
    fecharCarrinhoLigfood();
    mostrarCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao finalizar pedido LIGFOOD:", erro);

    if (mensagem) {
      mensagem.textContent =
        "Não foi possível enviar o pedido. Confira sua conexão e tente novamente.";
    }

    alert("Não foi possível enviar seu pedido. Tente novamente.");

    botao.disabled = false;
    botao.textContent = "Finalizar pedido";
  }
}

// ==================================================
// BLOCO 9 — FINALIZAR PEDIDO
// FIM
// ==================================================




// ==================================================
// BLOCO 10 — CARREGAR RESTAURANTES E PRODUTOS
// INÍCIO
// ==================================================

async function carregarRestaurantes() {

  const lista = document.getElementById("listaRestaurantes");

  if (!lista) return;

  lista.classList.add("grade-cartoes");
  lista.innerHTML = "";

  lista.appendChild(
    criarElementoLigfood(
      "p",
      "mensagem-carregamento",
      "Carregando restaurantes..."
    )
  );

  try {

    let tentativas = 0;

    while (!window.bancoLigfood && tentativas < 20) {
      await new Promise(resolve => setTimeout(resolve, 250));
      tentativas++;
    }

    const banco = window.bancoLigfood;

    if (!banco) {
      throw new Error("Conexão com Supabase não encontrada.");
    }

    const { data: restaurantes, error } = await banco
      .from("restaurantes")
      .select("*")
      .eq("ativo", true)
      .order("nome");

    if (error) throw error;

    lista.innerHTML = "";

    if (!restaurantes || restaurantes.length === 0) {

      lista.appendChild(
        criarElementoLigfood(
          "p",
          "mensagem-vazia",
          "Nenhum restaurante ativo cadastrado no momento."
        )
      );

      mostrarCarrinhoLigfood();
      return;
    }

    // MOSTRAR CADA RESTAURANTE

    for (const restaurante of restaurantes) {

      const cartao = criarElementoLigfood(
        "article",
        "cartao cartao-restaurante"
      );

      const conteudo = criarElementoLigfood(
        "div",
        "cartao-conteudo"
      );

      // LOGO DO RESTAURANTE

      const logo = criarImagemLigfood(
        restaurante.logo_url,
        "Logo de " + (restaurante.nome || "Restaurante"),
        "logo"
      );

      conteudo.appendChild(logo);

      // NOME E DESCRIÇÃO

      const titulo = criarElementoLigfood(
        "h2",
        "cartao-titulo",
        restaurante.nome || "Restaurante"
      );

      const descricao = criarElementoLigfood(
        "p",
        "cartao-descricao",
        restaurante.descricao || "Confira nosso cardápio."
      );

      conteudo.appendChild(titulo);
      conteudo.appendChild(descricao);

      // BOTÃO VER CARDÁPIO

      const botaoCardapio = criarElementoLigfood(
        "button",
        "botao botao-principal botao-largo",
        "VER CARDÁPIO"
      );

      botaoCardapio.type = "button";

      // ÁREA DO CARDÁPIO

      const cardapio = criarElementoLigfood(
        "div",
        "cardapio"
      );

      cardapio.hidden = true;

      // FOTO DE CAPA

      const capa = criarImagemLigfood(
        restaurante.capa_url,
        "Foto de capa de " + (restaurante.nome || "Restaurante"),
        "capa"
      );

      cardapio.appendChild(capa);

      cardapio.appendChild(
        criarElementoLigfood(
          "h3",
          "",
          "Cardápio de " + (restaurante.nome || "Restaurante")
        )
      );

      // BUSCAR PRODUTOS

      const { data: produtos, error: erroProdutos } = await banco
        .from("produtos")
        .select("*")
        .eq("restaurante_id", restaurante.id)
        .eq("ativo", true);

      if (erroProdutos) throw erroProdutos;

      if (!produtos || produtos.length === 0) {

        cardapio.appendChild(
          criarElementoLigfood(
            "p",
            "mensagem-vazia",
            "Este restaurante ainda não possui produtos cadastrados."
          )
        );

      } else {

        produtos.forEach(produto => {

          const item = criarElementoLigfood(
            "div",
            "produto"
          );

          const imagemProduto = criarImagemLigfood(
            produto.imagem_url,
            "Foto de " + (produto.nome || "Produto"),
            "produto"
          );

          const nome = criarElementoLigfood(
            "h4",
            "produto-titulo",
            produto.nome || "Produto"
          );

          const preco = criarElementoLigfood(
            "p",
            "cartao-preco",
            dinheiroLigfood(produto.preco)
          );

          const botao = criarElementoLigfood(
            "button",
            "botao botao-principal botao-largo",
            "Adicionar ao carrinho"
          );

          botao.type = "button";

          botao.addEventListener("click", () => {
            adicionarCarrinhoLigfood(
              restaurante,
              produto,
              botao
            );
          });

          item.appendChild(imagemProduto);
          item.appendChild(nome);
          item.appendChild(preco);
          item.appendChild(botao);

          cardapio.appendChild(item);

        });
      }

      // BOTÃO VOLTAR

      const botaoVoltar = criarElementoLigfood(
        "button",
        "botao botao-secundario botao-largo",
        "VOLTAR AOS RESTAURANTES"
      );

      botaoVoltar.style.display = "block";
      botaoVoltar.style.marginTop = "22px";
      botaoVoltar.style.marginBottom = "15px";

      botaoVoltar.type = "button";

      botaoVoltar.addEventListener("click", () => {

        // FECHAR O CARDÁPIO

        cardapio.hidden = true;
        botaoCardapio.hidden = false;

        // MOSTRAR TODOS OS RESTAURANTES NOVAMENTE

        Array.from(lista.children).forEach(elemento => {
          elemento.hidden = false;
        });

        cartao.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });

      });

      cardapio.appendChild(botaoVoltar);

      // ABRIR CARDÁPIO

      botaoCardapio.addEventListener("click", () => {

        // ESCONDER OS OUTROS RESTAURANTES

        Array.from(lista.children).forEach(elemento => {
          if (elemento !== cartao) {
            elemento.hidden = true;
          }
        });

        // MOSTRAR SOMENTE O CARDÁPIO ESCOLHIDO

        cardapio.hidden = false;
        botaoCardapio.hidden = true;

        cardapio.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });

      });

      // MONTAR CARTÃO

      conteudo.appendChild(botaoCardapio);
      conteudo.appendChild(cardapio);

      cartao.appendChild(conteudo);
      lista.appendChild(cartao);

    }

    mostrarCarrinhoLigfood();

  } catch (erro) {

    console.error("Erro ao carregar LIGFOOD:", erro);

    lista.innerHTML = "";

    lista.appendChild(
      criarElementoLigfood(
        "p",
        "mensagem-erro",
        "Não foi possível carregar os restaurantes. Atualize a página e tente novamente."
      )
    );

  }
}

// ==================================================
// BLOCO 10 — CARREGAR RESTAURANTES E PRODUTOS
// FIM
// ==================================================



                   

// ==================================================
// BLOCO 11 — ADICIONAR PRODUTO AO CARRINHO
// INÍCIO
// ==================================================

function adicionarCarrinhoLigfood(restaurante, produto, botao) {

  const carrinho = window.carrinhoLigfood;

  // IMPEDIR MISTURA DE RESTAURANTES

  if (
    carrinho.length > 0 &&
    String(carrinho[0].restaurante_id) !== String(restaurante.id)
  ) {

    alert(
      "Seu carrinho já possui produtos de outro restaurante. Finalize ou esvazie o carrinho antes de escolher outro."
    );

    return;
  }

  // PROCURAR PRODUTO JÁ ADICIONADO

  const existente = carrinho.find(item =>
    String(item.produto_id) === String(produto.id)
  );

  if (existente) {

    existente.quantidade++;

  } else {

    carrinho.push({
      produto_id: produto.id,
      restaurante_id: restaurante.id,
      restaurante_nome: restaurante.nome || "Restaurante",
      nome: produto.nome || "Produto",
      preco: Number(produto.preco || 0),
      quantidade: 1
    });

  }

  atualizarBarraCarrinhoLigfood();

  // CONFIRMAR INCLUSÃO

  if (botao) {

    const textoOriginal = "Adicionar ao carrinho";

    botao.textContent = "Adicionado ✓";

    setTimeout(() => {
      botao.textContent = textoOriginal;
    }, 1200);

  }

}

// ==================================================
// BLOCO 11 — ADICIONAR PRODUTO AO CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 12 — INICIAR APLICATIVO
// INÍCIO
// ==================================================

function iniciarAplicativoLigfood() {

  prepararCarrinhoLigfood();
  carregarRestaurantes();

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
// BLOCO 12 — INICIAR APLICATIVO
// FIM
// ==================================================


// ==================================================
// FIM DO ARQUIVO APLICATIVO.JS
// ==================================================

                   

// ==================================================
// BLOCO 11 — ADICIONAR PRODUTO AO CARRINHO
// INÍCIO
// ==================================================

function adicionarCarrinhoLigfood(restaurante, produto, botao) {

  const carrinho = window.carrinhoLigfood;

  // IMPEDIR MISTURA DE RESTAURANTES

  if (
    carrinho.length > 0 &&
    String(carrinho[0].restaurante_id) !== String(restaurante.id)
  ) {

    alert(
      "Seu carrinho já possui produtos de outro restaurante. Finalize ou esvazie o carrinho antes de escolher outro."
    );

    return;
  }

  // PROCURAR PRODUTO JÁ ADICIONADO

  const existente = carrinho.find(item =>
    String(item.produto_id) === String(produto.id)
  );

  if (existente) {

    existente.quantidade++;

  } else {

    carrinho.push({
      produto_id: produto.id,
      restaurante_id: restaurante.id,
      restaurante_nome: restaurante.nome || "Restaurante",
      nome: produto.nome || "Produto",
      preco: Number(produto.preco || 0),
      quantidade: 1
    });

  }

  atualizarBarraCarrinhoLigfood();

  // CONFIRMAR INCLUSÃO

  if (botao) {

    const textoOriginal = "Adicionar ao carrinho";

    botao.textContent = "Adicionado ✓";

    setTimeout(() => {
      botao.textContent = textoOriginal;
    }, 1200);

  }

}

// ==================================================
// BLOCO 11 — ADICIONAR PRODUTO AO CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 12 — INICIAR APLICATIVO
// INÍCIO
// ==================================================

function iniciarAplicativoLigfood() {

  prepararCarrinhoLigfood();
  carregarRestaurantes();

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
// BLOCO 12 — INICIAR APLICATIVO
// FIM
// ==================================================


// ==================================================
// FIM DO ARQUIVO APLICATIVO.JS
// ==================================================

                   

// ==================================================
// BLOCO 11 — ADICIONAR PRODUTO AO CARRINHO
// INÍCIO
// ==================================================

function adicionarCarrinhoLigfood(restaurante, produto, botao) {

  const carrinho = window.carrinhoLigfood;

  // IMPEDIR MISTURA DE RESTAURANTES

  if (
    carrinho.length > 0 &&
    String(carrinho[0].restaurante_id) !== String(restaurante.id)
  ) {

    alert(
      "Seu carrinho já possui produtos de outro restaurante. Finalize ou esvazie o carrinho antes de escolher outro."
    );

    return;
  }

  // PROCURAR PRODUTO JÁ ADICIONADO

  const existente = carrinho.find(item =>
    String(item.produto_id) === String(produto.id)
  );

  if (existente) {

    existente.quantidade++;

  } else {

    carrinho.push({
      produto_id: produto.id,
      restaurante_id: restaurante.id,
      restaurante_nome: restaurante.nome || "Restaurante",
      nome: produto.nome || "Produto",
      preco: Number(produto.preco || 0),
      quantidade: 1
    });

  }

  atualizarBarraCarrinhoLigfood();

  // CONFIRMAR INCLUSÃO

  if (botao) {

    const textoOriginal = "Adicionar ao carrinho";

    botao.textContent = "Adicionado ✓";

    setTimeout(() => {
      botao.textContent = textoOriginal;
    }, 1200);

  }

}

// ==================================================
// BLOCO 11 — ADICIONAR PRODUTO AO CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 12 — INICIAR APLICATIVO
// INÍCIO
// ==================================================

function iniciarAplicativoLigfood() {

  prepararCarrinhoLigfood();
  carregarRestaurantes();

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
// BLOCO 12 — INICIAR APLICATIVO
// FIM
// ==================================================


// ==================================================
// FIM DO ARQUIVO APLICATIVO.JS
// ==================================================
