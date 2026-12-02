<!-- ============================================
     LIGFOOD MARKETPLACE 2026
     ARQUIVO: index.html
     FUNÇÃO: TELA PRINCIPAL DO MARKETPLACE
     IDIOMA: PORTUGUÊS DO BRASIL
     ============================================ -->

<!DOCTYPE html>
<html lang="pt-BR">

<head>

  <!-- BLOCO 1 — CONFIGURAÇÕES DA PÁGINA -->

  <meta charset="UTF-8">

  <meta name="viewport"
        content="width=device-width, initial-scale=1.0">

  <meta name="theme-color" content="#168a45">

  <meta name="description"
        content="LIGFOOD - Marketplace de delivery">

  <title>LIGFOOD - Seu Delivery</title>

  <!-- BLOCO 2 — CONEXÃO COM O ARQUIVO DE ESTILOS -->

  <link rel="stylesheet" href="css/estilos.css">

  <!-- FIM DO BLOCO 2 -->

</head>

<body>

  <!-- ============================================
       BLOCO 3 — CABEÇALHO DO APLICATIVO
       ============================================ -->

  <header class="cabecalho">

    <div class="cabecalho-conteudo">

      <div class="logo">
        LIG<span class="logo-destaque">FOOD</span>
      </div>

      <nav class="menu-principal">

        <a href="#inicio">Início</a>

        <a href="#restaurantes">Restaurantes</a>

        <a href="#categorias">Categorias</a>

        <a href="#rodape">Contato</a>

      </nav>

    </div>

  </header>

  <!-- FIM DO BLOCO 3 -->


  <!-- ============================================
       BLOCO 4 — CONTEÚDO PRINCIPAL
       ============================================ -->

  <main class="conteudo" id="inicio">

    <h2 class="titulo-secao">
      Seu delivery, perto de você!
    </h2>

    <p class="texto-suave">
      Encontre seus restaurantes favoritos e peça
      sem sair de casa.
    </p>


    <!-- BLOCO 5 — CAMPO DE BUSCA -->

    <input
      type="search"
      id="campo-busca"
      class="campo-busca"
      placeholder="Buscar restaurantes ou comidas..."
      aria-label="Buscar restaurantes ou comidas"
    >

    <!-- FIM DO BLOCO 5 -->


    <!-- ============================================
         BLOCO 6 — CATEGORIAS
         ============================================ -->

    <section id="categorias">

      <h2 class="titulo-secao">
        Categorias
      </h2>

      <div class="lista-categorias">

        <span class="categoria-item">🍔 Hambúrguer</span>

        <span class="categoria-item">🍕 Pizza</span>

        <span class="categoria-item">🍗 Frango</span>

        <span class="categoria-item">🍱 Marmitex</span>

        <span class="categoria-item">🥗 Saladas</span>

        <span class="categoria-item">🍰 Sobremesas</span>

      </div>

    </section>

    <!-- FIM DO BLOCO 6 -->


    <!-- ============================================
         BLOCO 7 — RESTAURANTES
         ============================================ -->

    <section id="restaurantes">

      <h2 class="titulo-secao">
        Restaurantes parceiros
      </h2>

      <div class="grade-cartoes">

        <!-- RESTAURANTE DE DEMONSTRAÇÃO -->

        <article class="cartao">

          <div class="cartao-conteudo">

            <h3 class="cartao-titulo">
              🍔 Restaurante de demonstração
            </h3>

            <p class="cartao-descricao">
              Aqui aparecerão os restaurantes
              cadastrados no LIGFOOD.
            </p>

            <p class="cartao-preco">
              Entrega a partir de R$ 5,00
            </p>

          </div>

        </article>

        <!-- FIM DO RESTAURANTE DE DEMONSTRAÇÃO -->

      </div>

    </section>

    <!-- FIM DO BLOCO 7 -->

  </main>

  <!-- FIM DO BLOCO 4 -->


  <!-- ============================================
       BLOCO 8 — RODAPÉ
       ============================================ -->

  <footer class="rodape" id="rodape">

    <p>
      LIGFOOD Marketplace © 2026
    </p>

    <p>
      Seu delivery, perto de você!
    </p>

  </footer>

  <!-- FIM DO BLOCO 8 -->

</body>

</html>

<!-- ============================================
     FIM DO ARQUIVO INDEX.HTML
     LIGFOOD MARKETPLACE 2026
     ============================================ -->
