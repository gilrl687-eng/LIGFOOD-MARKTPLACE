// ============================================
// LIGFOOD — APLICATIVO DO CLIENTE
// ARQUIVO: js/aplicativo.js
// VERSÃO CORRIGIDA
// ============================================


// ============================================
// INÍCIO: CONFIGURAÇÕES DO CARRINHO
// ============================================

window.carrinhoLigfood = window.carrinhoLigfood || [];

const FRETE_LIGFOOD = 5.00;

// INÍCIO: FORMATAR VALORES EM REAIS
function dinheiroLigfood(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}
// FIM: FORMATAR VALORES EM REAIS

// FIM: CONFIGURAÇÕES DO CARRINHO


// ============================================
// INÍCIO: MOSTRAR CARRINHO
// ============================================

function mostrarCarrinhoLigfood() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista) return;

  let area = document.getElementById("carrinhoLigfood");

  if (!area) {
    area = document.createElement("section");
    area.id = "carrinhoLigfood";
    area.style.padding = "15px";
    area.style.marginTop = "20px";
    area.style.border = "1px solid #ccc";
    area.style.borderRadius = "10px";

    lista.insertAdjacentElement("afterend", area);
  }

  area.innerHTML = "<h2>🛒 Meu carrinho</h2>";

  const itens = window.carrinhoLigfood;

  if (itens.length === 0) {
    area.innerHTML += "<p>Seu carrinho está vazio.</p>";
    return;
  }

  const restauranteId = itens[0].restauranteId;

  let subtotal = 0;

  // INÍCIO: MOSTRAR ITENS DO CARRINHO
  itens.forEach(function(produto, indice) {
    subtotal += Number(produto.preco) * Number(produto.quantidade);

    const linha = document.createElement("div");
    linha.style.padding = "10px";
    linha.style.borderBottom = "1px solid #ddd";

    const nome = document.createElement("p");
    nome.textContent =
      produto.nome + " — " + dinheiroLigfood(produto.preco);

    const quantidade = document.createElement("p");
    quantidade.textContent =
      "Quantidade: " + produto.quantidade;

    const diminuir = document.createElement("button");
    diminuir.type = "button";
    diminuir.textContent = "−";

    diminuir.onclick = function() {
      produto.quantidade--;

      if (produto.quantidade <= 0) {
        itens.splice(indice, 1);
      }

      mostrarCarrinhoLigfood();
    };

    const aumentar = document.createElement("button");
    aumentar.type = "button";
    aumentar.textContent = "+";

    aumentar.onclick = function() {
      produto.quantidade++;
      mostrarCarrinhoLigfood();
    };

    const remover = document.createElement("button");
    remover.type = "button";
    remover.textContent = "Remover";

    remover.onclick = function() {
      itens.splice(indice, 1);
      mostrarCarrinhoLigfood();
    };

    linha.appendChild(nome);
    linha.appendChild(quantidade);
    linha.appendChild(diminuir);
    linha.appendChild(aumentar);
    linha.appendChild(remover);

    area.appendChild(linha);
  });
  // FIM: MOSTRAR ITENS DO CARRINHO

  // INÍCIO: CALCULAR TOTAL
  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = document.createElement("div");

  resumo.innerHTML =
    "<p>Subtotal: " + dinheiroLigfood(subtotal) + "</p>" +
    "<p>Entrega: " + dinheiroLigfood(frete) + "</p>" +
    "<h3>Total: " + dinheiroLigfood(total) + "</h3>";

  area.appendChild(resumo);
  // FIM: CALCULAR TOTAL

  // INÍCIO: FORMULÁRIO DE FINALIZAÇÃO
  const formulario = document.createElement("form");
  formulario.id = "formFinalizarPedido";

  formulario.innerHTML = `
    <h3>Finalizar pedido</h3>

    <label>Nome completo</label>
    <input
      id="clienteNome"
      type="text"
      required
      placeholder="Seu nome"
      style="display:block;width:100%;margin:8px 0;padding:10px;"
    >

    <label>Telefone</label>
    <input
      id="clienteTelefone"
      type="tel"
      required
      placeholder="Seu telefone"
      style="display:block;width:100%;margin:8px 0;padding:10px;"
    >

    <!-- INÍCIO: ENDEREÇO DE ENTREGA SEPARADO -->

    <label>Rua</label>
    <input
      id="clienteRua"
      type="text"
      required
      placeholder="Nome da rua"
      style="display:block;width:100%;margin:8px 0;padding:10px;"
    >

    <label>Número</label>
    <input
      id="clienteNumero"
      type="text"
      required
      placeholder="Número da residência"
      style="display:block;width:100%;margin:8px 0;padding:10px;"
    >

    <label>Bairro</label>
    <input
      id="clienteBairro"
      type="text"
      required
      placeholder="Seu bairro"
      style="display:block;width:100%;margin:8px 0;padding:10px;"
    >

    <label>Complemento (opcional)</label>
    <input
      id="clienteComplemento"
      type="text"
      placeholder="Casa, apartamento, bloco..."
      style="display:block;width:100%;margin:8px 0;padding:10px;"
    >

    <!-- FIM: ENDEREÇO DE ENTREGA SEPARADO -->

    <label>Forma de pagamento</label>
    <select
      id="clientePagamento"
      required
      style="display:block;width:100%;margin:8px 0;padding:10px;"
    >
      <option value="Pix">Pix</option>
      <option value="Dinheiro">Dinheiro</option>
    </select>

    <label>Observações</label>
    <textarea
      id="clienteObservacoes"
      placeholder="Alguma informação adicional?"
      style="display:block;width:100%;margin:8px 0;padding:10px;"
    ></textarea>

    <button
      type="submit"
      style="width:100%;padding:14px;margin-top:12px;"
    >
      FINALIZAR PEDIDO
    </button>
  `;

  area.appendChild(formulario);

  formulario.onsubmit = async function(evento) {
    evento.preventDefault();

    await finalizarPedidoLigfood(
      restauranteId,
      subtotal,
      frete,
      total
    );
  };
  // FIM: FORMULÁRIO DE FINALIZAÇÃO
}

// FIM: MOSTRAR CARRINHO


// ============================================
// INÍCIO: FINALIZAR E SALVAR PEDIDO
// ============================================

async function finalizarPedidoLigfood(
  restauranteId,
  subtotal,
  frete,
  total
) {
  const banco = window.bancoLigfood;

  if (!banco) {
    alert("Erro de conexão com o banco de dados.");
    return;
  }

  // INÍCIO: LER DADOS DO CLIENTE
  const nome = document.getElementById("clienteNome").value.trim();

  const telefone = document.getElementById("clienteTelefone").value.trim();

  const rua = document.getElementById("clienteRua").value.trim();

  const numero = document.getElementById("clienteNumero").value.trim();

  const bairro = document.getElementById("clienteBairro").value.trim();

  const complemento = document.getElementById("clienteComplemento").value.trim();

  const pagamento = document.getElementById("clientePagamento").value;

  const observacoes = document.getElementById("clienteObservacoes").value.trim();

  const endereco = [
    rua,
    "Nº " + numero,
    bairro,
    complemento
  ].filter(Boolean).join(", ");
  // FIM: LER DADOS DO CLIENTE

  // INÍCIO: VALIDAR DADOS
  if (!nome || !telefone || !rua || !numero || !bairro) {
    alert("Preencha nome, telefone, rua, número e bairro.");
    return;
  }

  if (window.carrinhoLigfood.length === 0) {
    alert("Seu carrinho está vazio.");
    return;
  }
  // FIM: VALIDAR DADOS

  // INÍCIO: ORGANIZAR PRODUTOS DO PEDIDO
  const itensPedido = window.carrinhoLigfood.map(function(item) {
    return {
      produto_id: item.produtoId,
      nome: item.nome,
      preco: Number(item.preco),
      quantidade: Number(item.quantidade)
    };
  });
  // FIM: ORGANIZAR PRODUTOS DO PEDIDO

  // INÍCIO: MONTAR PEDIDO PARA O SUPABASE
  const pedido = {
    restaurante_id: restauranteId,
    nome_cliente: nome,
    telefone_cliente: telefone,
    endereco_entrega: endereco,
    itens: itensPedido,
    subtotal: subtotal,
    taxa_entrega: frete,
    desconto: 0,
    total: total,
    forma_pagamento: pagamento,
    observacoes: observacoes,
    status: "pending"
  };
  // FIM: MONTAR PEDIDO PARA O SUPABASE

  // INÍCIO: ENVIAR PEDIDO
  const botao = document.querySelector(
    "#formFinalizarPedido button[type='submit']"
  );

  if (botao) {
    botao.disabled = true;
    botao.textContent = "ENVIANDO PEDIDO...";
  }

  try {
    const resultado = await banco
      .from("pedidos")
      .insert([pedido]);

    if (resultado.error) {
      throw resultado.error;
    }

    alert("Pedido enviado com sucesso!");

    window.carrinhoLigfood = [];

    mostrarCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao salvar pedido:", erro);

    alert(
      "Não foi possível enviar o pedido: " +
      (erro.message || "Erro desconhecido.")
    );

    if (botao) {
      botao.disabled = false;
      botao.textContent = "FINALIZAR PEDIDO";
    }
  }
  // FIM: ENVIAR PEDIDO
}

// FIM: FINALIZAR E SALVAR PEDIDO


// ============================================
// INÍCIO: CARREGAR RESTAURANTES E CARDÁPIOS
// ============================================

async function carregarRestaurantes() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista) return;

  lista.textContent = "Conectando ao LIGFOOD...";

  // INÍCIO: AGUARDAR CONEXÃO COM SUPABASE
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    if (window.bancoLigfood) break;

    await new Promise(function(resolve) {
      setTimeout(resolve, 250);
    });
  }

  if (!window.bancoLigfood) {
    lista.textContent =
      "Erro: conexão com o Supabase não inicializada.";
    return;
  }
  // FIM: AGUARDAR CONEXÃO COM SUPABASE

  lista.textContent = "Carregando restaurantes...";

  try {
    // INÍCIO: CONSULTAR RESTAURANTES
    const resultado = await window.bancoLigfood
      .from("restaurantes")
      .select("*")
      .eq("ativo", true)
      .order("nome");

    if (resultado.error) {
      throw resultado.error;
    }

    const restaurantes = resultado.data || [];

    lista.innerHTML = "";

    if (restaurantes.length === 0) {
      lista.textContent = "Nenhum restaurante ativo cadastrado.";
      mostrarCarrinhoLigfood();
      return;
    }
    // FIM: CONSULTAR RESTAURANTES

    // INÍCIO: MOSTRAR RESTAURANTES
    for (const restaurante of restaurantes) {
      const cartao = document.createElement("article");
      cartao.className = "cartao";

      const titulo = document.createElement("h2");
      titulo.textContent = restaurante.nome || "Restaurante";

      const descricao = document.createElement("p");
      descricao.textContent = restaurante.descricao || "";

      cartao.appendChild(titulo);
      cartao.appendChild(descricao);

      // INÍCIO: MONTAR CARDÁPIO
      const cardapio = document.createElement("div");
      cardapio.className = "cardapio";

      const subtitulo = document.createElement("h3");
      subtitulo.textContent = "Cardápio";

      cardapio.appendChild(subtitulo);

      try {
        // INÍCIO: CONSULTAR PRODUTOS
        const resultadoProdutos = await window.bancoLigfood
          .from("produtos")
          .select("*")
          .eq("restaurante_id", restaurante.id);

        if (resultadoProdutos.error) {
          throw resultadoProdutos.error;
        }

        const produtos = resultadoProdutos.data || [];

        if (produtos.length === 0) {
          cardapio.appendChild(
            document.createTextNode("Nenhum produto cadastrado.")
          );
        }
        // FIM: CONSULTAR PRODUTOS

        // INÍCIO: MOSTRAR PRODUTOS
        produtos.forEach(function(produto) {
          const item = document.createElement("div");
          item.className = "produto";

          const nome = document.createElement("h4");
          nome.textContent = produto.nome || "Produto";

          const preco = document.createElement("p");
          preco.textContent = dinheiroLigfood(produto.preco);

          const botao = document.createElement("button");
          botao.type = "button";
          botao.textContent = "Adicionar ao carrinho";

          botao.onclick = function() {
            // INÍCIO: IMPEDIR MISTURA DE RESTAURANTES
            if (
              window.carrinhoLigfood.length > 0 &&
              String(window.carrinhoLigfood[0].restauranteId) !==
              String(restaurante.id)
            ) {
              alert(
                "Finalize ou esvazie o carrinho antes de comprar em outro restaurante."
              );
              return;
            }
            // FIM: IMPEDIR MISTURA DE RESTAURANTES

            // INÍCIO: ADICIONAR PRODUTO
            const existente = window.carrinhoLigfood.find(
              function(itemCarrinho) {
                return String(itemCarrinho.produtoId) ===
                  String(produto.id);
              }
            );

            if (existente) {
              existente.quantidade++;
            } else {
              window.carrinhoLigfood.push({
                produtoId: produto.id,
                restauranteId: restaurante.id,
                nome: produto.nome,
                preco: Number(produto.preco),
                quantidade: 1
              });
            }

            mostrarCarrinhoLigfood();

            botao.textContent = "Adicionado ✓";
            // FIM: ADICIONAR PRODUTO
          };

          item.appendChild(nome);
          item.appendChild(preco);
          item.appendChild(botao);

          cardapio.appendChild(item);
        });
        // FIM: MOSTRAR PRODUTOS

      } catch (erroProdutos) {
        console.error("Erro ao carregar produtos:", erroProdutos);

        const aviso = document.createElement("p");

        aviso.textContent =
          "Não foi possível carregar os produtos: " +
          erroProdutos.message;

        cardapio.appendChild(aviso);
      }
      // FIM: MONTAR CARDÁPIO

      cartao.appendChild(cardapio);
      lista.appendChild(cartao);
    }
    // FIM: MOSTRAR RESTAURANTES

    mostrarCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao carregar restaurantes:", erro);

    lista.textContent =
      "Falha no carregamento: " +
      (erro.message || "Erro desconhecido.");
  }
}

// FIM: CARREGAR RESTAURANTES E CARDÁPIOS


// ============================================
// INÍCIO: INICIAR APLICATIVO
// ============================================

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    carregarRestaurantes
  );
} else {
  carregarRestaurantes();
}

// FIM: INICIAR APLICATIVO

// ============================================
// FIM DO ARQUIVO aplicativo.js
// ============================================
