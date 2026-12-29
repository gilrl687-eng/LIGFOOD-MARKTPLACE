/* =========================================================
   LIGFOOD — PÁGINA EXCLUSIVA DE ACOMPANHAMENTO DO CLIENTE
   Usa a mesma sessão de cliente do aplicativo principal.
   INÍCIO
   ========================================================= */
(function () {
  "use strict";

  const URL_BANCO = "https://qhqueokgdvcsasnkasma.supabase.co";
  const CHAVE_PUBLICA = "sb_publishable_uGmrlDRP7Ls6fuhobe0NZQ_os7NWSE2";
  let banco = null;
  let intervalo = null;
  let intervaloLocalizacao = null;
  let mapaAcompanhamentoCliente = null;
  const marcadoresEntregadoresCliente = new Map();
  let pedidosRastreadosCliente = [];
  let primeiraEnquadradaMapaCliente = false;
  let perfilClienteAtual = null;
  let interacaoAvaliacaoAtiva = false;

  const el = id => document.getElementById(id);
  function dinheiro(valor) {
    return Number(valor || 0).toLocaleString("pt-BR", {style:"currency",currency:"BRL"});
  }
  function mensagem(texto, erro = false) {
    const area = el("mensagem");
    area.textContent = texto || "";
    area.hidden = !area.textContent;
    area.style.color = erro ? "#b42318" : "#365c40";
  }

  function iniciarBanco() {
    if (!window.supabase?.createClient) throw new Error("Não foi possível carregar a conexão segura. Atualize a página.");
    if (!banco) {
      banco = window.supabase.createClient(URL_BANCO, CHAVE_PUBLICA, {
        auth: {
          storageKey: "ligfood-cliente-auth",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
    }
    return banco;
  }

  // BUSCAR O NOME OFICIAL DO CLIENTE PELO VÍNCULO DA CONTA AUTENTICADA.
  // O nome nunca é escolhido pelo e-mail nem por um campo livre desta página.
  async function carregarNomeCliente(usuario) {
    const campoNome = el("nome-cliente-atual");
    if (!campoNome || !usuario) return;

    campoNome.textContent = "cliente";
    try {
      const { data, error } = await iniciarBanco()
        .from("clientes")
        .select("id,nome")
        .eq("auth_user_id", usuario.id)
        .maybeSingle();

      if (error) throw error;

      // Não aplicar o resultado se a conta tiver sido trocada durante a consulta.
      const { data: sessaoAtual } = await iniciarBanco().auth.getSession();
      if (sessaoAtual.session?.user?.id !== usuario.id) return;

      const nome = String(data?.nome || "").trim();
      perfilClienteAtual = data?.id ? { id: Number(data.id), nome } : null;
      campoNome.textContent = nome || "cliente";
    } catch (erro) {
      console.warn("LIGFOOD: não foi possível carregar o nome do cliente:", erro);
      campoNome.textContent = "cliente";
    }
  }

  function mostrarSessao(usuario) {
    if (!usuario) {
      pararAcompanhamentoMapaCliente();
      const painelMapa = el("painel-mapa-entregador");
      if (painelMapa && el("area-pedidos")) el("area-pedidos").insertAdjacentElement("afterend", painelMapa);
      perfilClienteAtual = null;
    }
    el("acesso").hidden = !!usuario;
    el("conta").hidden = !usuario;
    el("email-atual").textContent = usuario?.email || "";
    el("nome-cliente-atual").textContent = usuario ? "cliente" : "";
    if (usuario) carregarNomeCliente(usuario);
    if (!usuario) {
      el("pedidos-em-andamento").textContent = "Entre na sua conta para consultar seus pedidos.";
      el("lista-historico").replaceChildren();
      el("painel-historico").hidden = true;
      if (intervalo) clearInterval(intervalo);
      intervalo = null;
    }
  }

  function escaparHtmlMapaCliente(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caractere => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    })[caractere]);
  }

  function pararAcompanhamentoMapaCliente() {
    if (intervaloLocalizacao) clearInterval(intervaloLocalizacao);
    intervaloLocalizacao = null;
    pedidosRastreadosCliente = [];
    primeiraEnquadradaMapaCliente = false;
    const secao = el("painel-mapa-entregador");
    if (secao) secao.hidden = true;
    if (mapaAcompanhamentoCliente) {
      try { mapaAcompanhamentoCliente.remove(); } catch (_) {}
    }
    mapaAcompanhamentoCliente = null;
    marcadoresEntregadoresCliente.clear();
    const lista = el("lista-entregadores-mapa");
    if (lista) lista.replaceChildren();
  }

  function obterMapaGeralCliente() {
    if (mapaAcompanhamentoCliente) return mapaAcompanhamentoCliente;
    mapaAcompanhamentoCliente = L.map("mapa-entregador-cliente", { zoomControl: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap"
    }).addTo(mapaAcompanhamentoCliente);
    return mapaAcompanhamentoCliente;
  }

  function enquadrarTodosEntregadoresCliente() {
    if (!mapaAcompanhamentoCliente) return;
    const pontos = Array.from(marcadoresEntregadoresCliente.values()).map(item => item.marker.getLatLng());
    if (!pontos.length) return;
    if (pontos.length === 1) mapaAcompanhamentoCliente.setView(pontos[0], 16, { animate: true });
    else mapaAcompanhamentoCliente.fitBounds(L.latLngBounds(pontos).pad(0.22), { maxZoom: 16, animate: true });
  }

  async function atualizarLocalizacaoEntregadoresCliente() {
    const pedidos = pedidosRastreadosCliente.slice();
    if (!pedidos.length) return;
    const statusGps = el("status-mapa-entregador");
    const lista = el("lista-entregadores-mapa");
    try {
      const ids = [...new Set(pedidos.map(p => Number(p.entregador_id)).filter(Number.isFinite))];
      const { data, error } = await iniciarBanco()
        .from("localizacoes_entregadores")
        .select("entregador_id,latitude,longitude,precisao_metros,online,atualizado_em")
        .in("entregador_id", ids);
      if (error) throw error;

      const localizacoes = new Map((data || []).map(item => [String(item.entregador_id), item]));
      const comGps = [];
      const aguardando = [];
      const listaFragmento = document.createDocumentFragment();

      pedidos.forEach(pedido => {
        const chave = String(pedido.entregador_id);
        const local = localizacoes.get(chave);
        const nome = String(pedido.nome_entregador || "Entregador LIGFOOD").trim() || "Entregador LIGFOOD";
        const restaurante = String(pedido.restaurante || "Restaurante").trim();
        const numero = String(pedido.id);
        const gpsValido = local && local.online &&
          Number.isFinite(Number(local.latitude)) && Number.isFinite(Number(local.longitude));
        const atualizado = gpsValido ? new Date(local.atualizado_em) : null;
        const segundos = atualizado && Number.isFinite(atualizado.getTime())
          ? Math.max(0, Math.round((Date.now() - atualizado.getTime()) / 1000)) : null;
        const gpsRecente = gpsValido && segundos !== null && segundos <= 120;

        const item = document.createElement("div");
        item.className = "entregador-mapa-item";
        const texto = document.createElement("div");
        const nomeEl = document.createElement("strong");
        nomeEl.textContent = "🛵 " + nome;
        const detalhe = document.createElement("small");
        detalhe.textContent = "Pedido #" + numero + " · " + restaurante +
          (gpsRecente ? " · GPS atualizado há " + segundos + " s" :
            gpsValido ? " · última posição há mais de 2 min" : " · aguardando GPS");
        texto.append(nomeEl, detalhe);
        item.appendChild(texto);

        if (gpsValido) {
          const ponto = [Number(local.latitude), Number(local.longitude)];
          const chaveMarcador = numero;
          const marcadorExistente = marcadoresEntregadoresCliente.get(chaveMarcador);
          const conteudoIcone = '<span>' + escaparHtmlMapaCliente(nome.toLocaleUpperCase("pt-BR")) + '</span><i></i>';
          const icone = L.divIcon({
            className: "ligfood-marcador-entregador",
            html: conteudoIcone,
            iconSize: [Math.max(78, Math.min(170, nome.length * 8 + 28)), 43],
            iconAnchor: [Math.max(39, Math.min(85, (nome.length * 8 + 28) / 2)), 43]
          });
          const popup = document.createElement("div");
          const titulo = document.createElement("strong");
          titulo.textContent = "🛵 " + nome;
          const linhaPedido = document.createElement("div");
          linhaPedido.textContent = "Pedido #" + numero;
          const linhaRestaurante = document.createElement("div");
          linhaRestaurante.textContent = restaurante;
          popup.append(titulo, linhaPedido, linhaRestaurante);

          let marker;
          if (marcadorExistente) {
            marker = marcadorExistente.marker;
            marker.setLatLng(ponto);
            marker.setIcon(icone);
            marker.setPopupContent(popup);
          } else {
            marker = L.marker(ponto, { icon: icone }).addTo(obterMapaGeralCliente());
            marker.bindPopup(popup);
            marcadoresEntregadoresCliente.set(chaveMarcador, { marker, entregador_id: chave });
          }
          const botao = document.createElement("button");
          botao.type = "button";
          botao.textContent = "Ver no mapa";
          botao.addEventListener("click", () => {
            obterMapaGeralCliente().setView(marker.getLatLng(), 17, { animate: true });
            marker.openPopup();
          });
          item.appendChild(botao);
          comGps.push({ pedido, marker, nome, gpsRecente });
        } else {
          aguardando.push(nome + " (pedido #" + numero + ")");
        }
        listaFragmento.appendChild(item);
      });

      // Remove marcadores de pedidos que deixaram de estar em rota.
      const pedidosAtuais = new Set(pedidos.map(p => String(p.id)));
      for (const [pedidoId, registro] of marcadoresEntregadoresCliente.entries()) {
        if (!pedidosAtuais.has(pedidoId)) {
          try { registro.marker.remove(); } catch (_) {}
          marcadoresEntregadoresCliente.delete(pedidoId);
        }
      }

      lista.replaceChildren(listaFragmento);
      if (comGps.length) {
        obterMapaGeralCliente();
        if (!primeiraEnquadradaMapaCliente) {
          enquadrarTodosEntregadoresCliente();
          primeiraEnquadradaMapaCliente = true;
        }
      }
      const total = pedidos.length;
      const localizados = comGps.filter(item => item.gpsRecente).length;
      statusGps.textContent = localizados + " de " + total + " entregador(es) com GPS atualizado." +
        (aguardando.length ? " Aguardando localização: " + aguardando.join(", ") + "." : "");
      if (mapaAcompanhamentoCliente) {
        setTimeout(() => mapaAcompanhamentoCliente && mapaAcompanhamentoCliente.invalidateSize(), 100);
      }
    } catch (erro) {
      console.warn("LIGFOOD: erro ao consultar GPS dos entregadores:", erro);
      statusGps.textContent = "Não foi possível atualizar as localizações agora. Tentaremos novamente.";
    }
  }

  function iniciarAcompanhamentoMapaCliente(pedidos) {
    const ativos = (pedidos || []).filter(p =>
      p.status === "out_for_delivery" &&
      ["saiu_para_entrega", "chegou_cliente"].includes(p.etapa_entrega) &&
      p.entregador_id != null
    );
    const unicos = new Map();
    ativos.forEach(p => unicos.set(String(p.id), {
      id: String(p.id),
      entregador_id: p.entregador_id,
      nome_entregador: p.nome_entregador,
      restaurante: p.restaurante
    }));
    const novosPedidos = Array.from(unicos.values());
    if (!novosPedidos.length) {
      pararAcompanhamentoMapaCliente();
      return;
    }

    const secao = el("painel-mapa-entregador");
    secao.hidden = false;
    secao.classList.remove("pedido-mapa-vinculado");
    pedidosRastreadosCliente = novosPedidos;
    atualizarLocalizacaoEntregadoresCliente();
    if (intervaloLocalizacao) clearInterval(intervaloLocalizacao);
    intervaloLocalizacao = setInterval(atualizarLocalizacaoEntregadoresCliente, 5000);
  }

  const nomesStatus = {
    pending: "Pedido recebido",
    received: "Pedido recebido",
    preparing: "Em preparação",
    out_for_delivery: "Entregador saiu para entrega",
    delivered: "Pedido entregue",
    cancelled: "Pedido cancelado"
  };

  async function montarFormularioAvaliacaoPedido(cartao, pedido) {
    const secao = document.createElement("section");
    secao.className = "avaliacao-pedido";
    secao.style.cssText = "margin-top:16px;padding:15px;border:1px solid #cfe5d4;border-radius:12px;background:#f5fbf6;";

    const titulo = document.createElement("h3");
    titulo.textContent = "⭐ Avalie sua experiência";
    titulo.style.cssText = "margin:0 0 8px;color:#176b39;font-size:17px;";
    secao.appendChild(titulo);

    const retorno = document.createElement("p");
    retorno.setAttribute("role", "status");
    retorno.style.cssText = "margin:8px 0 0;font-size:13px;color:#365c40;";
    secao.appendChild(retorno);

    try {
      const { data: existente, error: erroBusca } = await iniciarBanco()
        .from("avaliacoes_restaurante")
        .select("id,nota,comentario,criado_em")
        .eq("pedido_id", Number(pedido.id))
        .maybeSingle();

      if (erroBusca) throw erroBusca;

      if (existente) {
        const estrelas = document.createElement("p");
        estrelas.textContent = "Sua avaliação: " + "★".repeat(Number(existente.nota)) + "☆".repeat(5 - Number(existente.nota));
        estrelas.style.cssText = "margin:6px 0;color:#d28a00;font-size:21px;letter-spacing:2px;";
        secao.insertBefore(estrelas, retorno);
        if (existente.comentario) {
          const comentario = document.createElement("p");
          comentario.textContent = existente.comentario;
          comentario.style.cssText = "margin:6px 0;color:#34483a;white-space:pre-wrap;";
          secao.insertBefore(comentario, retorno);
        }
        retorno.textContent = "Obrigado! Você já avaliou este pedido.";
        cartao.appendChild(secao);
        return;
      }

      const explicacao = document.createElement("p");
      explicacao.textContent = "Seu pedido foi entregue. Conte como foi sua experiência com o restaurante.";
      explicacao.style.cssText = "margin:0 0 10px;color:#52645a;font-size:13px;";
      secao.insertBefore(explicacao, retorno);

      const grupoEstrelas = document.createElement("div");
      grupoEstrelas.setAttribute("role", "group");
      grupoEstrelas.setAttribute("aria-label", "Escolha uma nota de 1 a 5 estrelas");
      grupoEstrelas.style.cssText = "display:flex;gap:7px;flex-wrap:wrap;margin:8px 0 12px;";
      let notaSelecionada = 0;
      const botoesEstrelas = [];

      function atualizarEstrelas() {
        botoesEstrelas.forEach((botao, indice) => {
          const ativo = indice < notaSelecionada;
          botao.textContent = ativo ? "★" : "☆";
          botao.setAttribute("aria-pressed", ativo ? "true" : "false");
          botao.style.color = ativo ? "#d28a00" : "#87938a";
        });
      }

      for (let nota = 1; nota <= 5; nota++) {
        const botaoEstrela = document.createElement("button");
        botaoEstrela.type = "button";
        botaoEstrela.textContent = "☆";
        botaoEstrela.setAttribute("aria-label", nota + (nota === 1 ? " estrela" : " estrelas"));
        botaoEstrela.setAttribute("aria-pressed", "false");
        botaoEstrela.style.cssText = "border:0;background:transparent;padding:2px;font-size:34px;line-height:1;cursor:pointer;color:#87938a;";
        botaoEstrela.addEventListener("click", () => {
          notaSelecionada = nota;
          atualizarEstrelas();
        });
        botoesEstrelas.push(botaoEstrela);
        grupoEstrelas.appendChild(botaoEstrela);
      }
      secao.insertBefore(grupoEstrelas, retorno);

      const comentario = document.createElement("textarea");
      comentario.maxLength = 1000;
      comentario.rows = 3;
      comentario.placeholder = "Deixe um comentário (opcional)";
      comentario.setAttribute("aria-label", "Comentário opcional sobre o restaurante");
      comentario.style.cssText = "box-sizing:border-box;width:100%;padding:11px;border:1px solid #cbd8ce;border-radius:9px;font:inherit;resize:vertical;";
      secao.insertBefore(comentario, retorno);

      const enviar = document.createElement("button");
      enviar.type = "button";
      enviar.textContent = "★ AVALIAR RESTAURANTE";
      enviar.style.cssText = "width:100%;min-height:48px;margin-top:10px;padding:12px 14px;border:0;border-radius:10px;background:#168a45;color:#fff;font-weight:800;font-size:15px;cursor:pointer;";
      secao.insertBefore(enviar, retorno);

      const fechar = document.createElement("button");
      fechar.type = "button";
      fechar.textContent = "FECHAR PEDIDO E IR PARA O HISTÓRICO";
      fechar.style.cssText = "width:100%;min-height:46px;margin-top:9px;padding:11px 12px;border:1px solid #cbd8ce;border-radius:10px;background:#fff;color:#176b39;font-weight:800;font-size:13px;cursor:pointer;";
      secao.insertBefore(fechar, retorno);

      fechar.addEventListener("click", async () => {
        if (!perfilClienteAtual?.id) {
          retorno.style.color = "#b42318";
          retorno.textContent = "Não foi possível confirmar seu cadastro. Entre novamente na sua conta.";
          return;
        }
        fechar.disabled = true;
        fechar.textContent = "Fechando pedido...";
        try {
          const { error } = await iniciarBanco()
            .from("pedidos_encerrados_cliente")
            .insert({ pedido_id: Number(pedido.id), cliente_id: perfilClienteAtual.id });
          if (error && String(error.code || "") !== "23505") throw error;
          retorno.style.color = "#168a45";
          retorno.textContent = "Pedido fechado. Movendo para seu histórico...";
          fechar.blur();
          interacaoAvaliacaoAtiva = false;
          await carregarPedidos();
        } catch (erro) {
          console.error("LIGFOOD: erro ao fechar pedido:", erro);
          retorno.style.color = "#b42318";
          retorno.textContent = erro.message || "Não foi possível fechar o pedido. Tente novamente.";
          fechar.disabled = false;
          fechar.textContent = "FECHAR PEDIDO E IR PARA O HISTÓRICO";
        }
      });

      enviar.addEventListener("click", async () => {
        if (!notaSelecionada) {
          retorno.style.color = "#b42318";
          retorno.textContent = "Escolha de 1 a 5 estrelas antes de enviar.";
          return;
        }
        if (!perfilClienteAtual?.id || !perfilClienteAtual?.nome) {
          retorno.style.color = "#b42318";
          retorno.textContent = "Não foi possível confirmar seu cadastro. Entre novamente na sua conta.";
          return;
        }

        enviar.disabled = true;
        enviar.textContent = "Enviando...";
        retorno.style.color = "#365c40";
        retorno.textContent = "Registrando sua avaliação...";
        try {
          const { error: erroEnvio } = await iniciarBanco()
            .from("avaliacoes_restaurante")
            .insert({
              pedido_id: Number(pedido.id),
              cliente_id: perfilClienteAtual.id,
              restaurante_id: Number(pedido.restaurante_id),
              nota: notaSelecionada,
              comentario: comentario.value.trim() || null,
              nome_cliente: perfilClienteAtual.nome
            });
          if (erroEnvio) throw erroEnvio;

          grupoEstrelas.replaceChildren();
          const confirmacao = document.createElement("strong");
          confirmacao.textContent = "★".repeat(notaSelecionada) + "☆".repeat(5 - notaSelecionada);
          confirmacao.style.cssText = "color:#d28a00;font-size:21px;letter-spacing:2px;";
          grupoEstrelas.appendChild(confirmacao);
          comentario.remove();
          enviar.remove();
          fechar.remove();
          retorno.style.color = "#168a45";
          retorno.textContent = "✓ Avaliação enviada! Obrigado por ajudar o LIGFOOD. Movendo para seu histórico...";
          enviar.blur();
          interacaoAvaliacaoAtiva = false;
          await carregarPedidos();
        } catch (erro) {
          console.error("LIGFOOD: erro ao enviar avaliação:", erro);
          retorno.style.color = "#b42318";
          retorno.textContent = String(erro.code || "") === "23505"
            ? "Este pedido já possui uma avaliação."
            : (erro.message || "Não foi possível enviar sua avaliação. Tente novamente.");
          enviar.disabled = false;
          enviar.textContent = "Enviar avaliação";
        }
      });

      cartao.appendChild(secao);
    } catch (erro) {
      console.warn("LIGFOOD: não foi possível consultar a avaliação do pedido:", erro);
      retorno.style.color = "#b42318";
      retorno.textContent = "Não foi possível verificar a avaliação deste pedido agora.";
      cartao.appendChild(secao);
    }
  }

  async function montarPedido(pedido, aguardandoAvaliacao = false) {
    const cartao = document.createElement("article");
    cartao.className = "pedido";
    cartao.dataset.pedidoId = String(pedido.id || "");
    const estadoPedido = String(pedido.status || "").toLowerCase();
    const pedidoEmAndamento = !["delivered", "cancelled"].includes(estadoPedido);
    if (pedidoEmAndamento) cartao.classList.add("pedido-em-andamento");
    const topo = document.createElement("div");
    topo.className = "pedido-topo";
    const restaurante = document.createElement("strong");
    restaurante.textContent = pedido.restaurante || "Restaurante LIGFOOD";
    const status = document.createElement("span");
    const estado = String(pedido.status || "").toLowerCase();
    const estadoExibido = estado === "ready" ? "preparing" : estado;
    status.className = "status";
    status.textContent = nomesStatus[estadoExibido] || "Em atualização";
    topo.append(restaurante, status);

    // Aviso ao cliente quando o entregador informar que chegou ao endereço.
    if (pedido.etapa_entrega === "chegou_cliente" && estado === "out_for_delivery") {
      const codigoAviso = document.createElement("div");
      codigoAviso.className = "mensagem-etapa";
      codigoAviso.style.cssText = "background:#fff7df;border:1px solid #f0d58c;color:#73510a;font-weight:800;";
      const codigoCliente = String(pedido.telefone_cliente || "").replace(/\D/g, "").slice(-4);
      codigoAviso.textContent = codigoCliente.length === 4
        ? "🔐 O entregador chegou! Informe a ele os quatro últimos números do seu cadastro para confirmar o recebimento. Seu código: " + codigoCliente
        : "🔐 O entregador chegou! Informe a ele os quatro últimos números do seu cadastro para confirmar o recebimento.";
      cartao.appendChild(codigoAviso);
    }

    const data = document.createElement("p");
    data.className = "pequeno";
    data.textContent = pedido.criado_em
      ? "Realizado em " + new Date(pedido.criado_em).toLocaleString("pt-BR")
      : "Data não disponível";

    const codigo = document.createElement("p");
    codigo.className = "pequeno";
    codigo.textContent = "Pedido: " + String(pedido.id || "").slice(0, 12);

    const total = document.createElement("p");
    total.innerHTML = "<strong>Total:</strong> " + Number(pedido.total || 0).toLocaleString("pt-BR", {style:"currency",currency:"BRL"});

    if (pedidoEmAndamento) {
      const entregaEmRota = estado === "out_for_delivery" &&
        ["saiu_para_entrega", "chegou_cliente"].includes(pedido.etapa_entrega) &&
        pedido.entregador_id != null;
      const seloAtivo = document.createElement(entregaEmRota ? "button" : "div");
      seloAtivo.className = "selo-pedido-ativo";
      if (entregaEmRota) {
        seloAtivo.type = "button";
        seloAtivo.textContent = "🛵 VER ENTREGADOR NO MAPA";
        seloAtivo.setAttribute("aria-label", "Ir para o mapa e acompanhar o entregador deste pedido");
        seloAtivo.style.cssText = "box-sizing:border-box;width:100%;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35;padding:9px 12px;border:0;cursor:pointer;font-size:12px;text-align:center;justify-content:center;";
        seloAtivo.addEventListener("click", () => {
          const painelMapa = el("painel-mapa-entregador");
          if (!painelMapa || painelMapa.hidden) {
            mensagem("O mapa ficará disponível assim que o entregador sair para a entrega.");
            return;
          }
          painelMapa.scrollIntoView({ behavior: "smooth", block: "start" });
          setTimeout(() => {
            if (mapaAcompanhamentoCliente) {
              mapaAcompanhamentoCliente.invalidateSize();
              const marcador = marcadoresEntregadoresCliente.get(String(pedido.id));
              if (marcador) {
                mapaAcompanhamentoCliente.setView(marcador.marker.getLatLng(), 16, { animate: true });
                marcador.marker.openPopup();
              }
            }
          }, 450);
        });
      } else {
        seloAtivo.textContent = "● PEDIDO EM ANDAMENTO";
      }
      cartao.append(topo, seloAtivo, data, codigo, total);
    } else {
      cartao.append(topo, data, codigo, total);
    }

    // DETALHES DO PEDIDO: produtos, endereço, pagamento e valores.
    const detalhes = document.createElement("details");
    detalhes.className = "detalhes-pedido";
    const resumo = document.createElement("summary");
    resumo.textContent = "TOQUE AQUI PARA VER SEU PEDIDO";
    detalhes.appendChild(resumo);

    const conteudo = document.createElement("div");
    conteudo.className = "conteudo-detalhes";

    const tituloItens = document.createElement("strong");
    tituloItens.textContent = "Produtos";
    conteudo.appendChild(tituloItens);

    // O Supabase normalmente entrega JSONB como array/objeto.
    // Esta conversão também aceita o caso em que a resposta venha como texto JSON.
    let itensRecebidos = pedido.itens;
    if (typeof itensRecebidos === "string") {
      try { itensRecebidos = JSON.parse(itensRecebidos); }
      catch (_) { itensRecebidos = []; }
    }
    const itens = Array.isArray(itensRecebidos)
      ? itensRecebidos
      : (itensRecebidos && typeof itensRecebidos === "object"
          ? Object.values(itensRecebidos)
          : []);

    const listaItens = document.createElement("ul");
    listaItens.className = "lista-itens";
    if (!itens.length) {
      const vazio = document.createElement("li");
      vazio.textContent = "Os itens deste pedido não estão disponíveis para exibição.";
      listaItens.appendChild(vazio);
    } else {
      itens.forEach(item => {
        const linha = document.createElement("li");
        const nome = item.nome || item.produto_nome || item.name || item.titulo ||
          (item.produto_id ? "Produto #" + item.produto_id : "Produto");
        const quantidadeBruta = item.quantidade ?? item.quantity ?? 1;
        const quantidade = Number(quantidadeBruta);
        const precoBruto = item.preco_unitario ?? item.preco ?? item.price ?? item.valor_unitario;
        const subtotalBruto = item.subtotal ?? item.total_item;
        const preco = precoBruto === null || precoBruto === undefined || precoBruto === ""
          ? NaN : Number(precoBruto);
        const subtotalItem = subtotalBruto === null || subtotalBruto === undefined || subtotalBruto === ""
          ? NaN : Number(subtotalBruto);
        let texto = String(nome) + " × " + (Number.isFinite(quantidade) ? quantidade : 1);
        if (Number.isFinite(subtotalItem)) {
          texto += " — " + dinheiro(subtotalItem);
        } else if (Number.isFinite(preco)) {
          texto += " — " + dinheiro(preco * (Number.isFinite(quantidade) ? quantidade : 1));
        }
        linha.textContent = texto;
        listaItens.appendChild(linha);
      });
    }
    conteudo.appendChild(listaItens);

    // Converter os valores sem transformar campos ausentes em R$ 0,00.
    // Quando vierem preenchidos pelo banco, serão exibidos exatamente como gravados.
    const dados = [
      ["Endereço de entrega", pedido.endereco_entrega],
      ["Forma de pagamento", pedido.forma_pagamento],
      ["Subtotal dos produtos", pedido.subtotal ?? pedido.subtotal_produtos],
      ["Taxa de entrega", pedido.taxa_entrega ?? pedido.frete],
      ["Desconto", pedido.desconto]
    ];
    dados.forEach(([rotulo, valor]) => {
      if (valor === null || valor === undefined || valor === "") return;
      const linha = document.createElement("p");
      linha.className = "linha-detalhe";
      const forte = document.createElement("strong");
      forte.textContent = rotulo + ": ";
      let exibicao = ["Subtotal dos produtos", "Taxa de entrega", "Desconto"].includes(rotulo)
        ? dinheiro(valor)
        : String(valor);

      // O LIGFOOD não utiliza CEP: ocultar apenas o aviso de CEP ausente
      // na exibição, sem alterar o endereço salvo no pedido.
      if (rotulo === "Endereço de entrega") {
        exibicao = exibicao
          .replace(/\(?\s*CEP:\s*Não informado\s*\)?\s*\|?\s*/gi, "")
          .replace(/^\\s*\\|\\s*|\\s*\\|\\s*$/g, "")
          .replace(/\\s{2,}/g, " ")
          .trim();
      }

      linha.append(forte, document.createTextNode(exibicao));
      conteudo.appendChild(linha);
    });

    if (pedido.observacoes) {
      const obs = document.createElement("p");
      obs.className = "linha-detalhe";
      const forte = document.createElement("strong");
      forte.textContent = "Observações: ";
      obs.append(forte, document.createTextNode(String(pedido.observacoes)));
      conteudo.appendChild(obs);
    }

    detalhes.appendChild(conteudo);
    cartao.appendChild(detalhes);

    // Para o cliente, "pronto" continua aparecendo como "em preparação"
    // até o entregador realmente sair para a entrega.
    const etapas = ["received", "preparing", "out_for_delivery", "delivered"];
    const mensagensEtapa = {
      pending: "⏳ Aguardando confirmação do restaurante. Assim que ele aceitar, atualizaremos esta etapa.",
      received: "✅ Pedido aceito! O restaurante confirmou que recebeu seu pedido.",
      preparing: "👨‍🍳 Seu pedido está sendo preparado pelo restaurante.",
      out_for_delivery: pedido.etapa_entrega === "chegou_cliente"
        ? (String(pedido.telefone_cliente || "").replace(/\D/g, "").slice(-4).length === 4
            ? "📍 O entregador chegou ao seu endereço. Informe os quatro últimos números do seu cadastro para confirmar o recebimento. Seu código: " + String(pedido.telefone_cliente).replace(/\D/g, "").slice(-4)
            : "📍 O entregador chegou ao seu endereço. Informe os quatro últimos números do seu cadastro para confirmar o recebimento.")
        : "🛵 O entregador saiu para entrega e está a caminho.",
      delivered: "🎉 Pedido entregue! Esperamos que aproveite sua refeição."
    };

    if (estado === "cancelled") {
      const aviso = document.createElement("div");
      aviso.className = "mensagem-cancelado";
      aviso.setAttribute("role", "status");
      aviso.textContent = "⚠️ Pedido cancelado. O acompanhamento deste pedido foi encerrado. Se precisar de ajuda, entre em contato com o restaurante.";
      cartao.appendChild(aviso);
    } else {
      const barra = document.createElement("div");
      barra.className = "etapas";
      const posicao = etapas.indexOf(estadoExibido);
      etapas.forEach((_, i) => {
        const parte = document.createElement("i");
        if (posicao >= 0 && i <= posicao) parte.className = "ativa";
        barra.appendChild(parte);
      });
      cartao.appendChild(barra);

      const avisoEtapa = document.createElement("p");
      avisoEtapa.className = "mensagem-etapa";
      avisoEtapa.setAttribute("role", "status");
      avisoEtapa.textContent = mensagensEtapa[estadoExibido] || "Estamos atualizando as informações do seu pedido.";
      cartao.appendChild(avisoEtapa);
    }

    // A avaliação só é oferecida depois da confirmação de entrega.
    if (estado === "delivered" && aguardandoAvaliacao) {
      await montarFormularioAvaliacaoPedido(cartao, pedido);
    } else if (estado === "delivered") {
      const encerrado = document.createElement("p");
      encerrado.className = "mensagem-etapa";
      encerrado.textContent = "✓ Pedido encerrado. Obrigado por escolher o LIGFOOD!";
      cartao.appendChild(encerrado);
    }

    return cartao;
  }

  async function carregarPedidos(silencioso = false) {
    // Não reconstruir a lista enquanto o cliente estiver interagindo com a avaliação.
    // Isso evita que a atualização automática a cada 15 segundos apague o comentário ou mova a página.
    if (document.activeElement?.closest?.(".avaliacao-pedido")) return;

    const sessao = await iniciarBanco().auth.getSession();
    const usuario = sessao.data?.session?.user;
    if (!usuario) {
      mostrarSessao(null);
      mensagem("Entre com seu e-mail e senha para ver seus pedidos.");
      return;
    }

    if (!silencioso) mensagem("Buscando seus pedidos...");
    el("atualizar").disabled = true;
    try {
      await carregarNomeCliente(usuario);
      if (!perfilClienteAtual?.id) {
        throw new Error("Não encontramos seu cadastro de cliente vinculado a esta conta.");
      }

      const { data, error } = await banco.rpc("ligfood_listar_meus_pedidos");
      if (error) {
        if (String(error.message || "").includes("ligfood_listar_meus_pedidos") ||
            String(error.code || "") === "PGRST202") {
          throw new Error("A página já está pronta, mas falta ativar a consulta segura no Supabase. Precisamos executar o SQL de configuração fornecido junto com esta atualização.");
        }
        throw error;
      }
      const pedidos = Array.isArray(data) ? data : [];
      const [resultadoAvaliacoes, resultadoEncerrados] = await Promise.all([
        banco.from("avaliacoes_restaurante").select("pedido_id").eq("cliente_id", perfilClienteAtual.id),
        banco.from("pedidos_encerrados_cliente").select("pedido_id").eq("cliente_id", perfilClienteAtual.id)
      ]);
      if (resultadoAvaliacoes.error) throw resultadoAvaliacoes.error;
      if (resultadoEncerrados.error) throw resultadoEncerrados.error;
      const idsAvaliados = new Set((resultadoAvaliacoes.data || []).map(x => String(x.pedido_id)));
      const idsEncerrados = new Set((resultadoEncerrados.data || []).map(x => String(x.pedido_id)));
      // Uma atualização que começou antes do toque não pode substituir a avaliação em uso.
      if (interacaoAvaliacaoAtiva || document.activeElement?.closest?.(".avaliacao-pedido")) return;
      const listaAtivos = el("pedidos-em-andamento");
      const listaHistorico = el("lista-historico");
      const painelMapa = el("painel-mapa-entregador");
      if (painelMapa) el("area-pedidos").insertAdjacentElement("afterend", painelMapa);
      listaAtivos.replaceChildren();
      listaHistorico.replaceChildren();
      const pedidosEntreguesPendentes = pedidos.filter(p =>
        String(p.status || "").toLowerCase() === "delivered" &&
        !idsAvaliados.has(String(p.id)) &&
        !idsEncerrados.has(String(p.id))
      );
      const pedidosAtivos = pedidos.filter(p => !["delivered", "cancelled"].includes(String(p.status || "").toLowerCase()));
      const pedidosHistorico = pedidos.filter(p =>
        String(p.status || "").toLowerCase() === "cancelled" ||
        (String(p.status || "").toLowerCase() === "delivered" &&
          (idsAvaliados.has(String(p.id)) || idsEncerrados.has(String(p.id))))
      );
      if (!pedidosAtivos.length && !pedidosEntreguesPendentes.length) {
        const vazio = document.createElement("p");
        vazio.textContent = "Você não tem pedidos em andamento no momento.";
        listaAtivos.appendChild(vazio);
      }
      for (const p of pedidosAtivos) {
        const cartaoPedido = await montarPedido(p);
        listaAtivos.appendChild(cartaoPedido);
      }
      for (const p of pedidosEntreguesPendentes) {
        const cartaoPedido = await montarPedido(p, true);
        listaAtivos.appendChild(cartaoPedido);
      }
      for (const p of pedidosHistorico) {
        const cartaoPedido = await montarPedido(p);
        listaHistorico.appendChild(cartaoPedido);
      }
      el("painel-historico").hidden = pedidosHistorico.length === 0;
      iniciarAcompanhamentoMapaCliente(pedidos);
      mensagem("");
    } catch (erro) {
      console.error("LIGFOOD acompanhamento:", erro);
      mensagem(erro.message || "Não foi possível consultar seus pedidos.", true);
    } finally {
      el("atualizar").disabled = false;
    }
  }

  async function entrar() {
    const email = el("email").value.trim();
    const senha = el("senha").value;
    if (!email || !senha) return mensagem("Informe seu e-mail e sua senha.", true);
    el("entrar").disabled = true;
    try {
      const { data, error } = await iniciarBanco().auth.signInWithPassword({email,password:senha});
      if (error) throw error;
      mostrarSessao(data.user);
      await carregarPedidos();
      if (intervalo) clearInterval(intervalo);
      intervalo = setInterval(() => carregarPedidos(true), 15000);
    } catch (erro) {
      mensagem("Não foi possível entrar: " + (erro.message || "confira seus dados."), true);
    } finally {
      el("entrar").disabled = false;
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    try {
      const client = iniciarBanco();
      el("entrar").addEventListener("click", entrar);
      el("senha").addEventListener("keydown", e => { if(e.key === "Enter") entrar(); });
      el("atualizar").addEventListener("click", () => carregarPedidos());
      // Suspender a atualização automática desde o primeiro toque na avaliação.
      el("area-pedidos").addEventListener("focusin", evento => {
        if (!evento.target.closest?.(".avaliacao-pedido")) return;
        interacaoAvaliacaoAtiva = true;
        if (intervalo) clearInterval(intervalo);
        intervalo = null;
      });
      el("area-pedidos").addEventListener("focusout", () => {
        setTimeout(async () => {
          if (el("area-pedidos").contains(document.activeElement) && document.activeElement.closest?.(".avaliacao-pedido")) return;
          interacaoAvaliacaoAtiva = false;
          const { data: sessaoAtual } = await iniciarBanco().auth.getSession();
          if (sessaoAtual.session?.user && !intervalo) intervalo = setInterval(carregarPedidos, 15000);
        }, 250);
      });
      const botaoCentralizar = el("centralizar-mapa-entregador");
      if (botaoCentralizar) botaoCentralizar.addEventListener("click", () => {
        if (mapaAcompanhamentoCliente && marcadoresEntregadoresCliente.size) {
          enquadrarTodosEntregadoresCliente();
        } else {
          mensagem("Aguardando a primeira localização dos entregadores.");
        }
      });
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      const usuario = data.session?.user || null;
      mostrarSessao(usuario);
      if (usuario) {
        await carregarPedidos();
        intervalo = setInterval(carregarPedidos, 15000);
      } else {
        mensagem("Entre com a mesma conta usada no LIGFOOD para consultar seus pedidos.");
      }
      client.auth.onAuthStateChange((evento, sessao) => {
        if (evento === "SIGNED_OUT") {
          mostrarSessao(null);
          mensagem("Você saiu da conta. Seus pedidos continuam salvos.");
        }
      });
    } catch (erro) {
      mensagem(erro.message || "Não foi possível iniciar a página.", true);
    }
  });
})();
/* =========================================================
   FIM — PÁGINA DE ACOMPANHAMENTO DO CLIENTE
   ========================================================= */