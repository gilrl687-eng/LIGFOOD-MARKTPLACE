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
      url: dados.url || new URL("./master.html", self.registration.scope).href
    }
  };

  evento.waitUntil(
    self.registration.showNotification(titulo, opcoes)
  );
});

self.addEventListener("notificationclick", evento => {
  evento.notification.close();

  let destino = evento.notification.data?.url ||
    new URL("./master.html", self.registration.scope).href;

  try {
    const urlDestino = new URL(destino, self.registration.scope);
    if (urlDestino.hash === "#area-master") destino = new URL("./master.html", self.registration.scope).href;
  } catch (erro) {
    destino = new URL("./master.html", self.registration.scope).href;
  }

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
