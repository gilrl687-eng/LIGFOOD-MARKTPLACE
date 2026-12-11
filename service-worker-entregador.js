/* LIGFOOD ENTREGADOR — service worker isolado do Marketplace */
const CACHE_ENTREGADOR = "ligfood-entregador-shell-v1";
const URL_ENTREGADOR = new URL("./entregador.html", self.registration.scope).href;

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
