const CACHE="ligfood-restaurantes-shell-v102";
const FILES=["./","./index.html","./styles.css?v=71","./app.js?v=177","./manifest.json","./icons/ligfood-restaurantes-v2.svg"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));});
self.addEventListener("message",event=>{if(event.data&&event.data.type==="LIGFOOD_SKIP_WAITING")self.skipWaiting();});
self.addEventListener("push",event=>{
 let data={};
 try{data=event.data?event.data.json():{};}catch(_){data={body:event.data?event.data.text():"Um novo pedido chegou para sua loja."};}
 const title=data.title||"🔔 Novo pedido no LIGFOOD";
 const body=data.body||"Um novo pedido está aguardando atendimento.";
 const isUpdate=data.type==="app_update"||data.isUpdate===true||/atualiza|nova versão|nova versao|versão nova|versao nova/i.test(title+" "+body);
 const options={
  body,
  tag:data.tag||"ligfood-parceiro-novo-pedido",
  renotify:true,requireInteraction:true,
  ...(isUpdate?{actions:[{action:"update",title:"ATUALIZAR AGORA"}]}:{}),
  data:{url:data.url||new URL("./",self.registration.scope).href,isUpdate}
 };
 event.waitUntil(self.registration.showNotification(title,options));
});
async function openPartnerPortal(target){
 const windows=await clients.matchAll({type:"window",includeUncontrolled:true});
 for(const client of windows){
  if(client.url.startsWith(self.registration.scope)){
   await client.navigate(target);
   return client.focus();
  }
 }
 return clients.openWindow(target);
}
async function updatePartnerPwa(target){
 const registration=self.registration;
 try{
  await registration.update();
  let worker=registration.waiting;
  if(!worker&&registration.installing){
   worker=registration.installing;
   await new Promise(resolve=>{
    if(worker.state==="installed"||worker.state==="activated"||worker.state==="redundant"){resolve();return;}
    const done=()=>{if(worker.state==="installed"||worker.state==="activated"||worker.state==="redundant"){worker.removeEventListener("statechange",done);resolve();}};
    worker.addEventListener("statechange",done);
    setTimeout(()=>{worker.removeEventListener("statechange",done);resolve();},20000);
   });
   worker=registration.waiting||worker;
  }
  if(worker&&worker.state!=="activated"&&worker.state!=="redundant"){
   if(worker.state==="installed")worker.postMessage({type:"LIGFOOD_SKIP_WAITING"});
   await new Promise(resolve=>{
    if(worker.state==="activated"||worker.state==="redundant"){resolve();return;}
    const done=()=>{if(worker.state==="activated"||worker.state==="redundant"){worker.removeEventListener("statechange",done);resolve();}};
    worker.addEventListener("statechange",done);
    setTimeout(()=>{worker.removeEventListener("statechange",done);resolve();},20000);
   });
  }
 }catch(error){console.error("Não foi possível verificar a atualização do PWA parceiro:",error);}
 const url=new URL(target,self.registration.scope);
 url.searchParams.set("atualizacao","1");
 url.searchParams.set("v",String(Date.now()));
 return openPartnerPortal(url.href);
}
self.addEventListener("notificationclick",event=>{
 const notification=event.notification;
 notification.close();
 const target=notification.data&&notification.data.url||new URL("./",self.registration.scope).href;
 const shouldUpdate=!!(notification.data&&notification.data.isUpdate);
 event.waitUntil(shouldUpdate&&(event.action==="update"||!event.action)?updatePartnerPwa(target):openPartnerPortal(target));
});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("ligfood-restaurantes-shell-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",event=>{const request=event.request;const url=new URL(request.url);if(request.method!=="GET"||url.origin!==self.location.origin||!url.pathname.startsWith(new URL("./",self.registration.scope).pathname))return;event.respondWith(fetch(request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}return response;}).catch(async()=>{const cached=await caches.match(request,{ignoreSearch:true});if(cached)return cached;if(request.mode==="navigate"){const page=await caches.match("./index.html");if(page)return page;}return new Response("Recurso indisponível no momento.",{status:503,statusText:"Service Unavailable",headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});}));});
