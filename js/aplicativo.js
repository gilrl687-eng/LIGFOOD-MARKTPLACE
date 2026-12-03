// ============================================
// LIGFOOD MARKETPLACE
// ARQUIVO: js/aplicativo.js
// ============================================

// INÍCIO: CARREGAR RESTAURANTES
async function carregarRestaurantes() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista) return;

  if (!window.bancoLigfood) {
    lista.textContent = "ERRO: Supabase não foi inicializado.";
    return;
  }

  lista.textContent = "Carregando restaurantes...";

  try {
    const { data, error } = await window.bancoLigfood
      .from("restaurantes")
      .select("*");

    if (error) {
      console.error("ERRO SUPABASE:", error);
      lista.textContent = "ERRO SUPABASE: " + error.message;
      return;
    }

    if (!data || data.length === 0) {
      lista.textContent = "Nenhum restaurante cadastrado.";
      return;
    }

    lista.innerHTML = "";

    data.filter(r => r.ativo === true).forEach(restaurante => {
      const cartao = document.createElement("article");
      cartao.className = "cartao";

      const titulo = document.createElement("h3");
      titulo.textContent = restaurante.nome || "Restaurante";

      const descricao = document.createElement("p");
      descricao.textContent = restaurante.descricao || "";

      cartao.appendChild(titulo);
      cartao.appendChild(descricao);
      lista.appendChild(cartao);
    });

    if (lista.innerHTML === "") {
      lista.textContent = "Nenhum restaurante disponível no momento.";
    }

  } catch (erro) {
    console.error("ERRO:", erro);
    lista.textContent = "ERRO: " + erro.message;
  }
}
// FIM: CARREGAR RESTAURANTES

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
