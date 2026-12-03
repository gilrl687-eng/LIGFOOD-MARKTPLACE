// ============================================
// LIGFOOD — APLICATIVO DO CLIENTE
// ARQUIVO: js/aplicativo.js
// ============================================

// INÍCIO: CONFIGURAÇÕES DO CARRINHO
window.carrinhoLigfood = window.carrinhoLigfood || [];

const FRETE_LIGFOOD = 5.00;

function dinheiroLigfood(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}
// FIM: CONFIGURAÇÕES DO CARRINHO


// INÍCIO: MOSTRAR CARRINHO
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

  itens.forEach(function(produto, indice) {
    subtotal += produto.preco * produto.quantidade;

    const linha = document.createElement("div");
    linha.style.padding = "10px";
    linha.style.borderBottom = "1px solid #ddd";

    const nome = document.createElement("p");
    nome.textContent = produto.nome + " — " +
      dinheiroLigfood(produto.preco);

    const quantidade = document.createElement("p");
    quantidade.textContent = "Quantidade: " + produto.quantidade;

    const diminuir = document.createElement("button");
    diminuir.textContent = "−";
    diminuir.onclick = function() {
      produto.quantidade--;

      if (produto.quantidade <= 0) {
        itens.splice(indice, 1);
      }

      mostrarCarrinhoLigfood();
    };

    const aumentar = document.createElement("button");
    aumentar.textContent = "+";
    aumentar.onclick = function() {
      produto.quantidade++;
      mostrarCarrinhoLigfood();
    };

    const remover = document.createElement("button");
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

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = document.createElement("div");
  resumo.innerHTML =
    "<p>Subtotal: " + dinheiroLigfood(subtotal) + "</p>" +
    "<p>Entrega: " + dinheiroLigfood(frete) + "</p>" +
    "<h3>Total: " + dinheiroLigfood(total) + "</h3>";

  area.appendChild(resumo);

  // INÍCIO: FORMULÁRIO DE FINALIZAÇÃO
  const formulario = document.createElement("form");
  formulario.id = "formFinalizarPedido";

  formulario.innerHTML = `
    <h3>Finalizar pedido</h3>

    <label>Nome completo</label>
    <input id="clienteNome" type="text" required
      placeholder="Seu nome" style="display:block;width:100%;margin:8px 0;padding:10px;">

    <label>Telefone</label>
    <input id="clienteTelefone" type="tel" required
      placeholder="Seu telefone" style="display:block;width:100%;margin:8px 0;padding:10px;">

    <label>Endereço de entrega</label>
    <textarea id="clienteEndereco" required
      placeholder="Rua, número, bairro e complemento"
      style="display:block;width:100%;margin:8px 0;padding:10px;"></textarea>

    <label>Forma de pagamento</label>
    <select id="clientePagamento" required
      style="display:block;width:100%;margin:8px 0;padding:10px;">
      <option value="Pix">Pix</option>
      <option value="Dinheiro">Dinheiro</option>
    </select>

    <label>Observações</label>
    <textarea id="clienteObservacoes"
      placeholder="Alguma informação adicional?"
      style="display:block;width:100%;margin:8px 0;padding:10px;"></textarea>

    <button type="submit"
      style="width:100%;padding:14px;margin-top:12px;">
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


// INÍCIO: FINALIZAR E SALVAR PEDIDO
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

  const nome = document.getElementById("clienteNome").value.trim();
  const telefone = document.getElementById("clienteTelefone").value.trim();
  const endereco = document.getElementById("clienteEndereco").value.trim();
  const pagamento = document.getElementById("clientePagamento").value;
  const observacoes = document.getElementById("clienteObservacoes").value.trim();

  if (!nome || !telefone || !endereco) {
    alert("Preencha seu nome, telefone e endereço.");
    return;
  }

  const itensPedido = window.carrinhoLigfood.map(function(item) {
    return {
      produto_id: item.produtoId,
      nome: item.nome,
      preco: item.preco,
      quantidade: item.quantidade
    };
  });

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
    "observações": observacoes,
    status: "pending"
  };

  const botao = document.querySelector(
    "#formFinalizarPedido button[type='submit']"
  );

  if (botao) {
    botao.disabled = true;
    botao.textContent = "ENVIANDO PEDIDO...";
  }

  const { error } = await banco
    .from("pedidos")
    .insert([pedido]);

  if (error) {
    console.error("Erro ao salvar pedido:", error);

    alert("Não foi possível enviar o pedido: " + error.message);

    if (botao) {
      botao.disabled = false;
      botao.textContent = "FINALIZAR PEDIDO";
    }

    return;
  }

  alert("Pedido enviado com sucesso!");

  window.carrinhoLigfood = [];
  mostrarCarrinhoLigfood();
}
// FIM: FINALIZAR E SALVAR PEDIDO


// INÍCIO: CARREGAR RESTAURANTES E CARDÁPIOS
async function carregarRestaurantes() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista || !window.bancoLigfood) {
    if (lista) lista.textContent = "Erro de conexão com o banco.";
    return;
  }

  lista.textContent = "Carregando restaurantes...";
  console.log("TESTE LIGFOOD: iniciou carregamento");

  try {
    const { data: restaurantes, error } = await window.bancoLigfood
      .from("restaurantes")
      .select("*")
      .eq("ativo", true)
      .order("nome");

    if (error) throw error;
    console.log("LIGFOOD: restaurantes carregados", restaurantes);

    lista.innerHTML = "";

    if (!restaurantes || restaurantes.length === 0) {
      lista.textContent = "Nenhum restaurante cadastrado.";
      mostrarCarrinhoLigfood();
      return;
    }

    for (const restaurante of restaurantes) {
      const cartao = document.createElement("article");
      cartao.className = "cartao";

      const titulo = document.createElement("h2");
      titulo.textContent = restaurante.nome || "Restaurante";

      const descricao = document.createElement("p");
      descricao.textContent = restaurante.descricao || "";

      cartao.appendChild(titulo);
      cartao.appendChild(descricao);

      // INÍCIO: BUSCAR PRODUTOS
      const { data: produtos, error: erroProdutos } =
        await window.bancoLigfood
          .from("produtos")
          .select("*")
          .eq("restaurante_id", restaurante.id);

      const cardapio = document.createElement("div");
      cardapio.className = "cardapio";

      const subtitulo = document.createElement("h3");
      subtitulo.textContent = "Cardápio";
      cardapio.appendChild(subtitulo);

      if (erroProdutos) {
        const aviso = document.createElement("p");
        aviso.textContent = "Erro ao carregar produtos: " + erroProdutos.message;
        cardapio.appendChild(aviso);

      } else if (!produtos || produtos.length === 0) {
        const aviso = document.createElement("p");
        aviso.textContent = "Nenhum produto cadastrado.";
        cardapio.appendChild(aviso);

      } else {
        produtos.forEach(function(produto) {
          const item = document.createElement("div");
          item.className = "produto";

          const nome = document.createElement("h4");
          nome.textContent = produto.nome || "Produto";

          const preco = document.createElement("p");
          preco.textContent = dinheiroLigfood(produto.preco);

          const botao = document.createElement("button");
          botao.textContent = "Adicionar ao carrinho";

          botao.onclick = function() {
            if (
              window.carrinhoLigfood.length > 0 &&
              window.carrinhoLigfood[0].restauranteId !== restaurante.id
            ) {
              alert("Finalize ou esvazie o carrinho antes de comprar em outro restaurante.");
              return;
            }

            const existente = window.carrinhoLigfood.find(function(item) {
              return item.produtoId === produto.id;
            });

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
          };

          item.appendChild(nome);
          item.appendChild(preco);
          item.appendChild(botao);
          cardapio.appendChild(item);
        });
      }

      cartao.appendChild(cardapio);
      lista.appendChild(cartao);
      // FIM: BUSCAR PRODUTOS
    }

    mostrarCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao carregar restaurantes:", erro);
    lista.textContent = "Erro ao carregar restaurantes: " + erro.message;
  }
}
// FIM: CARREGAR RESTAURANTES E CARDÁPIOS
[3/12 03:09] Gil: // ============================================
// LIGFOOD — APLICATIVO DO CLIENTE
// ARQUIVO: js/aplicativo.js
// ============================================

// INÍCIO: CONFIGURAÇÕES DO CARRINHO
window.carrinhoLigfood = window.carrinhoLigfood || [];

const FRETE_LIGFOOD = 5.00;

function dinheiroLigfood(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}
// FIM: CONFIGURAÇÕES DO CARRINHO


// INÍCIO: MOSTRAR CARRINHO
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

  itens.forEach(function(produto, indice) {
    subtotal += produto.preco * produto.quantidade;

    const linha = document.createElement("div");
    linha.style.padding = "10px";
    linha.style.borderBottom = "1px solid #ddd";

    const nome = document.createElement("p");
    nome.textContent = produto.nome + " — " +
      dinheiroLigfood(produto.preco);

    const quantidade = document.createElement("p");
    quantidade.textContent = "Quantidade: " + produto.quantidade;

    const diminuir = document.createElement("button");
    diminuir.textContent = "−";
    diminuir.onclick = function() {
      produto.quantidade--;

      if (produto.quantidade <= 0) {
        itens.splice(indice, 1);
      }

      mostrarCarrinhoLigfood();
    };

    const aumentar = document.createElement("button");
    aumentar.textContent = "+";
    aumentar.onclick = function() {
      produto.quantidade++;
      mostrarCarrinhoLigfood();
    };

    const remover = document.createElement("button");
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

  const frete = FRETE_LIGFOOD;
  const total = subtotal + frete;

  const resumo = document.createElement("div");
  resumo.innerHTML =
    "<p>Subtotal: " + dinheiroLigfood(subtotal) + "</p>" +
    "<p>Entrega: " + dinheiroLigfood(frete) + "</p>" +
    "<h3>Total: " + dinheiroLigfood(total) + "</h3>";

  area.appendChild(resumo);

  // INÍCIO: FORMULÁRIO DE FINALIZAÇÃO
  const formulario = document.createElement("form");
  formulario.id = "formFinalizarPedido";

  formulario.innerHTML = `
    <h3>Finalizar pedido</h3>

    <label>Nome completo</label>
    <input id="clienteNome" type="text" required
      placeholder="Seu nome" style="display:block;width:100%;margin:8px 0;padding:10px;">

    <label>Telefone</label>
    <input id="clienteTelefone" type="tel" required
      placeholder="Seu telefone" style="display:block;width:100%;margin:8px 0;padding:10px;">

    <label>Endereço de entrega</label>
    <textarea id="clienteEndereco" required
      placeholder="Rua, número, bairro e complemento"
      style="display:block;width:100%;margin:8px 0;padding:10px;"></textarea>

    <label>Forma de pagamento</label>
    <select id="clientePagamento" required
      style="display:block;width:100%;margin:8px 0;padding:10px;">
      <option value="Pix">Pix</option>
      <option value="Dinheiro">Dinheiro</option>
    </select>

    <label>Observações</label>
    <textarea id="clienteObservacoes"
      placeholder="Alguma informação adicional?"
      style="display:block;width:100%;margin:8px 0;padding:10px;"></textarea>

    <button type="submit"
      style="width:100%;padding:14px;margin-top:12px;">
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


// INÍCIO: FINALIZAR E SALVAR PEDIDO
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

  const nome = document.getElementById("clienteNome").value.trim();
  const telefone = document.getElementById("clienteTelefone").value.trim();
  const endereco = document.getElementById("clienteEndereco").value.trim();
  const pagamento = document.getElementById("clientePagamento").value;
  const observacoes = document.getElementById("clienteObservacoes").value.trim();

  if (!nome || !telefone || !endereco) {
    alert("Preencha seu nome, telefone e endereço.");
    return;
  }

  const itensPedido = window.carrinhoLigfood.map(function(item) {
    return {
      produto_id: item.produtoId,
      nome: item.nome,
      preco: item.preco,
      quantidade: item.quantidade
    };
  });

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
    "observações": observacoes,
    status: "pending"
  };

  const botao = document.querySelector(
    "#formFinalizarPedido button[type='submit']"
  );

  if (botao) {
    botao.disabled = true;
    botao.textContent = "ENVIANDO PEDIDO...";
  }

  const { error } = await banco
    .from("pedidos")
    .insert([pedido]);

  if (error) {
    console.error("Erro ao salvar pedido:", error);

    alert("Não foi possível enviar o pedido: " + error.message);

    if (botao) {
      botao.disabled = false;
      botao.textContent = "FINALIZAR PEDIDO";
    }

    return;
  }

  alert("Pedido enviado com sucesso!");

  window.carrinhoLigfood = [];
  mostrarCarrinhoLigfood();
}
// FIM: FINALIZAR E SALVAR PEDIDO


// INÍCIO: CARREGAR RESTAURANTES E CARDÁPIOS
async function carregarRestaurantes() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista || !window.bancoLigfood) {
    if (lista) lista.textContent = "Erro de conexão com o banco.";
    return;
  }

  lista.textContent = "Carregando restaurantes...";

  try {
    const { data: restaurantes, error } = await window.bancoLigfood
      .from("restaurantes")
      .select("*")
      .eq("ativo", true)
      .order("nome");

    if (error) throw error;

    lista.innerHTML = "";

    if (!restaurantes || restaurantes.length === 0) {
      lista.textContent = "Nenhum restaurante cadastrado.";
      mostrarCarrinhoLigfood();
      return;
    }

    for (const restaurante of restaurantes) {
      const cartao = document.createElement("article");
      cartao.className = "cartao";

      const titulo = document.createElement("h2");
      titulo.textContent = restaurante.nome || "Restaurante";

      const descricao = document.createElement("p");
      descricao.textContent = restaurante.descricao || "";

      cartao.appendChild(titulo);
      cartao.appendChild(descricao);

      // INÍCIO: BUSCAR PRODUTOS
      const { data: produtos, error: erroProdutos } =
        await window.bancoLigfood
          .from("produtos")
          .select("*")
          .eq("restaurante_id", restaurante.id);

      const cardapio = document.createElement("div");
      cardapio.className = "cardapio";

      const subtitulo = document.createElement("h3");
      subtitulo.textContent = "Cardápio";
      cardapio.appendChild(subtitulo);

      if (erroProdutos) {
        const aviso = document.createElement("p");
        aviso.textContent = "Erro ao carregar produtos: " + erroProdutos.message;
        cardapio.appendChild(aviso);

      } else if (!produtos || produtos.length === 0) {
        const aviso = document.createElement("p");
        aviso.textContent = "Nenhum produto cadastrado.";
        cardapio.appendChild(aviso);

      } else {
        produtos.forEach(function(produto) {
          const item = document.createElement("div");
          item.className = "produto";

          const nome = document.createElement("h4");
          nome.textContent = produto.nome || "Produto";

          const preco = document.createElement("p");
          preco.textContent = dinheiroLigfood(produto.preco);

          const botao = document.createElement("button");
          botao.textContent = "Adicionar ao carrinho";

          botao.onclick = function() {
            if (
              window.carrinhoLigfood.length > 0 &&
              window.carrinhoLigfood[0].restauranteId !== restaurante.id
            ) {
              alert("Finalize ou esvazie o carrinho antes de comprar em outro restaurante.");
              return;
            }

            const existente = window.carrinhoLigfood.find(function(item) {
              return item.produtoId === produto.id;
            });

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
          };

          item.appendChild(nome);
          item.appendChild(preco);
          item.appendChild(botao);
          cardapio.appendChild(item);
        });
      }

      cartao.appendChild(cardapio);
      lista.appendChild(cartao);
      // FIM: BUSCAR PRODUTOS
    }

    mostrarCarrinhoLigfood();

  } catch (erro) {
    console.error("Erro ao carregar restaurantes:", erro);
    lista.textContent = "Erro ao carregar restaurantes: " + erro.message;
  }
}
// FIM: CARREGAR RESTAURANTES E CARDÁPIOS

// INÍCIO: INICIAR APLICATIVO
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", carregarRestaurantes);
} else {
  carregarRestaurantes();
}
// FIM: INICIAR APLICATIVO
