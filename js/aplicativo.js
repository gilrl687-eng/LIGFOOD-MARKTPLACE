
/* ==================================================
   LIGFOOD — APLICATIVO DO CLIENTE
   ARQUIVO: js/aplicativo.js
   VERSÃO: CARRINHO + IMAGENS + FILTRO REAL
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

function normalizarCategoriaLigfood(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function categoriaCorrespondeLigfood(categoriaProduto, categoriaSelecionada) {
  const produto = normalizarCategoriaLigfood(categoriaProduto);
  const selecionada = normalizarCategoriaLigfood(categoriaSelecionada);

  if (!produto || !selecionada) return false;

  const equivalencias = {
    "hamburguer": ["hamburguer", "hamburgueres", "lanche", "lanches"],
    "pizza": ["pizza", "pizzas"],
    "frango": ["frango", "frangos", "aves"],
    "marmitex": ["marmitex", "marmita", "marmitas"],
    "saladas": ["salada", "saladas"],
    "sobremesas": ["sobremesa", "sobremesas", "doce", "doces"]
  };

  const grupo = equivalencias[selecionada] || [selecionada];

  return grupo.some(categoria =>
    produto === categoria ||
    produto.includes(categoria)
  );
}

// ==================================================
// BLOCO 2 — FUNÇÕES AUXILIARES
// FIM
// ==================================================


// ==================================================
// BLOCO 3 — CRIAR IMAGENS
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

  if (tipo === "capa") {
    area.style.width = "100%";
    area.style.height = "180px";
    area.style.marginBottom = "15px";
    area.style.borderRadius = "14px";
  }

  if (tipo === "produto") {
    area.style.width = "100%";
    area.style.height = "150px";
    area.style.marginBottom = "12px";
  }

  if (tipo === "logo") {
    area.classList.add("logo-restaurante");
    area.style.width = "100px";
    area.style.height = "100px";
    area.style.minWidth = "100px";
    area.style.minHeight = "100px";
    area.style.borderRadius = "50%";
    area.style.margin = "0 auto 12px";
    area.style.background = "#ffffff";
    area.style.border = "2px solid #168a45";
  }

  const alternativa = document.createElement("span");
  alternativa.textContent = "LIGFOOD";
  alternativa.style.color = "#168a45";
  alternativa.style.fontWeight = "bold";
  alternativa.style.fontSize = "15px";

  area.appendChild(alternativa);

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
// BLOCO 3 — CRIAR IMAGENS
// FIM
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
// BLOCO 4 — PREPARAR CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 5 — ATUALIZAR BARRA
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

  informacoes.appendChild(
    criarElementoLigfood(
      "span",
      "barra-carrinho-quantidade",
      quantidade + (quantidade === 1 ? " produto" : " produtos")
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
// BLOCO 5 — ATUALIZAR BARRA
// FIM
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

  if (painel) painel.hidden = true;
}

// ==================================================
// BLOCO 6 — ABRIR E FECHAR CARRINHO
// FIM
// ==================================================


// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE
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

function removerProdutoLigfood(indice) {
  window.carrinhoLigfood.splice(indice, 1);
  mostrarCarrinhoLigfood();
}

// ==================================================
// BLOCO 7 — ALTERAR QUANTIDADE
// FIM
// ==================================================





// ==================================================
// BLOCO 8 — MOSTRAR CARRINHO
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

  cabecalho.appendChild(
    criarElementoLigfood("h2", "", "Meu carrinho")
  );

  const fechar = criarElementoLigfood(
    "button",
    "botao-fechar-carrinho",
    "×"
  );

  fechar.type = "button";
  fechar.setAttribute("aria-label", "Fechar carrinho");
  fechar.addEventListener("click", fecharCarrinhoLigfood);

  cabecalho.appendChild(fechar);
  conteudo.appendChild(cabecalho);

  if (window.carrinhoLigfood.length === 0) {
    conteudo.appendChild(
      criarElementoLigfood(
        "p",
        "carrinho-vazio",
        "Seu carrinho está vazio. Escolha um produto para começar!"
      )
    );

    area.appendChild(fundo);
    area.appendChild(conteudo);
    return;
  }

  conteudo.appendChild(
    criarElementoLigfood(
      "p",
      "nome-restaurante-carrinho",
      "Pedido de: " +
      (window.carrinhoLigfood[0].restaurante_nome || "Restaurante")
    )
  );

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

    const item = criarElementoLigfood("div", "item-carrinho");

    const informacoes = criarElementoLigfood(
      "div",
      "item-carrinho-info"
    );

    informacoes.appendChild(
      criarElementoLigfood(
        "strong",
        "item-carrinho-nome",
        produto.nome
      )
    );

    informacoes.appendChild(
      criarElementoLigfood(
        "span",
        "item-carrinho-preco",
        dinheiroLigfood(preco) + " cada"
      )
    );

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

    item.appendChild(informacoes);
    item.appendChild(controles);

    item.appendChild(
      criarElementoLigfood(
        "strong",
        "total-item-carrinho",
        dinheiroLigfood(totalProduto)
      )
    );

    listaItens.appendChild(item);
  });

  conteudo.appendChild(listaItens);

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = criarElementoLigfood(
    "div",
    "resumo-carrinho"
  );

  resumo.appendChild(
    criarElementoLigfood(
      "p",
      "linha-resumo",
      "Subtotal: " + dinheiroLigfood(subtotal)
    )
  );

  resumo.appendChild(
    criarElementoLigfood(
      "p",
      "linha-resumo",
      "Entrega: " + dinheiroLigfood(frete)
    )
  );

  resumo.appendChild(
    criarElementoLigfood(
      "p",
      "total-carrinho",
      "Total: " + dinheiroLigfood(total)
    )
  );

  conteudo.appendChild(resumo);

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
// BLOCO 8 — MOSTRAR CARRINHO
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

  const botao = formulario.querySelector(
    'button[type="submit"]'
  );

  const mensagem = document.getElementById(
    "mensagemCarrinhoLigfood"
  );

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

  if (!lista) {
    console.error("LIGFOOD: Área listaRestaurantes não encontrada.");
    return;
  }

  lista.classList.add("grade-cartoes");
  lista.innerHTML = "";

  lista.appendChild(
    criarElementoLigfood("p", "mensagem-carregamento", "Carregando restaurantes...")
  );

  try {
    // Aguarda o Supabase ficar disponível
    let tentativas = 0;

    while (!window.bancoLigfood && tentativas < 40) {
      await new Promise(resolve => setTimeout(resolve, 250));
      tentativas++;
    }

    const banco = window.bancoLigfood;

    if (!banco) {
      throw new Error("Conexão com o Supabase não encontrada.");
    }

    // Busca restaurantes ativos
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

      configurarFiltrosCategoriaLigfood(lista);
      mostrarCarrinhoLigfood();
      return;
    }

    // Monta cada restaurante
    for (const restaurante of restaurantes) {

      // Busca os produtos ativos deste restaurante
      const { data: produtos, error: erroProdutos } = await banco
        .from("produtos")
        .select("*")
        .eq("restaurante_id", restaurante.id)
        .eq("ativo", true)
        .order("nome");

      if (erroProdutos) {
        console.error(
          "Erro ao carregar produtos do restaurante:",
          restaurante.nome,
          erroProdutos
        );
        continue;
      }

      // Cria o cartão do restaurante
      const cartao = criarElementoLigfood("article", "cartao-restaurante");

      // Guarda os produtos no cartão para o filtro real
      cartao._produtosLigfood = produtos || [];

      // Logo do restaurante
      const logo = criarImagemLigfood(
        restaurante.logo_url || restaurante.imagem_url,
        restaurante.nome || "Restaurante"
      );

      if (logo) {
        logo.classList.add("logo-restaurante");
        cartao.appendChild(logo);
      }

      // Nome
      const nome = criarElementoLigfood(
        "h2",
        "nome-restaurante",
        restaurante.nome || "Restaurante"
      );

      cartao.appendChild(nome);

      // Descrição
      if (restaurante.descricao) {
        cartao.appendChild(
          criarElementoLigfood(
            "p",
            "descricao-restaurante",
            restaurante.descricao
          )
        );
      }

      // Categoria informativa
      if (restaurante.categoria) {
        cartao.appendChild(
          criarElementoLigfood(
            "p",
            "categoria-restaurante",
            restaurante.categoria
          )
        );
      }

      // Botão para abrir o cardápio
      const botaoCardapio = criarElementoLigfood(
        "button",
        "botao-cardapio",
        "VER CARDÁPIO"
      );

      botaoCardapio.type = "button";

      // Área do cardápio
      const cardapio = criarElementoLigfood("div", "cardapio-restaurante");
      cardapio.hidden = true;

      // Capa do restaurante
      const capa = criarImagemLigfood(
        restaurante.capa_url,
        restaurante.nome || "Capa do restaurante"
      );

      if (capa) {
        capa.classList.add("capa-restaurante");
        cardapio.appendChild(capa);
      }

      cardapio.appendChild(
        criarElementoLigfood(
          "h3",
          "titulo-cardapio",
          "Cardápio"
        )
      );

      // Produtos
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

          const item = criarElementoLigfood("div", "produto-card");

          const imagemProduto = criarImagemLigfood(
            produto.imagem_url,
            produto.nome || "Produto"
          );

          if (imagemProduto) {
            imagemProduto.classList.add("imagem-produto");
            item.appendChild(imagemProduto);
          }

          const informacoes = criarElementoLigfood("div", "informacoes-produto");

          informacoes.appendChild(
            criarElementoLigfood(
              "h4",
              "nome-produto",
              produto.nome || "Produto"
            )
          );

          if (produto.descricao) {
            informacoes.appendChild(
              criarElementoLigfood(
                "p",
                "descricao-produto",
                produto.descricao
              )
            );
          }

          informacoes.appendChild(
            criarElementoLigfood(
              "p",
              "preco-produto",
              dinheiroLigfood(produto.preco)
            )
          );

          const botaoAdicionar = criarElementoLigfood(
            "button",
            "botao-adicionar",
            "Adicionar ao carrinho"
          );

          botaoAdicionar.type = "button";

          botaoAdicionar.addEventListener("click", () => {
            adicionarCarrinhoLigfood(
              restaurante,
              produto,
              botaoAdicionar
            );
          });

          informacoes.appendChild(botaoAdicionar);
          item.appendChild(informacoes);
          cardapio.appendChild(item);
        });
      }

      // Botão para voltar à lista de restaurantes
      const botaoVoltar = criarElementoLigfood(
        "button",
        "botao-voltar-restaurantes",
        "← VOLTAR AOS RESTAURANTES"
      );

      botaoVoltar.type = "button";

      botaoVoltar.addEventListener("click", () => {
        cardapio.hidden = true;
        botaoCardapio.hidden = false;

        lista.querySelectorAll(".cartao-restaurante").forEach(outroCartao => {
          outroCartao.hidden = false;
        });

        cartao.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      });

      cardapio.appendChild(botaoVoltar);

      botaoCardapio.addEventListener("click", () => {
        lista.querySelectorAll(".cartao-restaurante").forEach(outroCartao => {
          outroCartao.hidden = outroCartao !== cartao;
        });

        botaoCardapio.hidden = true;
        cardapio.hidden = false;

        cartao.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      });

      cartao.appendChild(botaoCardapio);
      cartao.appendChild(cardapio);
      lista.appendChild(cartao);
    }

    // Configura os filtros depois de criar os cartões
    configurarFiltrosCategoriaLigfood(lista);

    mostrarCarrinhoLigfood();

    console.log(
      "LIGFOOD: Restaurantes carregados:",
      lista.querySelectorAll(".cartao-restaurante").length
    );

  } catch (erro) {
    console.error("LIGFOOD: Erro ao carregar restaurantes:", erro);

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
// BLOCO 10 — FIM
// ==================================================


// ==================================================
// BLOCO 11 — FILTRO REAL DAS CATEGORIAS
// INÍCIO
// ==================================================

function configurarFiltrosCategoriaLigfood(lista) {
  const areaCategorias = document.getElementById("categorias");

  if (!areaCategorias || !lista) {
    console.warn("LIGFOOD: Área de categorias ou restaurantes não encontrada.");
    return;
  }

  const botoes = areaCategorias.querySelectorAll("[data-categoria]");

  function aplicarFiltro(categoriaSelecionada) {
    window.categoriaSelecionadaLigfood = categoriaSelecionada;

    // Marca visualmente a categoria selecionada
    botoes.forEach(botao => {
      const categoriaBotao = botao.dataset.categoria || "todos";

      botao.classList.toggle(
        "ativa",
        normalizarCategoriaLigfood(categoriaBotao) ===
        normalizarCategoriaLigfood(categoriaSelecionada)
      );
    });

    // Filtra os restaurantes pelos produtos que possuem a categoria
    const cartoes = lista.querySelectorAll(".cartao-restaurante");

    cartoes.forEach(cartao => {
      const todos = normalizarCategoriaLigfood(categoriaSelecionada) === "todos";

      const produtos = cartao._produtosLigfood || [];

      const encontrouProduto = produtos.some(produto => {
        return categoriaCorrespondeLigfood(
          produto.categoria,
          categoriaSelecionada
        );
      });

      cartao.hidden = !todos && !encontrouProduto;

      // Fecha o cardápio ao trocar de categoria
      const cardapio = cartao.querySelector(".cardapio-restaurante");
      const botaoCardapio = cartao.querySelector(".botao-cardapio");

      if (cardapio) cardapio.hidden = true;
      if (botaoCardapio) botaoCardapio.hidden = false;
    });
  }

  // Liga cada botão ao filtro
  botoes.forEach(botao => {
    botao.addEventListener("click", () => {
      const categoria = botao.dataset.categoria || "todos";
      aplicarFiltro(categoria);
    });
  });

  // Começa mostrando todos os restaurantes
  aplicarFiltro("todos");
}

// ==================================================
// BLOCO 11 — FIM
// ==================================================


// ==================================================
// BLOCO 12 — ADICIONAR PRODUTO AO CARRINHO
// INÍCIO
// ==================================================

function adicionarCarrinhoLigfood(restaurante, produto, botao) {
  const carrinho = window.carrinhoLigfood;

  // Impede misturar produtos de restaurantes diferentes
  if (
    carrinho.length > 0 &&
    String(carrinho[0].restaurante_id) !== String(restaurante.id)
  ) {
    alert(
      "Seu carrinho já possui produtos de outro restaurante. Finalize ou esvazie o carrinho antes de escolher outro restaurante."
    );
    return;
  }

  // Verifica se o produto já está no carrinho
  const existente = carrinho.find(item => {
    return String(item.produto_id) === String(produto.id);
  });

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

  if (botao) {
    botao.textContent = "Adicionado ✓";

    setTimeout(() => {
      botao.textContent = "Adicionar ao carrinho";
    }, 1200);
  }
}

// ==================================================
// BLOCO 12 — FIM
// ==================================================


// ==================================================
// BLOCO 13 — INICIALIZAR APLICATIVO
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
// BLOCO 13 — FIM
// ==================================================


// ==================================================
// FIM DO ARQUIVO js/aplicativo.js
// ==================================================

