// ============================================
// LIGFOOD — APLICATIVO PRINCIPAL
// ARQUIVO: js/aplicativo.js
// ============================================

// INÍCIO: CONFIGURAÇÕES INICIAIS
const LIGFOOD = {
  nome: "LIGFOOD",
  versao: "1.0.0",
  idioma: "pt-BR"
};
// FIM: CONFIGURAÇÕES INICIAIS

// INÍCIO: FUNÇÃO DE BUSCA
function buscarNoLigfood() {
  const campo = document.getElementById("campoBusca");
  const pesquisa = campo.value.trim();

  if (!pesquisa) {
    alert("Digite o que deseja procurar.");
    return;
  }

  alert("Em breve você poderá buscar: " + pesquisa);
}
// FIM: FUNÇÃO DE BUSCA

// INÍCIO: SELEÇÃO DE CATEGORIAS
function selecionarCategoria(categoria) {
  alert("Categoria selecionada: " + categoria);
}
// FIM: SELEÇÃO DE CATEGORIAS

// INÍCIO: BOTÃO ENTRAR
function abrirLogin() {
  alert("A área de acesso do cliente será ativada na próxima etapa.");
}
// FIM: BOTÃO ENTRAR

// INÍCIO: INICIALIZAÇÃO DO APLICATIVO
document.addEventListener("DOMContentLoaded", function () {

  const botaoBuscar = document.getElementById("botaoBuscar");
  const botaoEntrar = document.getElementById("botaoEntrar");
  const categorias = document.querySelectorAll("[data-categoria]");

  if (botaoBuscar) {
    botaoBuscar.addEventListener("click", buscarNoLigfood);
  }

  if (botaoEntrar) {
    botaoEntrar.addEventListener("click", abrirLogin);
  }

  categorias.forEach(function (botao) {
    botao.addEventListener("click", function () {
      selecionarCategoria(botao.dataset.categoria);
    });
  });

  console.log("LIGFOOD iniciado com sucesso!");
});
// FIM: INICIALIZAÇÃO DO APLICATIVO
