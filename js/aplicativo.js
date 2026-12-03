// ============================================
// LIGFOOD MARKETPLACE
// ARQUIVO: js/aplicativo.js
// ============================================

// INÍCIO: CARREGAR RESTAURANTES E CARDÁPIOS
async function carregarRestaurantes() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista || !window.bancoLigfood) {
    if (lista) lista.textContent = "Erro de conexão com o banco.";
    return;
  }

  lista.textContent = "Carregando restaurantes...";

  try {
    const { data: restaurantes, error: erroRestaurantes } =
      await window.bancoLigfood
        .from("restaurantes")
        .select("*")
        .eq("ativo", true)
        .order("nome");

    if (erroRestaurantes) throw erroRestaurantes;

    if (!restaurantes || restaurantes.length === 0) {
      lista.textContent = "Nenhum restaurante cadastrado.";
      return;
    }

    lista.innerHTML = "";

    for (const restaurante of restaurantes) {
      const cartao = document.createElement("article");
      cartao.className = "cartao";

      const titulo = document.createElement("h2");
      titulo.textContent = restaurante.nome || "Restaurante";

      const descricao = document.createElement("p");
      descricao.textContent = restaurante.descricao || "";

      cartao.appendChild(titulo);
      cartao.appendChild(descricao);

      
// INÍCIO: PRODUTOS E BOTÃO ADICIONAR AO CARRINHO

if (!window.carrinhoLigfood) {
  window.carrinhoLigfood = [];
}

if (erroProdutos) {
  const aviso = document.createElement("p");
  aviso.textContent = "Erro: " + erroProdutos.message;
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
    preco.textContent = Number(produto.preco).toLocaleString(
      "pt-BR",
      { style: "currency", currency: "BRL" }
    );

    const botaoAdicionar = document.createElement("button");
    botaoAdicionar.textContent = "Adicionar ao carrinho";

    botaoAdicionar.onclick = function() {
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

      botaoAdicionar.textContent = "Adicionado ✓";
      alert("Produto adicionado ao carrinho!");
    };

    item.appendChild(nome);
    item.appendChild(preco);
    item.appendChild(botaoAdicionar);
    cardapio.appendChild(item);
  });
}

// FIM: PRODUTOS E BOTÃO ADICIONAR AO CARRINHO


      

      cartao.appendChild(cardapio);
      lista.appendChild(cartao);
      // FIM: BUSCAR PRODUTOS DO RESTAURANTE
    }

  } catch (erro) {
    console.error("Erro ao carregar LIGFOOD:", erro);
    lista.textContent = "Erro ao carregar restaurantes: " + erro.message;
  }
}
// FIM: CARREGAR RESTAURANTES E CARDÁPIOS

// INÍCIO: BUSCA
function buscarNoLigfood() {
  const campo = document.getElementById("campo-busca");
  const pesquisa = campo ? campo.value.toLowerCase().trim() : "";

  document.querySelectorAll("#listaRestaurantes .cartao").forEach(cartao => {
    cartao.style.display =
      cartao.textContent.toLowerCase().includes(pesquisa) ? "" : "none";
  });
}
// FIM: BUSCA

// INÍCIO: INICIALIZAÇÃO
document.addEventListener("DOMContentLoaded", function() {
  const campo = document.getElementById("campo-busca");

  if (campo) {
    campo.addEventListener("input", buscarNoLigfood);
  }

  carregarRestaurantes();
});
// FIM: INICIALIZAÇÃO

// ============================================
// FIM DO ARQUIVO APLICATIVO.JS
// ============================================
