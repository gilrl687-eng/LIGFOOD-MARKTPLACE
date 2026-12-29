/* =========================================================
   LIGFOOD MARKETPLACE
   ARQUIVO: js/clientes.js
   AUTENTICAÇÃO E PERFIL DOS CLIENTES
   INÍCIO
   ========================================================= */

(function () {
  "use strict";

  const SUPABASE_URL_CLIENTE = "https://qhqueokgdvcsasnkasma.supabase.co";
  const SUPABASE_CHAVE_PUBLICA_CLIENTE = "sb_publishable_uGmrlDRP7Ls6fuhobe0NZQ_os7NWSE2";

  let bancoCliente = null;
  let usuarioCliente = null;
  let perfilCliente = null;

  function obterBancoClientesLigfood() {
    if (bancoCliente) return bancoCliente;

    if (!window.supabase || !window.supabase.createClient) {
      console.error("LIGFOOD: biblioteca de autenticação indisponível.");
      return null;
    }

    bancoCliente = window.supabase.createClient(
      SUPABASE_URL_CLIENTE,
      SUPABASE_CHAVE_PUBLICA_CLIENTE,
      {
        auth: {
          storageKey: "ligfood-cliente-auth",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );

    window.bancoClientesLigfood = bancoCliente;
    return bancoCliente;
  }

  function ocultarAcessoClienteLigfood() {
    const secao = document.getElementById("conta-cliente");
    if (!secao) return;
    secao.hidden = true;
    secao.style.display = "none";
  }

  function abrirMinhaContaClienteLigfood() {
    const secao = document.getElementById("conta-cliente");
    if (!secao) return;
    secao.hidden = false;
    secao.style.display = "block";
    const acesso = document.getElementById("cliente-conta-acesso");
    const conectado = document.getElementById("cliente-conta-conectado");
    if (acesso) acesso.style.display = usuarioCliente ? "none" : "block";
    if (conectado) conectado.style.display = usuarioCliente ? "block" : "none";
    if (usuarioCliente) {
      preencherCheckoutClienteLigfood();
    } else {
      mostrarMensagemClienteLigfood("Entre na sua conta ou crie uma conta gratuita.");
    }
    secao.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function solicitarAcessoClienteLigfood() {
    // MARCAR QUE O CLIENTE ESTÁ NO CHECKOUT PARA RETOMAR APÓS O LOGIN/CONFIRMAÇÃO.
    try {
      localStorage.setItem("ligfood-checkout-pendente", "1");
    } catch (erro) {
      console.warn("LIGFOOD: não foi possível registrar a retomada do checkout.", erro);
    }

    const secao = document.getElementById("conta-cliente");
    if (!secao) {
      alert("Não foi possível abrir a tela de acesso. Atualize a página e tente novamente.");
      return;
    }

    secao.hidden = false;
    secao.style.display = "block";

    const acesso = document.getElementById("cliente-conta-acesso");
    if (acesso) acesso.style.display = "block";

    const conectado = document.getElementById("cliente-conta-conectado");
    if (conectado && !usuarioCliente) conectado.style.display = "none";

    mostrarMensagemClienteLigfood(
      "Para concluir seu pedido, entre na sua conta ou crie uma conta gratuita."
    );

    secao.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function obterEnderecoEntradaPendenteClienteLigfood() {
    return typeof window.ligfoodObterEnderecoEntradaPendente === "function"
      ? window.ligfoodObterEnderecoEntradaPendente()
      : null;
  }

  function mostrarMensagemClienteLigfood(mensagem, erro = false) {
    const area = document.getElementById("cliente-conta-mensagem");
    if (!area) return;
    area.textContent = mensagem;
    area.style.color = erro ? "#b42318" : "#168a45";
  }

  function limparCamposPessoaisClienteLigfood() {
    // LIMPAR APENAS OS CAMPOS DA TELA. O PERFIL SALVO NO SUPABASE NÃO É APAGADO.
    [
      "clienteNome", "clienteTelefone", "clienteRua", "clienteNumero",
      "clienteBairro", "clienteComplemento", "cliente-perfil-nome",
      "cliente-perfil-telefone", "clientePerfilRua", "clientePerfilNumero",
      "clientePerfilBairro", "clientePerfilComplemento", "cliente-conta-senha"
    ].forEach(id => {
      const campo = document.getElementById(id);
      if (campo) campo.value = "";
    });
  }

  // MOSTRAR OS ATALHOS DA CONTA SOMENTE PARA CLIENTE COM SESSÃO ATIVA.
  function atualizarAcessosPedidosClienteLigfood(usuario) {
    const mostrar = Boolean(usuario);
    const minhaConta = document.getElementById("link-minha-conta");
    const meusPedidos = document.getElementById("link-meus-pedidos");
    const atalho = document.getElementById("atalho-meus-pedidos");

    [minhaConta, meusPedidos, atalho].forEach(elemento => {
      if (!elemento) return;
      elemento.hidden = !mostrar;
      elemento.style.display = mostrar ? "" : "none";
    });
  }

  function mostrarEstadoContaClienteLigfood(usuario) {
    atualizarAcessosPedidosClienteLigfood(usuario);
    const acesso = document.getElementById("cliente-conta-acesso");
    const conectado = document.getElementById("cliente-conta-conectado");
    const email = document.getElementById("cliente-conta-email");

    if (acesso) acesso.style.display = usuario ? "none" : "block";
    if (conectado) conectado.style.display = usuario ? "block" : "none";
    if (email) email.textContent = usuario?.email || "";

    if (!usuario) {
      perfilCliente = null;
      limparCamposPessoaisClienteLigfood();
    }
  }

  function preencherEnderecoSalvoLigfood(endereco) {
    if (!endereco) return;

    const partes = endereco.split(" | ");
    const valores = {};

    partes.forEach(parte => {
      const posicao = parte.indexOf(":");
      if (posicao < 0) return;
      const chave = parte.slice(0, posicao).trim().toLowerCase();
      valores[chave] = parte.slice(posicao + 1).trim();
    });

    const numero = partes.find(p => p.trim().toLowerCase().startsWith("nº "));
    const complemento = valores["complemento"];

    const numeroTexto = numero ? numero.replace(/^nº\s*/i, "").trim() : "";

    const campos = {
      clienteRua: valores["rua"],
      clienteNumero: numeroTexto,
      clienteComplemento: complemento || "",
      clientePerfilRua: valores["rua"],
      clientePerfilNumero: numeroTexto,
      clientePerfilBairro: valores["bairro"],
      clientePerfilComplemento: complemento || ""
    };

    Object.entries(campos).forEach(([id, valor]) => {
      const campo = document.getElementById(id);
      if (campo && valor && !campo.value) campo.value = valor;
    });
  }

  async function carregarPerfilClienteLigfood(usuario) {
    const banco = obterBancoClientesLigfood();
    if (!banco || !usuario) return null;

    const { data, error } = await banco
      .from("clientes")
      .select("id,nome,telefone,email,endereco")
      .eq("auth_user_id", usuario.id)
      .maybeSingle();

    if (error) {
      console.error("LIGFOOD: erro ao carregar perfil do cliente:", error);
      return null;
    }

    perfilCliente = data || null;

    if (perfilCliente) {
      const camposNome = [
        document.getElementById("clienteNome"),
        document.getElementById("cliente-perfil-nome")
      ];
      const camposTelefone = [
        document.getElementById("clienteTelefone"),
        document.getElementById("cliente-perfil-telefone")
      ];

      // O banco é a fonte oficial: atualizar os campos com os dados mais recentes.
      camposNome.forEach(campo => {
        if (campo) campo.value = perfilCliente.nome || "";
      });
      camposTelefone.forEach(campo => {
        if (campo) campo.value = perfilCliente.telefone || "";
      });

      const enderecoEntradaPendente = obterEnderecoEntradaPendenteClienteLigfood();
      if (!enderecoEntradaPendente) {
        preencherEnderecoSalvoLigfood(perfilCliente.endereco || "");
      }
      const bairroSalvo = enderecoEntradaPendente ? "" : String(perfilCliente.endereco || "").split("|").map(parte => parte.trim()).find(parte => /^bairro:/i.test(parte))?.split(":").slice(1).join(":").trim() || "";
      if (!enderecoEntradaPendente && window.ligfoodBairrosEntrega && bairroSalvo) {
        window.ligfoodBairrosEntrega.carregar().then(() => {
          const canonico = window.ligfoodBairrosEntrega.resolver(bairroSalvo);
          if (canonico) {
            window.ligfoodBairrosEntrega.salvar(canonico);
            const home = document.getElementById("ligfood-bairro-entrega");
            if (home) home.value = canonico;
            const perfil = document.getElementById("clientePerfilBairro");
            if (perfil) perfil.value = canonico;
          }
        }).catch(erro => console.warn("LIGFOOD: não foi possível reconhecer o bairro do perfil:", erro));
      }
    }

    return perfilCliente;
  }

  async function continuarCheckoutPendenteClienteLigfood() {
    let pendente = false;
    try {
      pendente = localStorage.getItem("ligfood-checkout-pendente") === "1";
    } catch (_) {}

    if (!pendente || !usuarioCliente) return;

    try {
      localStorage.removeItem("ligfood-checkout-pendente");
    } catch (_) {}

    if (typeof window.continuarCheckoutLigfood === "function") {
      await window.continuarCheckoutLigfood();
    }
  }

  async function atualizarSessaoClienteLigfood() {
    const banco = obterBancoClientesLigfood();
    if (!banco) return;

    const { data, error } = await banco.auth.getSession();
    if (error) {
      console.error("LIGFOOD: erro ao consultar sessão do cliente:", error);
      return;
    }

    usuarioCliente = data.session?.user || null;
    mostrarEstadoContaClienteLigfood(usuarioCliente);

    if (usuarioCliente) {
      const perfil = await carregarPerfilClienteLigfood(usuarioCliente);
      if (perfil) {
        mostrarMensagemClienteLigfood("Conta conectada e cadastro encontrado. Seus dados serão aproveitados nos próximos pedidos.");
      } else {
        mostrarMensagemClienteLigfood("Sua sessão está ativa, mas não encontramos seu cadastro de cliente. Preencha seus dados abaixo para cadastrá-los novamente.");
      }
      if (typeof window.ligfoodPrepararEntradaParaSessao === "function") {
        await window.ligfoodPrepararEntradaParaSessao(perfil, usuarioCliente);
      }
      await continuarCheckoutPendenteClienteLigfood();
    }
  }

  async function entrarClienteLigfood() {
    const banco = obterBancoClientesLigfood();
    const email = document.getElementById("cliente-conta-email-entrada")?.value.trim();
    const senha = document.getElementById("cliente-conta-senha")?.value || "";
    const botao = document.getElementById("cliente-conta-entrar");

    if (!email || !senha) {
      mostrarMensagemClienteLigfood("Informe seu e-mail e sua senha.", true);
      return;
    }

    if (botao) {
      botao.disabled = true;
      botao.textContent = "ENTRANDO...";
    }

    try {
      const { data, error } = await banco.auth.signInWithPassword({
        email,
        password: senha
      });
      if (error) throw error;

      usuarioCliente = data.user;
      mostrarEstadoContaClienteLigfood(usuarioCliente);
      const perfil = await carregarPerfilClienteLigfood(usuarioCliente);
      if (perfil) {
        mostrarMensagemClienteLigfood("Login realizado. Seu cadastro foi encontrado.");
      } else {
        mostrarMensagemClienteLigfood("Login realizado, mas seu cadastro de cliente não foi encontrado. Preencha seus dados para criar seu perfil novamente.");
      }
      ocultarAcessoClienteLigfood();
      if (typeof window.ligfoodPrepararEntradaParaSessao === "function") {
        await window.ligfoodPrepararEntradaParaSessao(perfil, usuarioCliente);
      }
      try { localStorage.removeItem("ligfood-checkout-pendente"); } catch (_) {}
      if (typeof window.continuarCheckoutLigfood === "function") {
        await window.continuarCheckoutLigfood();
      }
    } catch (erro) {
      console.error("LIGFOOD: erro no login do cliente:", erro);
      mostrarMensagemClienteLigfood("Falha no acesso: " + (erro?.message || "erro não identificado") + ". Confira os dados e tente novamente.", true);
    } finally {
      if (botao) {
        botao.disabled = false;
        botao.textContent = "Entrar";
      }
    }
  }

  async function criarContaClienteLigfood() {
    const banco = obterBancoClientesLigfood();
    const email = document.getElementById("cliente-conta-email-entrada")?.value.trim();
    const senha = document.getElementById("cliente-conta-senha")?.value || "";
    const botao = document.getElementById("cliente-conta-criar");

    if (!email || !senha) {
      mostrarMensagemClienteLigfood("Informe seu e-mail e crie uma senha.", true);
      return;
    }

    if (senha.length < 6) {
      mostrarMensagemClienteLigfood("A senha precisa ter pelo menos 6 caracteres.", true);
      return;
    }

    if (botao) {
      botao.disabled = true;
      botao.textContent = "CRIANDO...";
    }

    try {
      const { data, error } = await banco.auth.signUp({
        email,
        password: senha,
        options: {
          emailRedirectTo: "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/"
        }
      });
      if (error) throw error;

      if (data.session && data.user) {
        usuarioCliente = data.user;
        mostrarEstadoContaClienteLigfood(usuarioCliente);
        const perfil = await carregarPerfilClienteLigfood(usuarioCliente);
        ocultarAcessoClienteLigfood();
        if (typeof window.ligfoodPrepararEntradaParaSessao === "function") {
          await window.ligfoodPrepararEntradaParaSessao(perfil, usuarioCliente);
        }
        try { localStorage.removeItem("ligfood-checkout-pendente"); } catch (_) {}
        if (typeof window.continuarCheckoutLigfood === "function") {
          await window.continuarCheckoutLigfood();
        }
      } else {
        mostrarMensagemClienteLigfood("Conta criada! Enviamos um link para seu e-mail. Confirme o cadastro; ao voltar ao LIGFOOD, sua finalização será retomada automaticamente.");
      }
    } catch (erro) {
      console.error("LIGFOOD: erro ao criar conta:", erro);
      mostrarMensagemClienteLigfood("Falha no cadastro: " + (erro?.message || "erro não identificado") + ". Confira os dados e tente novamente.", true);
    } finally {
      if (botao) {
        botao.disabled = false;
        botao.textContent = "Criar conta";
      }
    }
  }

  async function salvarPerfilClienteLigfood() {
    const nome = document.getElementById("cliente-perfil-nome")?.value.trim() || "";
    const telefone = document.getElementById("cliente-perfil-telefone")?.value.trim() || "";
    const rua = document.getElementById("clientePerfilRua")?.value.trim() || "";
    const numero = document.getElementById("clientePerfilNumero")?.value.trim() || "";
    let bairro = document.getElementById("clientePerfilBairro")?.value.trim() || "";
    const complemento = document.getElementById("clientePerfilComplemento")?.value.trim() || "";
    if (window.ligfoodBairrosEntrega) {
      try { await window.ligfoodBairrosEntrega.carregar(); }
      catch (erro) {
        mostrarMensagemClienteLigfood("Não foi possível carregar a lista de bairros. Confira sua conexão e tente novamente.", true);
        return;
      }
      const canonico = window.ligfoodBairrosEntrega.resolver(bairro);
      if (!canonico) {
        mostrarMensagemClienteLigfood("Escolha um bairro da lista de bairros atendidos para salvar seu endereço.", true);
        return;
      }
      bairro = canonico;
      const campoBairro = document.getElementById("clientePerfilBairro");
      if (campoBairro) campoBairro.value = canonico;
      window.ligfoodBairrosEntrega.salvar(canonico);
      const campoHome = document.getElementById("ligfood-bairro-entrega");
      if (campoHome) campoHome.value = canonico;
    }
    const botao = document.getElementById("cliente-perfil-salvar");

    if (!nome || !telefone || !rua || !numero || !bairro) {
      mostrarMensagemClienteLigfood("Preencha nome, telefone, rua, número e bairro.", true);
      return;
    }

    const endereco = [
      "Rua: " + rua,
      "Nº " + numero,
      "Bairro: " + bairro,
      complemento ? "Complemento: " + complemento : "",
      "Cidade: Guarulhos",
      "Estado: SP",
      "País: Brasil"
    ].filter(Boolean).join(" | ");

    if (botao) {
      botao.disabled = true;
      botao.textContent = "SALVANDO...";
    }

    try {
      await salvarCadastroClienteLigfood({ nome, telefone, endereco });
      mostrarMensagemClienteLigfood("Seus dados foram salvos com sucesso! Eles serão preenchidos nos próximos pedidos.");
    } catch (erro) {
      console.error("LIGFOOD: erro ao salvar dados do cliente:", erro);
      mostrarMensagemClienteLigfood("Não foi possível salvar seus dados: " + (erro?.message || "erro não identificado"), true);
    } finally {
      if (botao) {
        botao.disabled = false;
        botao.textContent = "Salvar meus dados";
      }
    }
  }

  async function sairContaClienteLigfood() {
    const banco = obterBancoClientesLigfood();
    if (!banco) return;

    const { error } = await banco.auth.signOut({ scope: "local" });
    if (error) {
      console.error("LIGFOOD: erro ao sair da conta:", error);
      mostrarMensagemClienteLigfood("Não foi possível sair da conta. Tente novamente.", true);
      return;
    }

    // ENCERRAR A SESSÃO NESTE APARELHO, SEM EXCLUIR O USUÁRIO OU O PERFIL DO BANCO.
    usuarioCliente = null;
    perfilCliente = null;
    try { localStorage.removeItem("ligfood-checkout-pendente"); } catch (_) {}
    mostrarEstadoContaClienteLigfood(null);

    // APÓS SAIR, ESCONDER A TELA DE LOGIN E VOLTAR À VITRINE DE RESTAURANTES.
    // A conta e o perfil continuam salvos; apenas a sessão deste aparelho é encerrada.
    ocultarAcessoClienteLigfood();

    const restaurantes = document.getElementById("restaurantes");
    if (restaurantes) {
      restaurantes.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      document.getElementById("inicio")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function salvarCadastroClienteLigfood(dados) {
    const banco = obterBancoClientesLigfood();
    if (!banco) throw new Error("A conexão da conta do cliente não está disponível.");

    const { data: sessaoData, error: sessaoErro } = await banco.auth.getSession();
    if (sessaoErro) throw sessaoErro;

    const usuario = sessaoData.session?.user;
    if (!usuario) throw new Error("Entre na sua conta antes de finalizar o pedido.");

    const { data, error } = await banco.rpc("ligfood_salvar_meu_cadastro", {
      p_dados: {
        nome: dados.nome,
        telefone: dados.telefone,
        endereco: dados.endereco
      }
    });

    if (error) throw error;
    if (data === null || data === undefined) {
      throw new Error("Não foi possível salvar o cadastro do cliente.");
    }

    usuarioCliente = usuario;
    perfilCliente = {
      id: data,
      nome: dados.nome,
      telefone: dados.telefone,
      email: usuario.email,
      ...(Object.prototype.hasOwnProperty.call(dados, "endereco")
        ? { endereco: dados.endereco }
        : (perfilCliente?.endereco ? { endereco: perfilCliente.endereco } : {}))
    };

    return Number(data);
  }

  function iniciarClientesLigfood() {
    // Por segurança visual, esconder os acessos até confirmar a sessão do cliente.
    atualizarAcessosPedidosClienteLigfood(null);

    // A conta fica disponível pelo menu, sem exigir que o cliente inicie um pedido.
    ocultarAcessoClienteLigfood();

    document.querySelectorAll('.menu-principal a[href="#conta-cliente"]').forEach(link => {
      link.addEventListener("click", evento => {
        evento.preventDefault();
        abrirMinhaContaClienteLigfood();
      });
    });

    document.getElementById("cliente-conta-voltar-inicio")
      ?.addEventListener("click", () => {
        ocultarAcessoClienteLigfood();
        document.getElementById("inicio")?.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
        if (window.history?.replaceState) {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        }
      });

    const banco = obterBancoClientesLigfood();
    if (!banco) return;

    document.getElementById("cliente-conta-entrar")
      ?.addEventListener("click", entrarClienteLigfood);

    document.getElementById("cliente-conta-criar")
      ?.addEventListener("click", criarContaClienteLigfood);

    document.getElementById("cliente-conta-sair")
      ?.addEventListener("click", sairContaClienteLigfood);

    document.getElementById("cliente-perfil-salvar")
      ?.addEventListener("click", salvarPerfilClienteLigfood);

    document.getElementById("cliente-conta-senha")
      ?.addEventListener("keydown", evento => {
        if (evento.key === "Enter") entrarClienteLigfood();
      });

    atualizarSessaoClienteLigfood();

    banco.auth.onAuthStateChange((evento, sessao) => {
      usuarioCliente = sessao?.user || null;
      mostrarEstadoContaClienteLigfood(usuarioCliente);

      if (!usuarioCliente) {
        if (evento === "SIGNED_OUT") {
          mostrarMensagemClienteLigfood("Você saiu da sua conta. Seus dados permanecem salvos no LIGFOOD.");
        }
        return;
      }

      const usuarioAtual = usuarioCliente;
      Promise.resolve()
        .then(() => carregarPerfilClienteLigfood(usuarioAtual))
        .then(async perfil => {
          // Ignorar respostas atrasadas de uma sessão que já foi encerrada/trocada.
          if (!usuarioCliente || usuarioCliente.id !== usuarioAtual.id) return;
          if (perfil) {
            mostrarMensagemClienteLigfood("Conta conectada e cadastro recuperado. Seus dados foram carregados do banco.");
          } else {
            mostrarMensagemClienteLigfood("Sua sessão está ativa, mas seu perfil não foi encontrado. Preencha seus dados para cadastrá-los novamente.");
          }
          if (typeof window.ligfoodPrepararEntradaParaSessao === "function") {
            await window.ligfoodPrepararEntradaParaSessao(perfil, usuarioAtual);
          }
          if (evento === "SIGNED_IN") {
            return continuarCheckoutPendenteClienteLigfood();
          }
        })
        .catch(erro => {
          console.error("LIGFOOD: não foi possível atualizar o perfil após a mudança de sessão:", erro);
          mostrarMensagemClienteLigfood("Não foi possível carregar seus dados agora. Verifique a conexão e tente novamente.", true);
        });
    });
  }

  async function preencherCheckoutClienteLigfood() {
    const banco = obterBancoClientesLigfood();
    if (!banco) return;
    try {
      const { data, error } = await banco.auth.getSession();
      if (error) throw error;
      const usuario = data?.session?.user;
      if (!usuario) return;
      const perfil = perfilCliente || await carregarPerfilClienteLigfood(usuario);
      if (!perfil) return;
      const campos = {
        clienteNome: perfil.nome || "",
        clienteTelefone: perfil.telefone || ""
      };
      Object.entries(campos).forEach(([id, valor]) => {
        const campo = document.getElementById(id);
        if (campo && !campo.value && valor) campo.value = valor;
      });

      const enderecoEntradaPendente = obterEnderecoEntradaPendenteClienteLigfood();
      if (enderecoEntradaPendente) {
        const camposEnderecoEntrada = {
          clienteRua: enderecoEntradaPendente.rua || "",
          clienteNumero: enderecoEntradaPendente.numero || "",
          clienteComplemento: enderecoEntradaPendente.complemento || ""
        };
        Object.entries(camposEnderecoEntrada).forEach(([id, valor]) => {
          const campo = document.getElementById(id);
          if (campo) campo.value = valor;
        });
        const campoBairro = document.getElementById("clienteBairro");
        if (campoBairro) campoBairro.value = enderecoEntradaPendente.bairro || "";
      } else {
        preencherEnderecoSalvoLigfood(perfil.endereco || "");
      }
    } catch (erro) {
      console.error("LIGFOOD: erro ao preencher dados salvos no checkout:", erro);
    }
  }

  window.abrirMinhaContaClienteLigfood = abrirMinhaContaClienteLigfood;
  window.iniciarClientesLigfood = iniciarClientesLigfood;
  window.solicitarAcessoClienteLigfood = solicitarAcessoClienteLigfood;
  window.salvarCadastroClienteLigfood = salvarCadastroClienteLigfood;
  window.obterUsuarioClienteLigfood = () => usuarioCliente;
  window.obterPerfilClienteLigfood = () => perfilCliente;
  window.preencherCheckoutClienteLigfood = preencherCheckoutClienteLigfood;
})();

/* =========================================================
   FIM — AUTENTICAÇÃO E PERFIL DOS CLIENTES
   ========================================================= */
