// ============================================
// LIGFOOD MARKETPLACE
// ARQUIVO: js/aplicativo.js
// BLOCO 1 — CONFIGURAÇÕES INICIAIS
// ============================================

const LIGFOOD = {
  nome: "LIGFOOD",
  versao: "1.0.0",
  idioma: "pt-BR"
};

// ============================================
// BLOCO 2 — CARREGAR RESTAURANTES DO SUPABASE
// ============================================

async function carregarRestaurantes() {
  const lista = document.getElementById("listaRestaurantes");

  if (!lista) {
    console.error("Área de restaurantes não encontrada.");
    return;
  }

  if (!window.bancoLigfood) {
    lista.innerHTML = "<p>Não foi possível conectar ao banco de dados.</p>";
    console.error("Supabase não conectado.");
    return;
  }

  lista.innerHTML = "<p>Carregando restaurantes...</p>";

  try {
    const { data, error } = await window.bancoLigfood
      .from("restaurantes")
      .select("id, nome, descricao, categoria, endereco, telefone, imagem_url, ativo")
      .eq("ativo", true)
      .order("nome");

    if (error) {
      throw error;
    }

    if (!data || data.length === 0) {
      lista.innerHTML = "<p>Nenhum restaurante disponível no momento.</p>";
      return;
    }

    lista.innerHTML = "";

    data.forEach(function(restaurante) {
      const cartao = document.createElement("article");
      cartao.className = "cartao";

      const titulo = document.createElement("h3");
      titulo.className = "cartao-titulo";
      titulo.textContent = restaurante.nome || "Restaurante";

      const descricao = document.createElement("p");
      descricao.className = "cartao-descricao";
      descricao.textContent = restaurante.descricao || "Conheça este restaurante.";

      cartao.appendChild(titulo);
      cartao.appendChild(descricao);

      if (restaurante.imagem_url) {
        const imagem = document.createElement("img");
        imagem.src = restaurante.imagem_url;
        imagem.alt = restaurante.nome || "Restaurante";
        imagem.loading = "lazy";
        imagem.style.maxWidth = "100%";
        imagem.style.borderRadius = "10px";
        cartao.insertBefore(imagem, titulo);
      }

      lista.appendChild(cartao);
    });

    console.log("Restaurantes carregados:", data.length);

  } catch (erro) {
    console.error("Erro ao carregar restaurantes:", erro);
    lista.innerHTML = "<p>Erro ao carregar restaurantes. Tente novamente.</p>";
  }
}

// ============================================
// BLOCO 3 — BUSCA DE RESTAURANTES
// ============================================

function buscarNoLigfood() {
  const campo = document.getElementById("campo-busca");
  const pesquisa = campo ? campo.value.trim().toLowerCase() : "";

  const cartoes = document.querySelectorAll("#listaRestaurantes .cartao");

  cartoes.forEach(function(cartao) {
    const conteudo = cartao.textContent.toLowerCase();
    cartao.style.display = conteudo.includes(pesquisa) ? "" : "none";
  });
}

// ============================================
// BLOCO 4 — INICIALIZAÇÃO DO APLICATIVO
// ============================================

document.addEventListener("DOMContentLoaded", function() {
  const campoBusca = document.getElementById("campo-busca");

  if (campoBusca) {
    campoBusca.addEventListener("input", buscarNoLigfood);
  }

  carregarRestaurantes();

  console.log("LIGFOOD iniciado com sucesso!");
});

// ============================================
// FIM DO ARQUIVO APLICATIVO.JS
// ============================================
