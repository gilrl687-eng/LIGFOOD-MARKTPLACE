/* LIGFOOD ENTREGADOR — Service Worker exclusivo do aplicativo */
const CACHE_ENTREGADOR = "ligfood-entregador-shell-v3";
const URL_ENTREGADOR = new URL("./entregador-teste.html", self.registration.scope).href;

self.addEventListener("install", evento => {
  evento.waitUntil(
    caches.open(CACHE_ENTREGADOR)
      .then(cache => cache.add(URL_ENTREGADOR))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", evento => {
  evento.waitUntil(
    caches.keys().then(chaves =>
      Promise.all(chaves
        .filter(chave => chave.startsWith("ligfood-entregador-") && chave !== CACHE_ENTREGADOR)
        .map(chave => caches.delete(chave))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", evento => {
  const requisicao = evento.request;
  const url = new URL(requisicao.url);
  if (requisicao.method !== "GET" || requisicao.mode !== "navigate" || url.href.split("?")[0] !== URL_ENTREGADOR) return;
  evento.respondWith(
    fetch(requisicao).then(resposta => {
      if (resposta && resposta.ok) {
        const copia = resposta.clone();
        caches.open(CACHE_ENTREGADOR).then(cache => cache.put(URL_ENTREGADOR, copia));
      }
      return resposta;
    }).catch(() =>
      caches.match(URL_ENTREGADOR).then(resposta =>
        resposta || new Response("Você está sem conexão. Conecte-se à internet para acessar suas entregas.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        })
      )
    )
  );
});

self.addEventListener("push", evento => {
  let dados = {};
  try { dados = evento.data ? evento.data.json() : {}; }
  catch (_) { dados = { body: evento.data ? evento.data.text() : "Uma nova entrega está disponível." }; }
  const pedidoId = dados.pedido_id || "";
  const opcoes = {
    body: dados.body || "Uma nova entrega foi atribuída a você. Toque para abrir.",
    tag: dados.tag || ("ligfood-entrega-" + pedidoId),
    renotify: false,
    requireInteraction: true,
    icon: "./icons/ligfood-entregador.svg",
    badge: "./icons/ligfood-entregador.svg",
    ...(dados.isUpdate ? { actions: [{ action: "update", title: "ATUALIZAR AGORA" }] } : {}),
    data: { url: dados.url || (new URL("./entregador-teste.html" + (pedidoId ? "?pedido=" + encodeURIComponent(pedidoId) : ""), self.registration.scope)).href, isUpdate: !!dados.isUpdate }
  };

  evento.waitUntil((async () => {
    try {
      await self.registration.showNotification(dados.title || "🛵 Nova entrega no LIGFOOD", opcoes);
    } catch (erro) {
      // Diagnóstico temporário: confirma que o Push chegou mesmo se a notificação normal falhar.
      await self.registration.showNotification("LIGFOOD — Push recebido", {
        body: "O celular recebeu o Push, mas falhou ao exibir o alerta normal: " + String(erro?.message || erro),
        tag: "ligfood-diagnostico-push",
        renotify: true,
        requireInteraction: true,
        data: opcoes.data
      });
    }
  })());
});

self.addEventListener("notificationclick", evento => {
  evento.notification.close();
  const dados = evento.notification.data || {};
  const urlBase = dados.url || new URL("./entregador-teste.html", self.registration.scope).href;
  evento.waitUntil((async () => {
    if (dados.isUpdate && (evento.action === "update" || !evento.action)) {
      try { await self.registration.update(); } catch (erro) { console.warn("Falha ao verificar atualização:", erro); }
    }
    const url = new URL(urlBase);
    if (dados.isUpdate) url.searchParams.set("atualizacao", String(Date.now()));
    const destino = url.href;
    const janelas = await clients.matchAll({ type: "window", includeUncontrolled: true });
    {
      for (const janela of janelas) {
        if (janela.url.startsWith(self.registration.scope)) {
          if (typeof janela.navigate === "function") janela.navigate(destino);
          return janela.focus();
        }
      }
      return clients.openWindow(destino);
    }
  })());
});
