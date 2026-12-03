// ==================================================
// LIGFOOD — APLICATIVO DO CLIENTE
// ARQUIVO: js/aplicativo.js
// FUNÇÃO: RESTAURANTES, PRODUTOS E CARRINHO
// ==================================================


// ==================================================
// BLOCO 1 — CONFIGURAÇÕES INICIAIS
// INÍCIO
// ==================================================

window.carrinhoLigfood = window.carrinhoLigfood || [];

const FRETE_LIGFOOD = 5.00;


// ==================================================
// BLOCO 1 — CONFIGURAÇÕES INICIAIS
// FIM
// ==================================================


// ==================================================
// BLOCO 2 — FORMATAR VALORES EM REAIS
// INÍCIO
// ==================================================

function dinheiroLigfood(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

// ==================================================
// BLOCO 2 — FORMATAR VALORES EM REAIS
// FIM
// ==================================================


// ==================================================
// BLOCO 3 — CRIAR ELEMENTOS HTML
// INÍCIO
// ==================================================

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

// ==================================================
// BLOCO 3 — CRIAR ELEMENTOS HTML
// FIM
// ==================================================


// ==================================================
// BLOCO 4 — ATUALIZAR CARRINHO
// INÍCIO
// ==================================================

function mostrarCarrinhoLigfood() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista) return;

  let area = document.getElementById("carrinhoLigfood");

  if (!area) {
    area = document.createElement("section");
    area.id = "carrinhoLigfood";
    area.className = "carrinho";

    lista.insertAdjacentElement("afterend", area);
  }

  area.innerHTML = "";

  const titulo = criarElementoLigfood("h2", "", "🛒 Meu carrinho");
  area.appendChild(titulo);

  if (window.carrinhoLigfood.length === 0) {
    const vazio = criarElementoLigfood(
      "p",
      "carrinho-vazio",
      "Seu carrinho está vazio. Escolha um produto para começar!"
    );

    area.appendChild(vazio);
    return;
  }

  const listaItens = criarElementoLigfood("div", "lista-itens-carrinho");

  let subtotal = 0;

  window.carrinhoLigfood.forEach((produto, indice) => {
    const quantidade = Number(produto.quantidade || 1);
    const preco = Number(produto.preco || 0);
    const totalProduto = preco * quantidade;

    subtotal += totalProduto;

    const item = criarElementoLigfood("div", "item-carrinho");

    const informacoes = criarElementoLigfood("div", "item-carrinho-info");

    const nome = criarElementoLigfood(
      "strong",
      "item-carrinho-nome",
      produto.nome
    );

    const precoTexto = criarElementoLigfood(
      "span",
      "item-carrinho-preco",
      dinheiroLigfood(totalProduto)
    );

    informacoes.appendChild(nome);
    informacoes.appendChild(precoTexto);

    const controles = criarElementoLigfood("div", "controles-carrinho");

    const diminuir = criarElementoLigfood("button", "botao botao-secundario", "−");
    diminuir.type = "button";
    diminuir.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, -1);
    });

    const quantidadeTexto = criarElementoLigfood(
      "span",
      "quantidade-carrinho",
      String(quantidade)
    );

    const aumentar = criarElementoLigfood("button", "botao botao-secundario", "+");
    aumentar.type = "button";
    aumentar.addEventListener("click", () => {
      alterarQuantidadeLigfood(indice, 1);
    });

    const remover = criarElementoLigfood(
      "button",
      "botao botao-remover",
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

    item.appendChild(informacoes);
    item.appendChild(controles);

    listaItens.appendChild(item);
  });

  area.appendChild(listaItens);

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = criarElementoLigfood("div", "resumo-carrinho");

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

  area.appendChild(resumo);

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

  formulario.addEventListener("submit", function(evento) {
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

  area.appendChild(formulario);
}

// ==================================================
// BLOCO 4 — ATUALIZAR CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 5 — ALTERAR QUANTIDADE
// INÍCIO
// ==================================================

function alterarQuantidadeLigfood(indice, alteracao) {
  const produto = window.carrinhoLigfood[indice];

  if (!produto) return;

  produto.quantidade = Number(produto.quantidade || 1) + alteracao;

  if (produto.quantidade <= 0) {
    window.carrinhoLigfood.splice(indice, 1);
  }

  mostrarCarrinhoLigfood();
}

// ==================================================
// BLOCO 5 — ALTERAR QUANTIDADE
// FIM
// ==================================================


// ==================================================
// BLOCO 6 — REMOVER PRODUTO DO CARRINHO
// INÍCIO
// ==================================================

function removerProdutoLigfood(indice) {
  window.carrinhoLigfood.splice(indice, 1);
  mostrarCarrinhoLigfood();
}

// ==================================================
// BLOCO 6 — REMOVER PRODUTO DO CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 7 — FINALIZAR PEDIDO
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

  const formulario = document.getElementById("formFinalizarPedido");
  const botao = formulario.querySelector('button[type="submit"]');
  const mensagem = document.getElementById("mensagemCarrinhoLigfood");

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
    const { data, error } = await banco
      .from("pedidos")
      .insert([pedido])
      .select();

    if (error) {
      throw error;
    }

    alert("Pedido enviado com sucesso! Obrigado por comprar no LIGFOOD.");

    window.carrinhoLigfood = [];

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
// BLOCO 7 — FINALIZAR PEDIDO
// FIM
// ==================================================


// ==================================================
// BLOCO 8 — CARREGAR RESTAURANTES E PRODUTOS
// INÍCIO
// ==================================================

async function carregarRestaurantes() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista) return;

  lista.classList.add("grade-cartoes");
  lista.innerHTML = "";

  const carregando = criarElementoLigfood(
    "p",
    "mensagem-carregamento",
    "Carregando restaurantes..."
  );

  lista.appendChild(carregando);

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

    if (error) {
      throw error;
    }

    lista.innerHTML = "";

    if (!restaurantes || restaurantes.length === 0) {
      const vazio = criarElementoLigfood(
        "p",
        "mensagem-vazia",
        "Nenhum restaurante ativo cadastrado no momento."
      );

      lista.appendChild(vazio);
      mostrarCarrinhoLigfood();
      return;
    }

    for (const restaurante of restaurantes) {
      const cartao = criarElementoLigfood(
        "article",
        "cartao cartao-restaurante"
      );

      const conteudo = criarElementoLigfood(
        "div",
        "cartao-conteudo"
      );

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

      const cardapio = criarElementoLigfood(
        "div",
        "cardapio"
      );

      const subtitulo = criarElementoLigfood(
        "h3",
        "",
        "Cardápio"
      );

      cardapio.appendChild(subtitulo);

      const { data: produtos, error: erroProdutos } = await banco
        .from("produtos")
        .select("*")
        .eq("restaurante_id", restaurante.id);

      if (erroProdutos) {
        throw erroProdutos;
      }

      if (!produtos || produtos.length === 0) {
        const semProdutos = criarElementoLigfood(
          "p",
          "mensagem-vazia",
          "Este restaurante ainda não possui produtos cadastrados."
        );

        cardapio.appendChild(semProdutos);

      } else {
        produtos.forEach(produto => {
          const item = criarElementoLigfood(
            "div",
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
            adicionarCarrinhoLigfood(restaurante, produto, botao);
          });

          item.appendChild(nome);
          item.appendChild(preco);
          item.appendChild(botao);

          cardapio.appendChild(item);
        });
      }

      conteudo.appendChild(cardapio);
      cartao.appendChild(conteudo);
      lista.appendChild(cartao);
    }

    mostrarCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao carregar LIGFOOD:", erro);

    lista.innerHTML = "";

    const mensagem = criarElementoLigfood(
      "p",
      "mensagem-erro",
      "Não foi possível carregar os restaurantes. Atualize a página e tente novamente."
    );

    lista.appendChild(mensagem);
  }
}

// ==================================================
// BLOCO 8 — CARREGAR RESTAURANTES E PRODUTOS
// FIM
// ==================================================


// ==================================================
// BLOCO 9 — ADICIONAR PRODUTO AO CARRINHO
// INÍCIO
// ==================================================

function adicionarCarrinhoLigfood(restaurante, produto, botao) {
  const carrinho = window.carrinhoLigfood;

  if (
    carrinho.length > 0 &&
    String(carrinho[0].restaurante_id) !== String(restaurante.id)
  ) {
    alert(
      "Seu carrinho já possui produtos de outro restaurante. Finalize ou esvazie o carrinho antes de escolher outro."
    );

    return;
  }

  const existente = carrinho.find(item =>
    String(item.produto_id) === String(produto.id)
  );

  if (existente) {
    existente.quantidade++;
  } else {
    carrinho.push({
      produto_id: produto.id,
      restaurante_id: restaurante.id,
      nome: produto.nome || "Produto",
      preco: Number(produto.preco || 0),
      quantidade: 1
    });
  }

  mostrarCarrinhoLigfood();

  if (botao) {
    botao.textContent = "Adicionado ✓";

    setTimeout(() => {
      botao.textContent = "Adicionar ao carrinho";
    }, 1200);
  }
}

// ==================================================
// BLOCO 9 — ADICIONAR PRODUTO AO CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 10 — INICIAR APLICATIVO
// INÍCIO
// ==================================================

function iniciarAplicativoLigfood() {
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
// BLOCO 10 — INICIAR APLICATIVO
// FIM
// ==================================================


// ==================================================
// FIM DO ARQUIVO APLICATIVO.JS
// ==================================================
