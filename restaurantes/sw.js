const CACHE="ligfood-restaurantes-shell-v47";
const FILES=["./","./index.html","./styles.css?v=54","./app.js?v=133","./manifest.json","./icons/ligfood-restaurantes.svg"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));});
self.addEventListener("message",event=>{if(event.data&&event.data.type==="LIGFOOD_SKIP_WAITING")self.skipWaiting();});
self.addEventListener("push",event=>{
 let data={};
 try{data=event.data?event.data.json():{};}catch(_){data={body:event.data?event.data.text():"Um novo pedido chegou para sua loja."};}
 const title=data.title||"🔔 Novo pedido no LIGFOOD";
 const options={
  body:data.body||"Um novo pedido está aguardando atendimento.",
  tag:data.tag||"ligfood-parceiro-novo-pedido",
  renotify:true,requireInteraction:true,
  data:{url:data.url||new URL("./",self.registration.scope).href}
 };
 event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const target=event.notification.data&&event.notification.data.url||new URL("./",self.registration.scope).href;
 event.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(windows=>{
  for(const client of windows){
   if(client.url.startsWith(self.registration.scope)){
    if(typeof client.navigate==="function")client.navigate(target);
    return client.focus();
   }
  }
  return clients.openWindow(target);
 }));
});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",event=>{const url=new URL(event.request.url);if(event.request.method!=="GET"||url.origin!==self.location.origin||!url.pathname.startsWith(new URL("./",self.registration.scope).pathname))return;event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}return response;}).catch(()=>caches.match(event.request).then(hit=>hit||caches.match("./index.html"))));});