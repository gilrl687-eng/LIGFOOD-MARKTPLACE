/* =========================================================
   LIGFOOD — SERVICE WORKER
   Notificações push de novos pedidos
   ========================================================= */

self.addEventListener("push", evento => {
  let dados = {};

  try {
    dados = evento.data ? evento.data.json() : {};
  } catch (erro) {
    dados = {
      title: "Novo pedido no LIGFOOD",
      body: evento.data ? evento.data.text() : "Você recebeu um novo pedido."
    };
  }

  const titulo = dados.title || "🔔 Novo pedido no LIGFOOD";
  const opcoes = {
    body: dados.body || "Um novo pedido está aguardando atendimento.",
    tag: dados.tag || "ligfood-novo-pedido",
    renotify: true,
    requireInteraction: true,
    data: {
      url: dados.url || new URL("./?v=2#area-master", self.registration.scope).href
    }
  };

  evento.waitUntil(
    self.registration.showNotification(titulo, opcoes)
  );
});

self.addEventListener("notificationclick", evento => {
  evento.notification.close();

  const destino = evento.notification.data?.url ||
    new URL("./?v=2#area-master", self.registration.scope).href;

  evento.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(janelas => {
      for (const janela of janelas) {
        if (janela.url.startsWith(self.registration.scope)) {
          if (typeof janela.navigate === "function") {
            janela.navigate(destino);
          }
          return janela.focus();
        }
      }

      return clients.openWindow(destino);
    })
  );
});

/* =========================================================
   FIM — SERVICE WORKER LIGFOOD
   ========================================================= */
