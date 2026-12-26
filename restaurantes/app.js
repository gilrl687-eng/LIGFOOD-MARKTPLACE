(() => {
"use strict";
const $=id=>document.getElementById(id);
const HISTORY_PAGE_SIZE=20;
let historyPage=0,historyTotal=0,historyRequest=0;
let reviewsCache=[];
let reviewsCurrentPage=1;
const REVIEWS_PAGE_SIZE=10;
let reviewNotificationTimer=null,reviewNotificationBusy=false,reviewNotificationRestaurantId=null;
let reviewNotificationSeenIds=new Set(),reviewNotificationBaselineReady=false;
let activeOrdersFilter="new";
let categoriesCache=[];

/* Preferências de acessibilidade: armazenadas somente neste aparelho */
const accessibilityDefaults={font:"normal",theme:"auto",contrast:false};
let accessibilitySettings={...accessibilityDefaults};
try{const saved=JSON.parse(localStorage.getItem("ligfood_partner_accessibility")||"null");if(saved&&typeof saved==="object")accessibilitySettings={...accessibilityDefaults,...saved};}catch(_){}
function applyAccessibilitySettings(){
 const root=document.documentElement;
 root.dataset.a11yFont=["normal","large","xlarge"].includes(accessibilitySettings.font)?accessibilitySettings.font:"normal";
 root.dataset.a11yTheme=["auto","light","dark"].includes(accessibilitySettings.theme)?accessibilitySettings.theme:"auto";
 root.dataset.a11yContrast=accessibilitySettings.contrast?"high":"normal";
 const font=$("accessibilityFont"),theme=$("accessibilityTheme"),contrast=$("accessibilityContrast");
 if(font)font.value=root.dataset.a11yFont;
 if(theme)theme.value=root.dataset.a11yTheme;
 if(contrast)contrast.checked=!!accessibilitySettings.contrast;
}
function saveAccessibilitySettings(){
 try{localStorage.setItem("ligfood_partner_accessibility",JSON.stringify(accessibilitySettings));}catch(_){}
 applyAccessibilitySettings();
}
applyAccessibilitySettings();
const accessibilityPanel=$("accessibilityPanel"),accessibilityButton=$("accessibilityBtn");
function closeAccessibilityPanel(){accessibilityPanel?.classList.add("hidden");accessibilityButton?.setAttribute("aria-expanded","false");}
accessibilityButton?.addEventListener("click",()=>{const opening=accessibilityPanel.classList.contains("hidden");accessibilityPanel.classList.toggle("hidden",!opening);accessibilityButton.setAttribute("aria-expanded",String(opening));if(opening)$("accessibilityFont")?.focus();});
$("accessibilityClose")?.addEventListener("click",closeAccessibilityPanel);
$("accessibilityFont")?.addEventListener("change",e=>{accessibilitySettings.font=e.target.value;saveAccessibilitySettings();});
$("accessibilityTheme")?.addEventListener("change",e=>{accessibilitySettings.theme=e.target.value;saveAccessibilitySettings();});
$("accessibilityContrast")?.addEventListener("change",e=>{accessibilitySettings.contrast=e.target.checked;saveAccessibilitySettings();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&accessibilityPanel&&!accessibilityPanel.classList.contains("hidden")){closeAccessibilityPanel();accessibilityButton?.focus();}});
$("accessibilityRead")?.addEventListener("click",()=>{
 if(!("speechSynthesis" in window)||!("SpeechSynthesisUtterance" in window)){ $("accessibilityMessage").textContent="A leitura em voz alta não está disponível neste navegador.";return; }
 window.speechSynthesis.cancel();
 const visibleView=[...document.querySelectorAll("#authView,#applicationView,#pendingView,#dashboardView")].find(view=>!view.classList.contains("hidden"));
 const textToRead=(visibleView?.innerText||"").replace(/\s+/g," ").trim().slice(0,12000);
 if(!textToRead){$("accessibilityMessage").textContent="Não há conteúdo disponível para leitura nesta tela.";return;}
 const utterance=new SpeechSynthesisUtterance(textToRead);utterance.lang="pt-BR";
 utterance.onstart=()=>{$("accessibilityMessage").textContent="Leitura em andamento.";};
 utterance.onend=()=>{$("accessibilityMessage").textContent="Leitura concluída.";};
 utterance.onerror=()=>{$("accessibilityMessage").textContent="Não foi possível concluir a leitura. Tente novamente.";};
 window.speechSynthesis.speak(utterance);
});
$("accessibilityStop")?.addEventListener("click",()=>{if("speechSynthesis" in window)window.speechSynthesis.cancel();$("accessibilityMessage").textContent="Leitura interrompida.";});

window.ligfoodAlternarSenha=function(toggle){const field=toggle&&toggle.closest(".password-field");const input=field&&field.querySelector("input");if(!input)return;const show=input.type==="password";input.type=show?"text":"password";toggle.setAttribute("aria-label",show?"Ocultar senha":"Mostrar senha");toggle.title=show?"Ocultar senha":"Mostrar senha";toggle.innerHTML=show?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c6.4 0 10 7 10 7a16 16 0 01-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';};
window.ligfoodTrocarAba=function(tab){
 if(tab!=="login"&&tab!=="signup")return;
 document.querySelectorAll("button[data-tab]").forEach(item=>{
  const active=item.dataset.tab===tab;
  item.classList.toggle("active",active);
  item.setAttribute("aria-pressed",active?"true":"false");
 });
 $("loginForm").classList.toggle("hidden",tab!=="login");
 $("signupForm").classList.toggle("hidden",tab!=="signup");
 const message=$("authMessage");if(message){message.textContent="";message.style.color="";}
};
const tabs=document.querySelector(".tabs");
if(tabs)tabs.addEventListener("click",event=>{
 const tab=event.target.closest("button[data-tab]");
 if(!tab)return;
 event.preventDefault();
 window.ligfoodTrocarAba(tab.dataset.tab);
});
const SUPABASE_URL="https://qhqueokgdvcsasnkasma.supabase.co";
const SUPABASE_KEY="sb_publishable_uGmrlDRP7Ls6fuhobe0NZQ_os7NWSE2";
if(!window.supabase||typeof window.supabase.createClient!=="function"){
 ["loginForm","signupForm"].forEach(id=>{const form=$(id);if(form)form.addEventListener("submit",event=>{event.preventDefault();const message=$("authMessage");if(message){message.textContent="O serviço de acesso não carregou. Verifique sua conexão e tente novamente.";message.style.color="#b42318";}});});
 const message=$("authMessage");
 if(message){message.textContent="Carregando o serviço de acesso… Se não iniciar, atualize a página.";message.style.color="#b42318";}
 return;
}
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{storageKey:"ligfood-restaurante-pwa-auth",storage:window.localStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let currentUser=null, restaurantId=null, realtimeChannel=null, installPrompt=null, ordersSyncTimer=null, radarStartAt=null,currentSchedule=null;
let ordersLoadPromise=null, ordersLoadQueued=false, ordersRealtimeState="connecting", ordersLastUpdatedAt=null;
let knownOrderIds=null;

const PARTNER_PUSH_PUBLIC_KEY="BIEBOspF-LJTSGL2Yhi8rm8CDhIr-CJVHSG6EaP0QI9hO88fY8KUBh7Dosp_riKwvtKTI89iAydfP2zdiWueGgQ";
function partnerPushKeyBytes(value){
 const padding="=".repeat((4-value.length%4)%4);
 const base64=(value+padding).replace(/-/g,"+").replace(/_/g,"/");
 const binary=atob(base64);
 return Uint8Array.from(binary,char=>char.charCodeAt(0));
}
function partnerPushStatus(message,error=false){
 const el=$("partnerPushStatus");
 if(el){el.textContent=message;el.style.color=error?"#b42318":"#116b3b";}
}
async function preparePartnerPush(){
 const button=$("enablePartnerPush");
 if(!button||!currentUser?.id||!restaurantId)return;
 if(!("Notification" in window)||!("PushManager" in window)||!("serviceWorker" in navigator)){
  button.disabled=true;partnerPushStatus("Este navegador não oferece suporte a notificações push.",true);return;
 }
 if(Notification.permission==="denied"){
  button.disabled=true;partnerPushStatus("As notificações estão bloqueadas nas permissões do navegador.",true);return;
 }
 try{
  const registration=await navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"});
  const subscription=await registration.pushManager.getSubscription();
  if(subscription&&Notification.permission==="granted"){
   const {error}=await db.from("push_subscriptions_restaurantes").upsert({
    user_id:currentUser.id,restaurante_id:Number(restaurantId),endpoint:subscription.endpoint,
    subscription:subscription.toJSON(),user_agent:navigator.userAgent,updated_at:new Date().toISOString()
   },{onConflict:"endpoint"});
   if(error)throw error;
   button.textContent="✓ Notificações ativadas";
   partnerPushStatus("Este aparelho está cadastrado para receber avisos de novos pedidos.");
  }else{
   button.textContent="Ativar notificações";
   partnerPushStatus("Ative para receber alertas de novos pedidos mesmo quando o portal estiver fechado.");
  }
 }catch(error){
  console.error("LIGFOOD: falha ao verificar push do parceiro:",error);
  partnerPushStatus(error.message||"Não foi possível preparar as notificações.",true);
 }
}
async function activatePartnerPush(){
 const button=$("enablePartnerPush");
 if(!button||!currentUser?.id||!restaurantId)return;
 const original=button.textContent;button.disabled=true;button.textContent="Ativando…";
 try{
  if(!("Notification" in window)||!("PushManager" in window))throw new Error("Este navegador não oferece suporte a notificações push.");
  const registration=await navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"});
  let permission=Notification.permission;
  if(permission==="default")permission=await Notification.requestPermission();
  if(permission!=="granted")throw new Error("Permissão de notificações não concedida. Autorize o LIGFOOD nas configurações do navegador.");
  let subscription=await registration.pushManager.getSubscription();
  if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:partnerPushKeyBytes(PARTNER_PUSH_PUBLIC_KEY)});
  const {error}=await db.from("push_subscriptions_restaurantes").upsert({
   user_id:currentUser.id,restaurante_id:Number(restaurantId),endpoint:subscription.endpoint,
   subscription:subscription.toJSON(),user_agent:navigator.userAgent,updated_at:new Date().toISOString()
  },{onConflict:"endpoint"});
  if(error)throw error;
  button.textContent="✓ Notificações ativadas";
  partnerPushStatus("Celular cadastrado! Você receberá um alerta quando chegar um novo pedido.");
 }catch(error){
  console.error("LIGFOOD: não foi possível ativar push do parceiro:",error);
  button.textContent=original;partnerPushStatus(error.message||"Não foi possível ativar as notificações.",true);
 }finally{button.disabled=false;}
}
$("enablePartnerPush")?.addEventListener("click",activatePartnerPush);

function updateOrdersSyncStatus(message){const el=$("ordersSyncStatus");if(el)el.textContent=message;}const views=["authView","applicationView","pendingView","sessionRecoveryView","dashboardView"];
function showView(id){views.forEach(v=>{const el=$(v);const visible=v===id;el.hidden=!visible;el.classList.toggle("hidden",!visible);el.style.setProperty("display",visible?"":"none","important");});["accessibilityBtn","reviewNotificationsBtn"].forEach(controlId=>{const control=$(controlId);if(control)control.classList.toggle("hidden",id!=="dashboardView");});}
function msg(id,text,error=false){$(id).textContent=text;$(id).style.color=error?"#b42318":"#116b3b";}
let partnerLocationMap=null,partnerLocationMarker=null,partnerLocationCoords=null,partnerLocationLeafletPromise=null;
let partnerLocationSavedCoords=null;
function partnerLocationMessage(text,error=false){const el=$("partnerLocationMessage");if(el){el.textContent=text;el.style.color=error?"#b42318":"#116b3b";}}
function partnerLocationStatus(text){const el=$("partnerLocationStatus");if(el)el.textContent=text;}
function partnerLocationSetPoint(latlng){
 partnerLocationCoords={lat:Number(latlng.lat),lng:Number(latlng.lng)};
 if(partnerLocationMarker)partnerLocationMarker.setLatLng(latlng);
 else partnerLocationMarker=window.L.marker(latlng,{draggable:true}).addTo(partnerLocationMap);
 partnerLocationMarker.off("dragend").on("dragend",()=>partnerLocationSetPoint(partnerLocationMarker.getLatLng()));
 $("partnerLocationCoords").textContent="Latitude: "+partnerLocationCoords.lat.toFixed(6)+" · Longitude: "+partnerLocationCoords.lng.toFixed(6);
 $("partnerLocationSave").disabled=false;
 partnerLocationStatus("Ponto marcado. Confira se o marcador está exatamente na entrada da loja.");
}
function partnerLocationLoadLeaflet(){
 if(window.L)return Promise.resolve();
 if(partnerLocationLeafletPromise)return partnerLocationLeafletPromise;
 partnerLocationLeafletPromise=new Promise((resolve,reject)=>{
  const script=document.createElement("script");script.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
  script.onload=()=>window.L?resolve():reject(new Error("Biblioteca do mapa indisponível."));
  script.onerror=()=>reject(new Error("Não foi possível carregar o mapa. Verifique a conexão."));
  document.head.appendChild(script);
 });
 return partnerLocationLeafletPromise;
}
async function partnerLocationInitMap(){
 if(partnerLocationMap)return;
 const box=$("partnerLocationMap");if(!box)return;
 try{
  await partnerLocationLoadLeaflet();
  partnerLocationMap=window.L.map(box).setView([-23.43,-46.53],14);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(partnerLocationMap);
  partnerLocationMap.on("click",event=>partnerLocationSetPoint(event.latlng));
  if(partnerLocationSavedCoords){partnerLocationMap.setView(partnerLocationSavedCoords,18);partnerLocationSetPoint(partnerLocationSavedCoords);$("partnerLocationSave").disabled=true;partnerLocationStatus("Localização salva carregada do cadastro da loja.");$("partnerLocationCoords").textContent="Latitude: "+partnerLocationSavedCoords.lat.toFixed(6)+" · Longitude: "+partnerLocationSavedCoords.lng.toFixed(6)+" · Salva";}
  setTimeout(()=>partnerLocationMap&&partnerLocationMap.invalidateSize(),150);
 }catch(error){partnerLocationStatus(error.message||"Não foi possível abrir o mapa.");partnerLocationMessage(error.message||"Erro ao abrir o mapa.",true);}
}
async function partnerLocationFindAddress(){
 const address=$("partnerLocationAddress")?.value?.trim();
 if(!address){partnerLocationMessage("O endereço da loja não está disponível.",true);return;}
 const button=$("partnerLocationFind");button.disabled=true;button.textContent="Localizando…";
 try{
  await partnerLocationInitMap();if(!partnerLocationMap)throw new Error("O mapa não está disponível.");
  const response=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q="+encodeURIComponent(address),{headers:{"Accept-Language":"pt-BR"}});
  if(!response.ok)throw new Error("O serviço de localização não respondeu. Tente novamente.");
  const results=await response.json();
  if(!Array.isArray(results)||!results.length){partnerLocationStatus("Endereço não localizado automaticamente. Aproxime o mapa e toque no ponto correto.");partnerLocationMessage("Não encontrei esse endereço com precisão. Você pode marcar manualmente no mapa.");return;}
  const point={lat:Number(results[0].lat),lng:Number(results[0].lon)};
  partnerLocationMap.setView(point,18);partnerLocationSetPoint(point);
  partnerLocationStatus("Endereço encontrado de forma aproximada. Confirme a entrada exata arrastando o marcador.");
  partnerLocationMessage("O ponto encontrado é apenas uma referência. Confira a entrada antes de salvar.");
 }catch(error){partnerLocationMessage(error.message||"Não foi possível localizar o endereço.",true);}
 finally{button.disabled=false;button.textContent="Localizar endereço no mapa";}
}
async function partnerLocationSave(){
 if(!partnerLocationCoords||!restaurantId){partnerLocationMessage("Marque o ponto correto no mapa antes de salvar.",true);return;}
 const button=$("partnerLocationSave");button.disabled=true;button.textContent="Salvando…";
 try{
  const {data,error}=await db.rpc("ligfood_parceiro_salvar_localizacao",{p_restaurante_id:restaurantId,p_latitude:partnerLocationCoords.lat,p_longitude:partnerLocationCoords.lng});
  if(error)throw error;
  if(!data||!data.length)throw new Error("O banco não confirmou a gravação.");
  partnerLocationSavedCoords={lat:Number(data[0].latitude),lng:Number(data[0].longitude)};
  if(partnerLocationMap){partnerLocationMap.setView(partnerLocationSavedCoords,18);partnerLocationSetPoint(partnerLocationSavedCoords);}
  $("partnerLocationSave").disabled=true;
  partnerLocationMessage("Localização confirmada e salva com sucesso.");
  partnerLocationStatus("Localização validada em "+new Date(data[0].localizacao_validada_em).toLocaleString("pt-BR")+".");
  $("partnerLocationCoords").textContent="Latitude: "+partnerLocationSavedCoords.lat.toFixed(6)+" · Longitude: "+partnerLocationSavedCoords.lng.toFixed(6)+" · Salva";
 }catch(error){console.error("Falha ao salvar localização:",error);partnerLocationMessage("Não foi possível salvar: "+(error.message||"erro inesperado."),true);}
 finally{button.disabled=false;button.textContent="Confirmar e salvar localização";}
}
$("partnerLocationSection")?.addEventListener("toggle",event=>{if(event.currentTarget.open){partnerLocationInitMap();}});
$("partnerLocationFind")?.addEventListener("click",partnerLocationFindAddress);
$("partnerLocationSave")?.addEventListener("click",partnerLocationSave);

function showSessionRecovery(message){showView("sessionRecoveryView");const target=$("sessionRecoveryMessage");if(target)target.textContent=message||"Não foi possível carregar os dados da loja. Sua sessão foi preservada. Tente novamente."; }
function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function money(v){return Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});}
function statusLabel(s){return ({received:"Recebido",pending:"Pendente",preparing:"Em preparo",ready:"Pronto",out_for_delivery:"Saiu para entrega",delivered:"Entregue",cancelled:"Cancelado",cancelled_by_restaurant:"Cancelado"})[s]||s||"—";}
let initialSessionResolved=false,initialSessionTimeout=null;
function finishInitialSession(session){
 if(initialSessionResolved)return;
 initialSessionResolved=true;
 if(initialSessionTimeout){clearTimeout(initialSessionTimeout);initialSessionTimeout=null;}
 if(!session?.user){currentUser=null;showView("authView");return;}
 currentUser=session.user;
 setTimeout(()=>{Promise.resolve(routeUser()).catch(error=>{console.error("Erro ao abrir o painel após restaurar a sessão:",error);showSessionRecovery("Sua sessão foi recuperada, mas não foi possível abrir o painel agora. Toque em Tentar novamente.");});},0);
}
function start(){
 if(initialSessionResolved)return;
 initialSessionTimeout=setTimeout(()=>{
  if(initialSessionResolved)return;
  console.error("O Supabase não confirmou a sessão inicial dentro do prazo.");
  showSessionRecovery("Estamos verificando seu acesso. Sua sessão não foi encerrada. Toque em Tentar novamente.");
 },10000);
}
async function routeUser(){
 if(!currentUser?.id){showView("authView");return;}
 const {data:link,error:linkError}=await db.from("restaurante_usuarios").select("restaurante_id").eq("user_id",currentUser.id).maybeSingle();
 if(linkError){console.error("Falha temporária ao verificar o vínculo do parceiro:",linkError);showSessionRecovery("Não foi possível consultar o vínculo da sua loja agora. Seu acesso continua salvo. Toque em Tentar novamente.");return;}
 if(link){
  restaurantId=link.restaurante_id;
  const {data:shop,error}=await db.from("restaurantes").select("id,nome,endereco,latitude,longitude,localizacao_validada_em,telefone,ativo,recebendo_pedidos,radar_vendas_desde,horario_abertura,horario_fechamento,dias_funcionamento,tempo_preparo_minimo_minutos,tempo_preparo_maximo_minutos").eq("id",restaurantId).maybeSingle();
  if(error||!shop){console.error("Falha ao carregar os dados da loja:",error);showSessionRecovery("Não foi possível carregar os dados da sua loja agora. Sua sessão continua ativa. Toque em Tentar novamente.");return;}
  partnerLocationSavedCoords=shop.latitude!==null&&shop.latitude!==undefined&&shop.longitude!==null&&shop.longitude!==undefined&&Number.isFinite(Number(shop.latitude))&&Number.isFinite(Number(shop.longitude))?{lat:Number(shop.latitude),lng:Number(shop.longitude)}:null;
  radarStartAt=shop.radar_vendas_desde||new Date().toISOString();$("shopName").textContent=shop.nome;$("shopAddress").textContent=shop.endereco||"";if($("partnerLocationAddress"))$("partnerLocationAddress").value=shop.endereco||"";currentSchedule={abertura:(shop.horario_abertura||"").slice(0,5),fechamento:(shop.horario_fechamento||"").slice(0,5),dias:Array.isArray(shop.dias_funcionamento)?shop.dias_funcionamento:[]};$("scheduleOpening").value=currentSchedule.abertura;$("scheduleClosing").value=currentSchedule.fechamento;$("prepTimeMinimum").value=shop.tempo_preparo_minimo_minutos??"";$("prepTimeMaximum").value=shop.tempo_preparo_maximo_minutos??"";document.querySelectorAll("[data-schedule-day]").forEach(el=>{el.checked=currentSchedule.dias.includes(el.value);});renderScheduleStatus();$("toggleReceiving").dataset.receiving=String(shop.recebendo_pedidos!==false);renderReceivingStatus(shop.recebendo_pedidos!==false);
  showView("dashboardView");
   preparePartnerPush();
   const loadArea=async(name,task,target,fallback)=>{
    try{await task();}
    catch(error){console.error("Erro ao carregar "+name+" no Portal do Parceiro:",error);const area=$(target);if(area)area.innerHTML='<p class="muted">'+fallback+'</p>';}
   };
   subscribeOrders();
   await loadArea("pedidos",loadOrders,"ordersList","Não foi possível atualizar os pedidos agora. A sessão continua ativa; toque em Atualizar para tentar novamente.");
   await Promise.all([
    loadArea("histórico",loadHistory,"historyList","Não foi possível carregar o histórico agora."),
    loadArea("desempenho",loadPerformance,"performanceStats","Não foi possível carregar o desempenho agora."),
    loadArea("avaliações",loadReviews,"reviewsList","Não foi possível carregar as avaliações agora.")
   ]);
   startReviewNotifications();
   await loadArea("categorias",loadCategories,"categoriesList","Não foi possível carregar as categorias agora.");
   await loadArea("produtos",loadProducts,"productsList","Não foi possível carregar os produtos agora.");
   return;
 }
 const {data:request,error}=await db.from("ligfood_restaurante_solicitacoes_pwa").select("*").eq("user_id",currentUser.id).order("criado_em",{ascending:false}).limit(1).maybeSingle();
 if(error){console.error("Falha ao consultar a solicitação do parceiro:",error);showSessionRecovery("Não foi possível consultar seu cadastro agora. Sua sessão continua ativa. Toque em Tentar novamente.");return;}
 if(!request){showView("applicationView");return;}
 if(request.status==="pendente"){showView("pendingView");$("pendingText").textContent="Solicitação de "+request.nome_restaurante+" recebida. Assim que a equipe analisar, o acesso será liberado aqui.";return;}
 if(request.status==="recusado"){showView("applicationView");msg("applicationMessage","Sua solicitação anterior não foi aprovada. Entre em contato com a equipe LIGFOOD para orientação.",true);return;}
 showSessionRecovery("Seu cadastro foi aprovado, mas o vínculo da loja ainda não foi localizado. Sua sessão continua ativa. Entre em contato com o suporte LIGFOOD.");
}
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const b=e.currentTarget.querySelector("button");b.disabled=true;b.textContent="Entrando…";msg("authMessage","Verificando seu acesso…");try{const {data,error}=await db.auth.signInWithPassword({email:f.get("email"),password:f.get("password")});if(error)throw error;currentUser=data.user;await routeUser();}catch(error){console.error("Erro ao entrar no Portal do Parceiro:",error);showView("authView");msg("authMessage","Não foi possível entrar: "+(error.message||"erro inesperado. Confira seu e-mail e sua senha."),true);}finally{b.disabled=false;b.textContent="Entrar no painel";}});
$("signupForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const password=f.get("password"),confirmPassword=f.get("confirmPassword");if(password!==confirmPassword){msg("authMessage","As senhas não são iguais. Confira os dois campos e tente novamente.",true);f.get("confirmPassword")&&$("signupForm").elements.confirmPassword.focus();return;}const b=e.currentTarget.querySelector("button");b.disabled=true;b.textContent="Criando conta…";try{const {data,error}=await db.auth.signUp({email:f.get("email"),password});if(error)throw error;if(data.session){currentUser=data.user;await routeUser();}else msg("authMessage","Conta criada. Confirme seu e-mail, se solicitado, e depois entre com sua senha.");}catch(error){console.error("Erro ao criar acesso do parceiro:",error);msg("authMessage","Não foi possível criar a conta: "+(error.message||"erro inesperado."),true);}finally{b.disabled=false;b.textContent="Criar minha conta";}});
$("applicationForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const payload={user_id:currentUser.id,nome_restaurante:f.get("nome_restaurante").trim(),nome_responsavel:f.get("nome_responsavel").trim(),email:currentUser.email,telefone:f.get("telefone").trim(),categoria:f.get("categoria"),descricao:f.get("descricao").trim(),endereco:f.get("endereco").trim(),cidade:f.get("cidade").trim(),uf:f.get("uf").trim().toUpperCase(),cep:f.get("cep").trim(),status:"pendente"};const b=e.currentTarget.querySelector("button");b.disabled=true;b.textContent="Enviando…";const {error}=await db.from("ligfood_restaurante_solicitacoes_pwa").insert(payload);b.disabled=false;b.textContent="Enviar para análise";if(error){msg("applicationMessage",error.message,true);return;}await routeUser();});
const scheduleDayNames={domingo:"Domingo",segunda:"Segunda-feira",terca:"Terça-feira",quarta:"Quarta-feira",quinta:"Quinta-feira",sexta:"Sexta-feira",sabado:"Sábado"},scheduleDayOrder=["domingo","segunda","terca","quarta","quinta","sexta","sabado"];
function scheduleNow(){const p=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()),g=t=>p.find(x=>x.type===t)?.value||"",m={Sun:"domingo",Mon:"segunda",Tue:"terca",Wed:"quarta",Thu:"quinta",Fri:"sexta",Sat:"sabado"};return{day:m[g("weekday")],time:g("hour")+":"+g("minute")};}
function scheduleIsConfigured(s=currentSchedule){return !!(s&&s.abertura&&s.fechamento&&s.abertura!==s.fechamento&&Array.isArray(s.dias)&&s.dias.length>0);}
function scheduleIsOpen(s=currentSchedule){if(!scheduleIsConfigured(s))return false;const n=scheduleNow(),i=scheduleDayOrder.indexOf(n.day),prev=scheduleDayOrder[(i+6)%7];if(s.abertura<s.fechamento)return s.dias.includes(n.day)&&n.time>=s.abertura&&n.time<s.fechamento;return(s.dias.includes(n.day)&&n.time>=s.abertura)||(s.dias.includes(prev)&&n.time<s.fechamento);}
function renderScheduleStatus(){const el=$("scheduleStatus"),detail=$("scheduleDetail");if(!el||!detail)return;const valid=scheduleIsConfigured(),open=valid&&scheduleIsOpen();el.textContent=!valid?"HORÁRIOS NÃO CONFIGURADOS":open?"DENTRO DO HORÁRIO DE FUNCIONAMENTO":"FORA DO HORÁRIO DE FUNCIONAMENTO";el.classList.toggle("schedule-status-open",!!open);el.classList.toggle("schedule-status-closed",!open);const days=(currentSchedule?.dias||[]).slice().sort((x,y)=>scheduleDayOrder.indexOf(x)-scheduleDayOrder.indexOf(y)).map(x=>scheduleDayNames[x]||x);detail.textContent=valid?currentSchedule.abertura+" às "+currentSchedule.fechamento+" · "+days.join(", "):"Cadastre os horários e os dias em que sua loja funciona para começar a receber pedidos.";}
async function saveSchedule(){const opening=$("scheduleOpening").value,closing=$("scheduleClosing").value,days=[...document.querySelectorAll("[data-schedule-day]:checked")].map(x=>x.value);if(!opening||!closing){msg("scheduleMessage","Informe os horários de abertura e fechamento.",true);return;}if(opening===closing){msg("scheduleMessage","A abertura e o fechamento não podem ser iguais. Para funcionar à noite, informe horários diferentes.",true);return;}if(!days.length){msg("scheduleMessage","Selecione pelo menos um dia de funcionamento.",true);return;}const b=$("saveSchedule");b.disabled=true;b.textContent="Salvando…";const{error}=await db.rpc("ligfood_salvar_horario_funcionamento",{p_abertura:opening,p_fechamento:closing,p_dias:days});if(error){b.disabled=false;b.textContent="Salvar horário de funcionamento";msg("scheduleMessage","Não foi possível salvar: "+(error.message||"erro inesperado."),true);return;}const{data:saved}=await db.from("restaurantes").select("horario_abertura,horario_fechamento,dias_funcionamento").eq("id",restaurantId).maybeSingle();currentSchedule={abertura:(saved?.horario_abertura||opening).slice(0,5),fechamento:(saved?.horario_fechamento||closing).slice(0,5),dias:Array.isArray(saved?.dias_funcionamento)?saved.dias_funcionamento:days};$("scheduleOpening").value=currentSchedule.abertura;$("scheduleClosing").value=currentSchedule.fechamento;document.querySelectorAll("[data-schedule-day]").forEach(el=>{el.checked=currentSchedule.dias.includes(el.value);});renderScheduleStatus();b.disabled=false;b.textContent="Salvar horário de funcionamento";msg("scheduleMessage","Horários salvos e situação atualizada.");}
$("scheduleForm").addEventListener("submit",e=>{e.preventDefault();saveSchedule();});
async function savePrepTime(){
 const minimum=Number($("prepTimeMinimum").value),maximum=Number($("prepTimeMaximum").value);
 if(!Number.isInteger(minimum)||!Number.isInteger(maximum)||minimum<5||maximum>240||maximum<minimum){
  msg("prepTimeMessage","Informe minutos inteiros: mínimo a partir de 5, máximo até 240 e máximo igual ou maior que o mínimo.",true);return;
 }
 const button=$("savePrepTime");button.disabled=true;button.textContent="Salvando…";
 try{
  const{error}=await db.rpc("ligfood_parceiro_definir_tempo_preparo",{p_tempo_minimo:minimum,p_tempo_maximo:maximum});
  if(error)throw error;
  const{data:shop,error:readError}=await db.from("restaurantes").select("tempo_preparo_minimo_minutos,tempo_preparo_maximo_minutos").eq("id",restaurantId).maybeSingle();
  if(readError)throw readError;
  $("prepTimeMinimum").value=shop?.tempo_preparo_minimo_minutos??minimum;
  $("prepTimeMaximum").value=shop?.tempo_preparo_maximo_minutos??maximum;
  msg("prepTimeMessage","Tempo de preparo salvo com sucesso.");
 }catch(error){
  console.error("Erro ao salvar tempo de preparo:",error);
  msg("prepTimeMessage","Não foi possível salvar: "+(error.message||"erro inesperado."),true);
 }finally{button.disabled=false;button.textContent="Salvar tempo de preparo";}
}
$("prepTimeForm").addEventListener("submit",e=>{e.preventDefault();savePrepTime();});
setInterval(renderScheduleStatus,30000);
function renderReceivingStatus(receiving){
 const status=$("receivingStatus"),button=$("toggleReceiving");
 if(!status||!button)return;
 const active=receiving!==false;
 status.textContent=active?"RECEBIMENTO ATIVO":"PEDIDOS TEMPORARIAMENTE PAUSADOS";
 status.classList.toggle("receiving-paused",!active);
 button.textContent=active?"PAUSAR PEDIDOS":"RETOMAR PEDIDOS";
 button.classList.toggle("btn-danger",!active);
 button.classList.toggle("btn-primary",false);
 button.classList.toggle("btn-light",active);
 button.disabled=false;
}
let receivingConfirmResolver=null;
function closeReceivingConfirm(result){
 $("receivingConfirmModal").classList.add("hidden");
 if(receivingConfirmResolver){const resolve=receivingConfirmResolver;receivingConfirmResolver=null;resolve(result);}
}
function confirmReceivingAction(next){
 const modal=$("receivingConfirmModal"),title=$("receivingConfirmTitle"),message=$("receivingConfirmMessage"),accept=$("acceptReceivingConfirm");
 title.textContent=next?"Retomar recebimento?":"Pausar recebimento?";
 message.textContent=next
  ?"Deseja reativar o recebimento de novos pedidos? A loja voltará a aceitar novos pedidos."
  :"Deseja pausar temporariamente os novos pedidos? Os pedidos já recebidos continuarão normalmente.";
 accept.textContent=next?"Sim, retomar pedidos":"Sim, pausar pedidos";
 accept.classList.toggle("btn-danger",!next);
 accept.classList.toggle("btn-primary",next);
 modal.classList.remove("hidden");
 $("cancelReceivingConfirm").focus();
 return new Promise(resolve=>{receivingConfirmResolver=resolve;});
}
$("cancelReceivingConfirm").addEventListener("click",()=>closeReceivingConfirm(false));
$("acceptReceivingConfirm").addEventListener("click",()=>closeReceivingConfirm(true));
$("receivingConfirmModal").addEventListener("click",e=>{if(e.target.id==="receivingConfirmModal")closeReceivingConfirm(false);});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("receivingConfirmModal").classList.contains("hidden"))closeReceivingConfirm(false);});
async function toggleReceiving(){
 const button=$("toggleReceiving");
 const next=button.dataset.receiving==="false";
  if(next&&!scheduleIsConfigured(currentSchedule)){alert("Antes de retomar os pedidos, cadastre os dias e horários de funcionamento da loja.");$("scheduleForm").scrollIntoView({behavior:"smooth",block:"center"});return;}
 const confirmed=await confirmReceivingAction(next);
 if(!confirmed)return;
 button.disabled=true;
 button.textContent=next?"Retomando…":"Pausando…";
 const {data,error}=await db.rpc("ligfood_definir_recebimento_pedidos",{p_recebendo:next});
 if(error){
  alert("Não foi possível alterar o recebimento: "+(error.message||"erro inesperado"));
  button.disabled=false;
  button.textContent=next?"RETOMAR PEDIDOS":"PAUSAR PEDIDOS";
  return;
 }
 button.dataset.receiving=String(data!==false);
 renderReceivingStatus(data!==false);
}
$("toggleReceiving").addEventListener("click",toggleReceiving);

function historyRepasse(order){
 const items=Array.isArray(order.itens)?order.itens:[];
 if(!items.length)return null;
 let sum=0;
 for(const item of items){
  if(item.preco_repasse===undefined||item.preco_repasse===null)return null;
  const opts=Array.isArray(item.opcoes)?item.opcoes:[];
  if(opts.some(op=>op.preco_repasse===undefined||op.preco_repasse===null))return null;
  sum+=(Number(item.preco_repasse)+opts.reduce((v,op)=>v+Number(op.preco_repasse||0),0))*Number(item.quantidade||item.quantity||1);
 }
 return sum;
}
async function loadPerformance(){
 const root=$("performanceStats"),radar=$("salesRadarContent"),traffic=$("salesTrafficContent"),period=$("performancePeriod").value;
 const customBox=$("performanceCustomDates"),dateMessage=$("performanceDateMessage"),since=$("salesRadarSince");
 customBox.classList.toggle("hidden",period!=="custom");dateMessage.textContent="";
 root.innerHTML='<p class="muted">Calculando desempenho…</p>';
 if(radar)radar.innerHTML='<p class="muted">Analisando as vendas dos produtos atuais…</p>';
 if(traffic)traffic.innerHTML='<p class="muted">Analisando os horários e dias de movimento…</p>';
 let cutoff=new Date(radarStartAt||Date.now());if(!Number.isFinite(cutoff.getTime()))cutoff=new Date();
 if(since)since.textContent="Dados a partir de "+cutoff.toLocaleDateString("pt-BR");
 let start=new Date(),end=null;start.setHours(0,0,0,0);if(period==="all")start=new Date(cutoff);
 if(period==="yesterday"){start.setDate(start.getDate()-1);end=new Date(start);end.setDate(end.getDate()+1);}
 if(period==="7")start.setDate(start.getDate()-6);if(period==="30")start.setDate(start.getDate()-29);
 if(period==="custom"){
  const a=$("performanceStartDate").value,b=$("performanceEndDate").value;
  if(!a||!b){root.innerHTML='<p class="muted">Selecione a data inicial e a data final para consultar.</p>';if(radar)radar.innerHTML='<p class="muted">Escolha o período para ver o Radar.</p>';if(traffic)traffic.innerHTML='<p class="muted">Escolha o período para analisar o movimento.</p>';return;}
  const pa=a.split("-").map(Number),pb=b.split("-").map(Number);start=new Date(pa[0],pa[1]-1,pa[2]);end=new Date(pb[0],pb[1]-1,pb[2]);end.setDate(end.getDate()+1);
  if(a>b){dateMessage.textContent="A data inicial não pode ser posterior à data final.";root.innerHTML='<p class="muted">Corrija o intervalo de datas.</p>';if(radar)radar.innerHTML='<p class="muted">Corrija o período para consultar o Radar.</p>';if(traffic)traffic.innerHTML='<p class="muted">Corrija o período para analisar o movimento.</p>';return;}
 }
 const effectiveStart=new Date(Math.max(start.getTime(),cutoff.getTime()));
 let query=db.from("pedidos").select("id,total,status,criado_em,itens").eq("restaurante_id",restaurantId).gte("criado_em",effectiveStart.toISOString()).order("criado_em",{ascending:true});
 if(end)query=query.lt("criado_em",end.toISOString());
 let orders=[],offset=0;
 while(true){const {data,error}=await query.range(offset,offset+999);if(error){root.innerHTML='<p class="muted">Não foi possível calcular o desempenho. Tente atualizar.</p>';if(radar)radar.innerHTML='<p class="muted">Não foi possível analisar as vendas agora. Tente atualizar.</p>';if(traffic)traffic.innerHTML='<p class="muted">Não foi possível analisar os horários agora. Tente atualizar.</p>';return;}const batch=data||[];orders.push(...batch);if(batch.length<1000)break;offset+=1000;}
 const completed=orders.filter(o=>o.status==="delivered"),cancelled=orders.filter(o=>["cancelled","cancelled_by_restaurant"].includes(o.status));
 const revenue=completed.reduce((sum,o)=>sum+Number(o.total||0),0),repasses=completed.map(historyRepasse),repasseKnown=repasses.every(value=>value!==null),repasseTotal=repasseKnown?repasses.reduce((sum,value)=>sum+value,0):null;
 const comparisonRoot=$("performanceComparison");
 if(comparisonRoot){
  comparisonRoot.innerHTML='<p class="muted">Comparando com o período anterior…</p>';
  let comparisonMessage="Sem período anterior para comparar.";
  if(period!=="all"){
   const currentEnd=end||new Date(),duration=currentEnd.getTime()-start.getTime(),previousStart=new Date(start),previousEnd=new Date(start);if(period==="today"){previousStart.setDate(previousStart.getDate()-1);previousEnd=new Date(previousStart.getTime()+duration);}else{previousStart.setTime(start.getTime()-duration);}
   if(duration>0&&previousStart.getTime()>=cutoff.getTime()&&start.getTime()>=cutoff.getTime()){
    let previousOrders=[],previousOffset=0,previousError=false;
    let previousQuery=db.from("pedidos").select("id,total,status").eq("restaurante_id",restaurantId).gte("criado_em",previousStart.toISOString()).lt("criado_em",previousEnd.toISOString()).order("criado_em",{ascending:true});
    while(true){const {data,error}=await previousQuery.range(previousOffset,previousOffset+999);if(error){previousError=true;break;}const batch=data||[];previousOrders.push(...batch);if(batch.length<1000)break;previousOffset+=1000;}
    if(!previousError){
     const previousCompleted=previousOrders.filter(o=>o.status==="delivered");
     const previousRevenue=previousCompleted.reduce((sum,o)=>sum+Number(o.total||0),0);
     const currentTicket=completed.length?revenue/completed.length:null,previousTicket=previousCompleted.length?previousRevenue/previousCompleted.length:null;
     const metric=(label,current,previous,format)=>{if(current===null||previous===null)return '<article class="comparison-card"><span>'+label+'</span><strong>—</strong><small>Disponível quando houver entregas nos dois períodos.</small></article>';const diff=current-previous,percent=previous>0?(diff/previous)*100:null,direction=diff>0?"up":diff<0?"down":"same",arrow=diff>0?"▲":diff<0?"▼":"→",change=format(diff),pct=percent===null?"Sem base anterior":(percent>0?"+":"")+percent.toFixed(1).replace(".",",")+"%";return '<article class="comparison-card"><span>'+label+'</span><strong>'+format(current)+'</strong><small>Anterior: '+format(previous)+'</small><div class="comparison-change '+direction+'"><b>'+arrow+' '+change+'</b><span>'+pct+'</span></div></article>';};
     const countFormat=n=>Math.round(n).toLocaleString("pt-BR"),moneyFormat=n=>money(n);
     comparisonRoot.innerHTML='<div class="comparison-head"><h3>Comparativo de desempenho</h3><p class="muted">Período atual × período anterior de mesma duração.</p></div><div class="comparison-grid">'+metric("Pedidos recebidos",orders.length,previousOrders.length,countFormat)+metric("Faturamento",revenue,previousRevenue,moneyFormat)+metric("Ticket médio",currentTicket,previousTicket,moneyFormat)+'</div>';

    }else comparisonRoot.innerHTML='<p class="comparison-note">Não foi possível carregar o período anterior. Os indicadores atuais continuam disponíveis.</p>';
   }else comparisonRoot.innerHTML='<p class="comparison-note">Não há um período anterior completo após a ativação do Radar para fazer uma comparação justa.</p>';
  }else comparisonRoot.innerHTML='<p class="comparison-note">O filtro “Desde a ativação do Radar” reúne todo o histórico disponível e não possui período anterior válido.</p>';
 }
 const cards=[["Pedidos recebidos",orders.length,"Desde a ativação do Radar"],["Pedidos concluídos",completed.length,"Entregues ao cliente"],["Pedidos cancelados",cancelled.length,"Cancelamentos no período"],["Faturamento",money(revenue),"Somente pedidos entregues"],["Repasse ao restaurante",repasseTotal===null?"Parcial/indisponível":money(repasseTotal),"Com base nos valores físicos registrados"]];
 root.innerHTML=cards.map((card,index)=>'<article class="performance-card'+(index===3?' performance-revenue':'')+'"><span>'+card[0]+'</span><strong>'+card[1]+'</strong><small>'+card[2]+'</small></article>').join("");
 if(!radar)return;
 let products=[],productOffset=0;
 while(true){const {data,error}=await db.from("produtos").select("id,nome,categoria,ativo").eq("restaurante_id",restaurantId).order("nome").range(productOffset,productOffset+499);if(error){radar.innerHTML='<p class="muted">Não foi possível carregar o cardápio atual para montar o Radar.</p>';return;}const batch=data||[];products.push(...batch);if(batch.length<500)break;productOffset+=500;}
 const currentById=new Map(products.map(product=>[String(product.id),product])),salesByProduct=new Map();
 completed.forEach(order=>(Array.isArray(order.itens)?order.itens:[]).forEach(item=>{
  const productId=item.produto_id??item.product_id;if(productId===undefined||productId===null)return;
  const key=String(productId);if(!currentById.has(key))return;
  const quantity=Math.max(0,Number(item.quantidade??item.quantity??1)||0);if(!quantity)return;
  let stats=salesByProduct.get(key);if(!stats){stats={quantity:0,orders:new Set()};salesByProduct.set(key,stats);}
  stats.quantity+=quantity;stats.orders.add(String(order.id));
 }));
 const ranking=[...salesByProduct.entries()].map(([id,stats])=>({product:currentById.get(id),quantity:stats.quantity,orders:stats.orders.size})).sort((a,b)=>b.quantity-a.quantity||b.orders-a.orders||a.product.nome.localeCompare(b.product.nome,"pt-BR"));
 const withoutSales=products.filter(product=>!salesByProduct.has(String(product.id))).sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
 const totalUnits=ranking.reduce((sum,item)=>sum+item.quantity,0);
 const highlights='<div class="sales-radar-highlights"><article><span>Unidades vendidas</span><strong>'+totalUnits+'</strong></article><article><span>Produtos com vendas</span><strong>'+ranking.length+'</strong></article><article><span>Sem vendas no período</span><strong>'+withoutSales.length+'</strong></article></div>';
 const rankingHtml=ranking.length?'<div class="sales-radar-block"><h4>Mais vendidos</h4><ol class="sales-radar-ranking">'+ranking.slice(0,10).map((item,index)=>'<li><span class="sales-radar-position">'+(index+1)+'</span><div class="sales-radar-product"><strong>'+esc(item.product.nome)+'</strong><small>'+esc(item.product.categoria||"Sem categoria")+' · '+(item.product.ativo?"Disponível":"Indisponível")+'</small></div><div class="sales-radar-result"><strong>'+item.quantity+'</strong><small>'+(item.quantity===1?"unidade":"unidades")+' · '+item.orders+' '+(item.orders===1?"pedido":"pedidos")+'</small></div></li>').join("")+'</ol></div>':'<p class="sales-radar-empty">Ainda não há vendas entregues de produtos do cardápio atual neste período.</p>';
 const noSalesHtml=withoutSales.length?'<div class="sales-radar-block"><h4>Produtos sem vendas</h4><ul class="sales-radar-no-sales">'+withoutSales.map(product=>'<li><span>'+esc(product.nome)+'</span><small>'+(product.ativo?"Disponível":"Indisponível")+'</small></li>').join("")+'</ul></div>':'<p class="sales-radar-empty">Todos os produtos atuais tiveram pelo menos uma venda entregue neste período.</p>';
 const trafficOrders=orders.filter(order=>!["cancelled","cancelled_by_restaurant"].includes(order.status));
 const hourCounts=Array(24).fill(0),dayCounts=Array(7).fill(0);
 trafficOrders.forEach(order=>{
  const created=new Date(order.criado_em);
  if(!Number.isFinite(created.getTime()))return;
  hourCounts[created.getHours()]++;
  dayCounts[created.getDay()]++;
 });
 const hourRanking=hourCounts.map((count,hour)=>({label:String(hour).padStart(2,"0")+"h–"+String((hour+1)%24).padStart(2,"0")+"h",count})).filter(item=>item.count>0).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label)).slice(0,5);
 const dayNames=["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];
 const dayRanking=dayCounts.map((count,day)=>({label:dayNames[day],count})).filter(item=>item.count>0).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,"pt-BR"));
 const renderTrafficRows=(items,max)=>items.map(item=>'<li class="sales-traffic-row"><div><strong>'+esc(item.label)+'</strong><span>'+item.count+' '+(item.count===1?'pedido':'pedidos')+'</span></div><div class="sales-traffic-track"><i style="width:'+Math.max(6,Math.round(item.count/max*100))+'%"></i></div></li>').join("");
 const trafficHtml=trafficOrders.length
  ?'<p class="sales-traffic-note">Contagem de pedidos recebidos e não cancelados, dentro do período selecionado e desde a ativação do Radar.</p><div class="sales-traffic-grid"><div class="sales-radar-block"><h4>Horários com mais pedidos</h4><ol class="sales-traffic-list">'+renderTrafficRows(hourRanking,hourRanking[0]?.count||1)+'</ol></div><div class="sales-radar-block"><h4>Dias da semana com mais pedidos</h4><ol class="sales-traffic-list">'+renderTrafficRows(dayRanking,dayRanking[0]?.count||1)+'</ol></div></div>'
  :'<p class="sales-radar-empty">Ainda não há pedidos válidos suficientes para identificar os horários e dias de maior movimento.</p>';
 radar.innerHTML=highlights+rankingHtml+noSalesHtml;
 if(traffic)traffic.innerHTML=trafficHtml;
}
async function loadReviews(){
 const summary=$("reviewsSummary"),distribution=$("reviewsDistribution"),list=$("reviewsList"),message=$("reviewsMessage");
 if(!restaurantId||!summary||!distribution||!list)return;
 summary.innerHTML='<p class="muted">Consultando avaliações…</p>';
 distribution.innerHTML="";
 list.innerHTML='<p class="muted">Carregando comentários…</p>';
 if(message)message.textContent="";
 let rows=[],offset=0;
 while(true){
  const {data,error}=await db.from("avaliacoes_restaurante")
   .select("id,pedido_id,nota,comentario,nome_cliente,criado_em,resposta_restaurante,respondida_em")
   .eq("restaurante_id",restaurantId)
   .order("criado_em",{ascending:false})
   .range(offset,offset+499);
  if(error){
   summary.innerHTML='<p class="muted">Não foi possível carregar as avaliações. Tente atualizar.</p>';
   list.innerHTML="";
   console.error("Erro ao carregar avaliações:",error);
   return false;
  }
  const batch=data||[];
  rows=rows.concat(batch);
  if(batch.length<500)break;
  offset+=500;
 }
 reviewsCache=rows;
 const count=rows.length;
 const average=count?rows.reduce((sum,item)=>sum+Number(item.nota||0),0)/count:0;
 summary.innerHTML='<div class="reviews-average"><strong>'+(count?average.toFixed(1).replace(".",","):"—")+'</strong><span class="reviews-stars" aria-label="'+(count?average.toFixed(1)+" de 5 estrelas":"Sem avaliações")+'">'+(count?"★".repeat(Math.round(average))+"☆".repeat(5-Math.round(average)):"☆☆☆☆☆")+'</span><small>Média geral</small></div><div class="reviews-total"><strong>'+count+'</strong><span>'+(count===1?"avaliação recebida":"avaliações recebidas")+'</span></div>';
 distribution.innerHTML=[5,4,3,2,1].map(star=>{
  const total=rows.filter(item=>Number(item.nota)===star).length;
  const percent=count?Math.round(total/count*100):0;
  return '<div class="review-bar-row"><span>'+star+' ★</span><div class="review-bar"><i style="width:'+percent+'%"></i></div><small>'+total+'</small></div>';
 }).join("");
 renderReviewsPage();
 return true;
}
function renderReviewsPage(){
 const list=$("reviewsList"),top=$("reviewsPaginationTop"),bottom=$("reviewsPaginationBottom");
 if(!list)return;
 const count=reviewsCache.length;
 const totalPages=Math.max(1,Math.ceil(count/REVIEWS_PAGE_SIZE));
 reviewsCurrentPage=Math.min(Math.max(1,reviewsCurrentPage),totalPages);
 const start=(reviewsCurrentPage-1)*REVIEWS_PAGE_SIZE;
 const pageRows=reviewsCache.slice(start,start+REVIEWS_PAGE_SIZE);
 list.innerHTML=count?pageRows.map(item=>{
  const date=item.criado_em?new Date(item.criado_em).toLocaleDateString("pt-BR"):"Data não informada";
  const reply=item.resposta_restaurante||"";
  return '<article class="review-card" data-review-card="'+esc(item.id)+'"><div class="review-card-head"><div><strong>'+esc(item.nome_cliente||"Cliente")+'</strong><small>Pedido #'+esc(item.pedido_id)+' · '+esc(date)+'</small></div><span class="review-rating" aria-label="'+esc(item.nota)+' de 5 estrelas">'+"★".repeat(Number(item.nota))+"☆".repeat(5-Number(item.nota))+'</span></div>'+(item.comentario?'<p class="review-comment">'+esc(item.comentario)+'</p>':'<p class="review-no-comment">Cliente não deixou comentário.</p>')+'<form class="review-reply-form" data-review-reply="'+esc(item.id)+'"><label>Resposta da loja<textarea name="resposta" rows="3" maxlength="1000" placeholder="Escreva uma resposta respeitosa ao cliente…">'+esc(reply)+'</textarea></label><div class="review-reply-footer"><small>'+(item.respondida_em?'Respondida em '+new Date(item.respondida_em).toLocaleDateString("pt-BR"):'Ainda sem resposta')+'</small><button class="btn btn-primary" type="submit">'+(reply?'Atualizar resposta':'Enviar resposta')+'</button></div></form></div></details>';
 }).join(""):'<div class="reviews-empty"><strong>Você ainda não recebeu avaliações.</strong><p class="muted">Quando um cliente avaliar um pedido entregue, a avaliação aparecerá aqui.</p></div>';
 const pagination=count>REVIEWS_PAGE_SIZE?'<div class="reviews-pagination-controls"><button class="btn btn-light" type="button" data-review-page="'+(reviewsCurrentPage-1)+'" '+(reviewsCurrentPage===1?'disabled':'')+'>← Anterior</button><span>Página <strong>'+reviewsCurrentPage+'</strong> de '+totalPages+' <small>· '+count+' avaliações</small></span><button class="btn btn-light" type="button" data-review-page="'+(reviewsCurrentPage+1)+'" '+(reviewsCurrentPage===totalPages?'disabled':'')+'>Próxima →</button></div>':"";
 if(top)top.innerHTML=pagination;
 if(bottom)bottom.innerHTML=pagination;
}
function handleReviewPagination(event){
 const button=event.target.closest("[data-review-page]");
 if(!button||button.disabled)return;
 reviewsCurrentPage=Number(button.dataset.reviewPage)||1;
 renderReviewsPage();
 $("reviewsList")?.scrollIntoView({behavior:"smooth",block:"start"});
}
function reviewNotificationStorageKey(){return "ligfood_partner_reviews_seen_"+restaurantId;}
function updateReviewNotificationBadge(count){
 const button=$("reviewNotificationsBtn"),badge=$("reviewNotificationsCount");
 if(!button||!badge)return;
 const total=Math.max(0,Number(count)||0);
 badge.textContent=total>99?"99+":String(total);
 badge.classList.toggle("hidden",total===0);
 button.setAttribute("aria-label",total?total+" avaliação(ões) nova(s). Abrir avaliações dos clientes":"Abrir avaliações dos clientes");
}
async function checkReviewNotifications(){
 if(!restaurantId||reviewNotificationBusy||document.visibilityState!=="visible")return;
 reviewNotificationBusy=true;
 try{
  const {data,error}=await db.from("avaliacoes_restaurante")
   .select("id")
   .eq("restaurante_id",restaurantId)
   .order("criado_em",{ascending:false})
   .limit(200);
  if(error)throw error;
  const ids=(data||[]).map(item=>String(item.id));
  if(!reviewNotificationBaselineReady){
   ids.forEach(id=>reviewNotificationSeenIds.add(id));
   reviewNotificationBaselineReady=true;
   try{localStorage.setItem(reviewNotificationStorageKey(),JSON.stringify([...reviewNotificationSeenIds]));}catch(_){}
  }
  const pending=ids.filter(id=>!reviewNotificationSeenIds.has(id)).length;
  updateReviewNotificationBadge(pending);
 }catch(error){console.warn("Não foi possível verificar novas avaliações agora:",error);}
 finally{reviewNotificationBusy=false;}
}
function startReviewNotifications(){
 if(!restaurantId)return;
 if(reviewNotificationTimer){clearInterval(reviewNotificationTimer);reviewNotificationTimer=null;}
 if(reviewNotificationRestaurantId!==String(restaurantId)){
  reviewNotificationRestaurantId=String(restaurantId);
  reviewNotificationSeenIds=new Set();
  reviewNotificationBaselineReady=false;
  try{
   const saved=localStorage.getItem(reviewNotificationStorageKey());
   if(saved!==null){const parsed=JSON.parse(saved);if(Array.isArray(parsed)){reviewNotificationSeenIds=new Set(parsed.map(String));reviewNotificationBaselineReady=true;}}
  }catch(_){}
 }
 checkReviewNotifications();
 reviewNotificationTimer=setInterval(checkReviewNotifications,30000);
}
$("reviewNotificationsBtn")?.addEventListener("click",async()=>{
 const management=$("partnerManagement"),section=$("partnerReviews");
 if(management)management.open=true;
 if(section)section.open=true;
 $("dashboardView")?.classList.add("reviews-focus");
 management?.classList.add("reviews-focus");
 if(section)section.scrollIntoView({behavior:"smooth",block:"start"});
 const loaded=await loadReviews();
 if(loaded){
  reviewsCache.forEach(item=>reviewNotificationSeenIds.add(String(item.id)));
  reviewNotificationBaselineReady=true;
  try{localStorage.setItem(reviewNotificationStorageKey(),JSON.stringify([...reviewNotificationSeenIds].slice(-1000)));}catch(_){}
  updateReviewNotificationBadge(0);
 }
});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")checkReviewNotifications();});
window.addEventListener("online",checkReviewNotifications);
$("reviewsPaginationTop")?.addEventListener("click",handleReviewPagination);
$("reviewsPaginationBottom")?.addEventListener("click",handleReviewPagination);
$("refreshReviews")?.addEventListener("click",loadReviews);
$("reviewsList")?.addEventListener("submit",async event=>{
 const form=event.target.closest("[data-review-reply]");
 if(!form)return;
 event.preventDefault();
 const id=form.dataset.reviewReply;
 const field=form.elements.resposta;
 const response=String(field.value||"").trim();
 const button=form.querySelector('button[type="submit"]');
 if(!response){msg("reviewsMessage","Escreva uma resposta antes de salvar.",true);field.focus();return;}
 if(response.length>1000){msg("reviewsMessage","A resposta deve ter no máximo 1.000 caracteres.",true);return;}
 button.disabled=true;button.textContent="Salvando…";
 const {data,error}=await db.from("avaliacoes_restaurante")
  .update({resposta_restaurante:response,respondida_em:new Date().toISOString()})
  .eq("id",id).eq("restaurante_id",restaurantId)
  .select("id").maybeSingle();
 button.disabled=false;button.textContent="Salvar resposta";
 if(error||!data){
  msg("reviewsMessage","Não foi possível salvar a resposta. "+(error?.message||"Verifique o acesso da loja."),true);
  return;
 }
 msg("reviewsMessage","Resposta salva com sucesso.");
 await loadReviews();
});
async function loadHistory(){
 const request=++historyRequest;
 const summary=$("historySummary"),list=$("historyList"),period=$("historyPeriod").value,search=String($("historySearch").value||"").trim();
 summary.textContent="Consultando histórico…";list.innerHTML='<p class="muted">Carregando pedidos…</p>';
 let query=db.from("pedidos").select("id,nome_cliente,total,status,criado_em,itens", {count:"exact"}).eq("restaurante_id",restaurantId);
 if(period!=="all"){
  const start=new Date();start.setHours(0,0,0,0);
  if(period==="7")start.setDate(start.getDate()-6);
  if(period==="30")start.setDate(start.getDate()-29);
  query=query.gte("criado_em",start.toISOString());
 }
 if(search){
  if(/^\d+$/.test(search))query=query.eq("id",Number(search));
  else query=query.ilike("nome_cliente","%"+search.replace(/[,%()]/g," ")+"%");
 }
 const from=historyPage*HISTORY_PAGE_SIZE;
 const {data,error,count}=await query.order("criado_em",{ascending:false}).range(from,from+HISTORY_PAGE_SIZE-1);
 if(request!==historyRequest)return;
 if(error){summary.textContent="Não foi possível consultar o histórico.";list.innerHTML='<p class="muted">Tente novamente em instantes.</p>';return;}
 historyTotal=count||0;
 const orders=data||[];
 const repasses=orders.map(historyRepasse);
 const repasseTotal=repasses.every(v=>v!==null)?repasses.reduce((s,v)=>s+v,0):null;
 const totalClientes=orders.reduce((s,o)=>s+Number(o.total||0),0);
 summary.innerHTML='<div><strong>'+historyTotal+'</strong><span> pedidos encontrados</span></div><div><strong>'+money(totalClientes)+'</strong><span> total dos pedidos nesta página</span></div><div><strong>'+(repasseTotal===null?"Parcial/indisponível":money(repasseTotal))+'</strong><span> repasse nesta página</span></div>';
 list.innerHTML=orders.length?orders.map(o=>'<button type="button" class="history-item history-item-button" data-history-order="'+esc(o.id)+'" aria-label="Abrir detalhes do pedido '+esc(o.id)+'"><div><strong>Pedido #'+esc(String(o.id).padStart(4,"0"))+' · '+esc(o.nome_cliente||"Cliente")+'</strong><small>'+new Date(o.criado_em).toLocaleString("pt-BR")+' · Toque para ver detalhes</small></div><div class="history-item-right"><strong>'+money(o.total)+'</strong><span class="order-status">'+esc(statusLabel(o.status))+'</span></div></button>').join(""):'<p class="muted">Nenhum pedido encontrado para este filtro.</p>';
 $("historyPrev").disabled=historyPage===0;
 $("historyNext").disabled=from+orders.length>=historyTotal;
 $("historyPageLabel").textContent=historyTotal?"Página "+(historyPage+1)+" de "+Math.ceil(historyTotal/HISTORY_PAGE_SIZE):"Página 0";
}

async function openHistoryOrder(orderId){
 const modal=$("historyDetailModal"),content=$("historyDetailContent");
 modal.classList.remove("hidden");modal.setAttribute("aria-hidden","false");
 content.innerHTML='<p class="muted">Carregando detalhes do pedido…</p>';
 const {data:o,error}=await db.from("pedidos").select("id,nome_cliente,endereco_entrega,itens,subtotal,taxa_entrega,desconto,total,forma_pagamento,observacoes,status,criado_em,etapa_entrega,status_aceite_entregador").eq("id",orderId).eq("restaurante_id",restaurantId).maybeSingle();
 if(error||!o){content.innerHTML='<p class="muted">Não foi possível carregar este pedido. Tente novamente.</p>';return;}
 const items=Array.isArray(o.itens)?o.itens:[];
 const productHtml=items.length?items.map(item=>{
  const qty=Number(item.quantidade||item.quantity||1),opts=Array.isArray(item.opcoes)?item.opcoes:[];
  const unit=Number(item.preco||0)+opts.reduce((sum,opt)=>sum+Number(opt.preco||0),0);
  const physicalKnown=item.preco_repasse!==undefined&&item.preco_repasse!==null&&opts.every(opt=>opt.preco_repasse!==undefined&&opt.preco_repasse!==null);
  const physical=physicalKnown?Number(item.preco_repasse)+opts.reduce((sum,opt)=>sum+Number(opt.preco_repasse||0),0):null;
  return '<article class="history-detail-product"><div><strong>'+esc(item.nome||item.name||"Item")+' × '+esc(qty)+'</strong><span>'+money(unit)+' por unidade · Total '+money(unit*qty)+'</span></div>'+(opts.length?'<ul>'+opts.map(opt=>'<li>'+esc(opt.grupo||"Complemento")+': '+esc(opt.nome||"Opção")+' — '+money(opt.preco)+'</li>').join("")+'</ul>':'')+'<small>'+(physicalKnown?'Repasse físico da loja: '+money(physical*qty):'Repasse físico não registrado neste pedido antigo.')+'</small></article>';
 }).join(""):'<p class="muted">Nenhum item detalhado foi registrado neste pedido.</p>';
 const subtotal=Number(o.subtotal)||0,fee=Number(o.taxa_entrega)||0,discount=Number(o.desconto)||0,total=Number(o.total)||0;
 const repasseRows=items.map(item=>{
  if(item.preco_repasse===undefined||item.preco_repasse===null)return null;
  const opts=Array.isArray(item.opcoes)?item.opcoes:[];
  if(opts.some(opt=>opt.preco_repasse===undefined||opt.preco_repasse===null))return null;
  return (Number(item.preco_repasse)+opts.reduce((sum,opt)=>sum+Number(opt.preco_repasse||0),0))*Number(item.quantidade||item.quantity||1);
 });
 const repasse=repasseRows.length&&repasseRows.every(v=>v!==null)?money(repasseRows.reduce((a,b)=>a+b,0)):"Indisponível neste pedido antigo";
 content.innerHTML='<div class="history-detail-grid"><div><span>Cliente</span><strong>'+esc(o.nome_cliente||"Não informado")+'</strong></div><div><span>Pedido</span><strong>#'+esc(String(o.id).padStart(4,"0"))+'</strong></div><div><span>Situação</span><strong>'+esc(statusLabel(o.status))+'</strong></div><div><span>Data</span><strong>'+new Date(o.criado_em).toLocaleString("pt-BR")+'</strong></div></div><h4>Endereço de entrega</h4><p>'+esc(o.endereco_entrega||"Endereço não informado")+'</p><h4>Produtos e quantidades</h4><div class="history-detail-products">'+productHtml+'</div><h4>Pagamento e valores</h4><div class="history-detail-finance"><div><span>Subtotal dos produtos</span><strong>'+money(subtotal)+'</strong></div><div><span>Taxa de entrega</span><strong>'+money(fee)+'</strong></div>'+(discount>0?'<div><span>Desconto</span><strong>− '+money(discount)+'</strong></div>':'')+'<div><span>Repasse físico da loja</span><strong>'+repasse+'</strong></div><div class="history-detail-grand"><span>Total pago pelo cliente</span><strong>'+money(total)+'</strong></div></div><p><strong>Forma de pagamento:</strong> '+esc(o.forma_pagamento||"Não informada")+'</p>'+(o.observacoes?'<p><strong>Observações:</strong> '+esc(o.observacoes)+'</p>':'');
}
$("historyList").addEventListener("click",event=>{
 const button=event.target.closest("[data-history-order]");
 if(button)openHistoryOrder(button.dataset.historyOrder);
});
function closeHistoryDetail(){const modal=$("historyDetailModal");modal.classList.add("hidden");modal.setAttribute("aria-hidden","true");}
$("historyDetailClose").addEventListener("click",closeHistoryDetail);
$("historyDetailModal").addEventListener("click",event=>{if(event.target===$("historyDetailModal"))closeHistoryDetail();});

$("historyPeriod").addEventListener("change",()=>{historyPage=0;loadHistory();});
$("performancePeriod").addEventListener("change",loadPerformance);
$("performanceStartDate").addEventListener("change",loadPerformance);
$("performanceEndDate").addEventListener("change",loadPerformance);
let historySearchTimer=null;
$("historySearch").addEventListener("input",()=>{clearTimeout(historySearchTimer);historySearchTimer=setTimeout(()=>{historyPage=0;loadHistory();},350);});
$("historyPrev").addEventListener("click",()=>{if(historyPage>0){historyPage--;loadHistory();}});
$("historyNext").addEventListener("click",()=>{if((historyPage+1)*HISTORY_PAGE_SIZE<historyTotal){historyPage++;loadHistory();}});

async function renderOrdersFromServer(){
 const {data,error}=await db.from("pedidos").select("id,nome_cliente,endereco_entrega,itens,subtotal,taxa_entrega,desconto,total,forma_pagamento,observacoes,status,entregador_id,status_aceite_entregador,etapa_entrega,resposta_entregador_em,criado_em").eq("restaurante_id",restaurantId).order("criado_em",{ascending:false}).limit(30);
 if(error){
  updateOrdersSyncStatus("Falha ao atualizar os pedidos. Vamos tentar novamente automaticamente.");
  const list=$("ordersList");if(!list.dataset.loaded)list.innerHTML='<p class="muted">Não foi possível carregar os pedidos agora. A atualização automática tentará novamente.</p>';
  console.warn("Falha ao consultar pedidos do restaurante:",error);
  return;
 }
 ordersLastUpdatedAt=new Date();
 const updatedTime=ordersLastUpdatedAt.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
 updateOrdersSyncStatus((ordersRealtimeState==="connected"?"Tempo real conectado":"Atualização automática ativa")+" · Última atualização às "+updatedTime);
 const expandedOrderIds=new Set([...$("ordersList").querySelectorAll("details.order-details[open]")].map(detail=>detail.dataset.orderDetails));
 const orders=data||[];
 syncOrderAlarmWithOrders(orders);
 // Detecta pedidos que chegaram desde a última consulta bem-sucedida.
 const currentOrderIds=new Set(orders.map(order=>String(order.id)));
 if(knownOrderIds===null){knownOrderIds=currentOrderIds;}
 else{
  const hasNewOrder=orders.some(order=>!knownOrderIds.has(String(order.id)));
  if(hasNewOrder)startOrderAlarm();
  for(const id of currentOrderIds)knownOrderIds.add(id);
 }
 $("ordersList").dataset.loaded="true";$("statOrders").textContent=orders.length;$("statOpen").textContent=orders.filter(o=>!["delivered","cancelled","cancelled_by_restaurant"].includes(o.status)).length;
 const renderOrderCards=items=>items.map(o=>{
  const itensPedido=Array.isArray(o.itens)?o.itens:[];
  const items=itensPedido.length?itensPedido.map(i=>{
   const quantidade=Number(i.quantidade||i.quantity||1),opcoes=Array.isArray(i.opcoes)?i.opcoes:[];
   const precoBase=Number(i.preco||0),totalOpcoes=opcoes.reduce((soma,opcao)=>soma+Number(opcao.preco||0),0);
   const precoUnitario=precoBase+totalOpcoes;
   const repasseCompleto=i.preco_repasse!==undefined&&i.preco_repasse!==null&&opcoes.every(opcao=>opcao.preco_repasse!==undefined&&opcao.preco_repasse!==null);
   const repasseUnitario=repasseCompleto?Number(i.preco_repasse)+opcoes.reduce((soma,opcao)=>soma+Number(opcao.preco_repasse||0),0):null;
   return '<div class="order-product-details"><strong class="order-product-name">'+esc(i.nome||i.name||"Item")+' <span>× '+esc(quantidade)+'</span></strong>'+
    (opcoes.length?'<div class="order-complements"><span class="order-section-label">COMPLEMENTOS ESCOLHIDOS</span>'+opcoes.map(opcao=>'<div class="order-complement-line"><span><strong>Grupo: '+esc(opcao.grupo||"Complemento")+'</strong>: '+esc(opcao.nome||"Opção")+'</span><strong>'+money(opcao.preco)+'</strong></div>').join("")+'</div>':'<div class="order-no-complements">Sem complementos</div>')+'</div>';
  }).join(""):"Itens do pedido";
  const repasseDisponivel=itensPedido.length>0&&itensPedido.every(i=>i.preco_repasse!==undefined&&i.preco_repasse!==null&&(Array.isArray(i.opcoes)?i.opcoes:[]).every(opcao=>opcao.preco_repasse!==undefined&&opcao.preco_repasse!==null));
  const totalRepasse=repasseDisponivel?itensPedido.reduce((soma,i)=>soma+(Number(i.preco_repasse)+((Array.isArray(i.opcoes)?i.opcoes:[]).reduce((subtotal,opcao)=>subtotal+Number(opcao.preco_repasse||0),0)))*Number(i.quantidade||i.quantity||1),0):null;
  const next=({pending:"received",received:"preparing",preparing:"ready"})[o.status];
  const labels={received:"Aceitar pedido",preparing:"Iniciar preparo",ready:"Marcar pronto"};
  const action=next?'<button class="btn btn-primary order-action'+(o.status==="pending"?' order-action-new':'')+'" data-order="'+esc(o.id)+'" data-status="'+next+'" data-current-status="'+esc(o.status)+'">'+labels[next]+'</button>':"";
  const cancel=!["delivered","cancelled","cancelled_by_restaurant","out_for_delivery"].includes(o.status)?'<button class="btn btn-light order-cancel" data-order="'+esc(o.id)+'" data-current-status="'+esc(o.status)+'">Cancelar</button>':"";
  const subtotal=Number(o.subtotal)||0,taxa=Number(o.taxa_entrega)||0,desconto=Number(o.desconto)||0,total=Number(o.total)||0;
  const financeiro='<section class="order-financial"><strong class="order-financial-title">RESUMO FINANCEIRO</strong><div class="order-payout-row"><span>VOCÊ RECEBE (PRODUTOS)</span><strong>'+(repasseDisponivel?money(totalRepasse):'Não disponível neste pedido antigo')+'</strong></div><div class="order-fee-row"><span>Entrega (paga pelo cliente)</span><strong>'+money(taxa)+'</strong></div>'+(desconto>0?'<div class="order-fee-row"><span>Desconto</span><strong>− '+money(desconto)+'</strong></div>':'')+'<div class="order-customer-total"><strong>Total pago pelo cliente</strong><strong>'+money(total)+'</strong></div></section>';
  const pagamento=o.forma_pagamento?'<p><strong>Pagamento:</strong> '+esc(o.forma_pagamento)+'</p>':'';
  const observacoes=o.observacoes?'<p><strong>Observações:</strong> '+esc(o.observacoes)+'</p>':'';
  const etapaEntrega=String(o.etapa_entrega||"").toLowerCase();
  const statusAceite=String(o.status_aceite_entregador||"").toLowerCase();
  const statusPedido=String(o.status||"").toLowerCase();
  let avisoEntrega="";
  const pedidoAtivo=!["cancelled","cancelled_by_restaurant","delivered"].includes(statusPedido);
  let textoEntrega="",detalheEntrega="",corEntrega="green";
  if(statusPedido!=="pending"&&pedidoAtivo&&o.entregador_id==null){
   textoEntrega="AGUARDANDO NOVO ENTREGADOR";
   detalheEntrega="A equipe LIGFOOD está buscando um entregador para este pedido.";
   corEntrega="amber";
  }else if(statusPedido!=="pending"&&pedidoAtivo&&statusAceite==="pending"&&o.entregador_id!=null){
   textoEntrega="NOVO ENTREGADOR AGUARDANDO CONFIRMAÇÃO";
   detalheEntrega="O pedido foi atribuído a um entregador e aguarda a confirmação dele.";
   corEntrega="amber";
  }else if(statusPedido!=="pending"&&statusAceite==="accepted"&&!["cancelled","cancelled_by_restaurant"].includes(statusPedido)){
   textoEntrega="ENTREGADOR CONFIRMADO — A CAMINHO DA RETIRADA";
   detalheEntrega="O entregador aceitou o pedido e está se dirigindo ao restaurante.";
   if(["chegou_restaurante","chegou_ao_restaurante"].includes(etapaEntrega)){
    textoEntrega="ENTREGADOR CHEGOU AO RESTAURANTE";
    detalheEntrega="O entregador já chegou para retirar o pedido.";
   }else if(["saiu_para_entrega","chegou_cliente"].includes(etapaEntrega)&&["out_for_delivery","delivered"].includes(statusPedido)){
    textoEntrega="PEDIDO RETIRADO PELO ENTREGADOR";
    detalheEntrega="O pedido já saiu do restaurante para entrega.";
   }else if(etapaEntrega==="entregue"&&statusPedido==="delivered"){
    textoEntrega="PEDIDO ENTREGUE AO CLIENTE";
    detalheEntrega="A entrega foi concluída.";
   }
  }
  if(textoEntrega){
   const estilo=corEntrega==="amber"?'border:1px solid #f2d49a;background:#fff8e8;color:#80520b':'border:1px solid #b9e3c8;background:#effaf2;color:#176b36';
   avisoEntrega='<section class="order-delivery-notice" role="status" style="margin:10px 0;padding:11px 12px;'+estilo+';border-radius:12px"><strong style="display:block;font-size:13px">🚴 '+textoEntrega+'</strong><span style="display:block;margin-top:4px;font-size:12px">'+detalheEntrega+'</span></section>';
  }

  const detalhes='<details class="order-details" data-order-details="'+esc(o.id)+'"><summary>Ver endereço e valores</summary><div class="order-details-content"><p><strong>Endereço:</strong> '+esc(o.endereco_entrega||"Endereço não informado")+'</p>'+pagamento+observacoes+financeiro+'<small class="order-created-at">Recebido em '+new Date(o.criado_em).toLocaleString("pt-BR")+'</small></div></details>';
  return '<article class="order-item order-item-compact'+(o.status==="pending"?' order-item-new':'')+'">'+(o.status==="pending"?'<div class="new-order-banner"><span>●</span> NOVO PEDIDO — AGUARDANDO SUA ACEITAÇÃO</div>':'')+'<div class="order-top"><strong class="order-number">PEDIDO #'+esc(String(o.id).padStart(4,"0"))+'</strong><span class="order-status">'+esc(statusLabel(o.status))+'</span></div><div class="order-customer"><span>Cliente</span><strong>'+esc(o.nome_cliente||"Não informado")+'</strong></div><section class="order-items-summary" aria-label="Produtos e complementos do pedido"><span class="order-section-label">PRODUTOS</span><div class="order-products-full">'+items+'</div></section>'+avisoEntrega+'<div class="order-card-total"><span>Total pago pelo cliente</span><strong>'+money(total)+'</strong></div>'+detalhes+'<div class="order-actions">'+action+cancel+'</div></article>';
 }).join("");
 const orderGroups=[
  {title:"Novos",description:"Pedidos aguardando aceitação da loja.",items:orders.filter(o=>o.status==="pending")},
  {title:"Em preparo",description:"Pedidos aceitos ou que já estão sendo preparados.",items:orders.filter(o=>["received","preparing"].includes(o.status))},
  {title:"Prontos",description:"Pedidos finalizados pela cozinha, aguardando retirada.",items:orders.filter(o=>o.status==="ready")},
  {title:"Em entrega e histórico",description:"Pedidos em rota, entregues ou cancelados.",items:orders.filter(o=>!["pending","received","preparing","ready"].includes(o.status))}
 ];
 const filterIndex={"new":0,"preparing":1,"ready":2,"delivery":3};
 $("ordersList").innerHTML=orderGroups.map((group,index)=>'<section class="orders-group'+(activeOrdersFilter!=="all"&&filterIndex[activeOrdersFilter]!==index?' orders-group-filtered':'')+'"><header class="orders-group-head"><div><h3>'+group.title+'</h3><p>'+group.description+'</p></div><strong class="orders-group-count">'+group.items.length+'</strong></header><div class="orders-group-list">'+(group.items.length?renderOrderCards(group.items):'<p class="orders-group-empty">Nenhum pedido nesta etapa.</p>')+'</div></section>').join("");
 $("ordersList").querySelectorAll("details.order-details[data-order-details]").forEach(detail=>{if(expandedOrderIds.has(detail.dataset.orderDetails))detail.open=true;});
 const filterButtons=[...document.querySelectorAll("[data-orders-filter]")];
 filterButtons.forEach(button=>{const selected=button.dataset.ordersFilter===activeOrdersFilter;button.classList.toggle("active",selected);button.setAttribute("aria-pressed",selected?"true":"false");});

}

async function loadOrders(){
 if(ordersLoadPromise){ordersLoadQueued=true;return ordersLoadPromise;}
 ordersLoadPromise=(async()=>{
  do{ordersLoadQueued=false;await renderOrdersFromServer();}while(ordersLoadQueued&&restaurantId);
 })();
 try{return await ordersLoadPromise;}finally{ordersLoadPromise=null;}
}


const categoryPicker=$("categoryPicker"),categoryPickerTrigger=$("categoryPickerTrigger"),categoryPickerValue=$("categoryPickerValue"),categoryPickerOptions=$("categoryPickerOptions"),categoryPickerInput=$("productCategory");
function closeCategoryPicker(){if(!categoryPicker)return;categoryPickerOptions.classList.add("hidden");categoryPickerTrigger.setAttribute("aria-expanded","false");}
function openCategoryPicker(focusFirst=false){if(!categoryPicker||categoryPickerTrigger.disabled)return;categoryPickerOptions.classList.remove("hidden");categoryPickerTrigger.setAttribute("aria-expanded","true");if(focusFirst){const first=categoryPickerOptions.querySelector('[role="option"]');if(first)first.focus();}}
function renderCategoryPicker(){
 if(!categoryPicker)return;
 const active=categoriesCache.filter(c=>c.ativo);
 const selected=active.find(c=>String(c.id)===String(categoryPickerInput.value));
 categoryPickerValue.textContent=selected?selected.nome:(active.length?"Selecione a categoria":"Cadastre uma categoria acima");
 categoryPickerTrigger.disabled=active.length===0;
 categoryPickerOptions.innerHTML=active.map(c=>'<button type="button" class="category-picker-option" role="option" aria-selected="'+(selected&&String(selected.id)===String(c.id)?"true":"false")+'" data-category-option="'+esc(c.id)+'">'+esc(c.nome)+'</button>').join("");
 if(!active.length)closeCategoryPicker();
}
if(categoryPickerTrigger){
 categoryPickerTrigger.addEventListener("click",()=>{if(categoryPickerTrigger.getAttribute("aria-expanded")==="true")closeCategoryPicker();else openCategoryPicker();});
 categoryPickerOptions.addEventListener("click",event=>{
  const option=event.target.closest("[data-category-option]");if(!option)return;
  const selected=categoriesCache.find(c=>c.ativo&&String(c.id)===option.dataset.categoryOption);if(!selected)return;
  categoryPickerInput.value=String(selected.id);renderCategoryPicker();closeCategoryPicker();renderSubcategoryPickers();categoryPickerTrigger.focus();
 });
 categoryPickerTrigger.addEventListener("keydown",event=>{if(event.key==="ArrowDown"){event.preventDefault();openCategoryPicker(true);}});
 categoryPickerOptions.addEventListener("keydown",event=>{
  const options=[...categoryPickerOptions.querySelectorAll('[role="option"]')],index=options.indexOf(document.activeElement);
  if(event.key==="Escape"){event.preventDefault();closeCategoryPicker();categoryPickerTrigger.focus();}
  else if(event.key==="ArrowDown"&&options.length){event.preventDefault();options[(index+1)%options.length].focus();}
  else if(event.key==="ArrowUp"&&options.length){event.preventDefault();options[(index-1+options.length)%options.length].focus();}
  else if(event.key==="Tab")closeCategoryPicker();
 });
 document.addEventListener("click",event=>{if(!categoryPicker.contains(event.target))closeCategoryPicker();});
 const productFormElement=$("productForm");
 
}
async function loadCategories(){
 const {data,error}=await db.from("ligfood_categorias").select("id,nome,ordem,ativo").eq("restaurante_id",restaurantId).order("ordem").order("nome");
 if(error){$("categoriesList").innerHTML='<p class="muted">Não foi possível carregar categorias.</p>';msg("categoryMessage","Erro ao carregar categorias: "+error.message,true);return;}
 categoriesCache=data||[];
 renderCategoryPicker();
 renderCategories();
}

function renderCategories(){
 const term=String($("categorySearch")?.value||"").trim().toLocaleLowerCase("pt-BR");
 const filtered=categoriesCache.filter(c=>String(c.nome||"").toLocaleLowerCase("pt-BR").includes(term));
 if(!categoriesCache.length){$("categoriesList").innerHTML='<p class="muted">Nenhuma categoria criada ainda. Crie a primeira acima.</p>';return;}
 if(!filtered.length){$("categoriesList").innerHTML='<p class="muted">Nenhuma categoria encontrada com essa busca.</p>';return;}
 const groups=[{active:true,title:"Categorias ativas"},{active:false,title:"Categorias inativas"}];
 $("categoriesList").innerHTML=groups.map(group=>{
  const items=filtered.filter(c=>Boolean(c.ativo)===group.active);
  if(!items.length)return "";
  return '<details class="category-group"><summary class="category-group-title">'+group.title+' <span>'+items.length+'</span></summary><div class="category-group-content">'+items.map(c=>{
   const i=categoriesCache.findIndex(x=>String(x.id)===String(c.id));
   return '<details class="category-card"><summary class="category-card-heading"><span>'+esc(c.nome)+'</span><span class="category-state '+(c.ativo?'category-state-on':'category-state-off')+'">'+(c.ativo?'Ativa':'Inativa')+'</span></summary><div class="category-card-content"><div class="category-actions"><button type="button" class="btn btn-light" data-category-rename="'+esc(c.id)+'">Renomear</button><button type="button" class="btn btn-light" data-category-toggle="'+esc(c.id)+'" data-active="'+(c.ativo?'true':'false')+'">'+(c.ativo?'Desativar':'Ativar')+'</button><button type="button" class="btn btn-light" data-category-delete="'+esc(c.id)+'">Excluir</button><button type="button" class="btn btn-light" data-category-move="'+esc(c.id)+'" data-direction="-1" '+(i===0?'disabled':'')+'>↑ Subir</button><button type="button" class="btn btn-light" data-category-move="'+esc(c.id)+'" data-direction="1" '+(i===categoriesCache.length-1?'disabled':'')+'>↓ Descer</button></div></div></details>';
  }).join("")+'</div></details>';
 }).join("");
}
async function ensureCategory(nome){
 const clean=String(nome||"").trim();if(!clean)throw new Error("Informe uma categoria.");
 const found=categoriesCache.find(c=>c.nome.trim().toLocaleLowerCase("pt-BR")===clean.toLocaleLowerCase("pt-BR"));
 if(found){if(!found.ativo)throw new Error("Essa categoria está desativada. Ative-a antes de cadastrar produtos.");return found;}
 const ordem=categoriesCache.length?Math.max(...categoriesCache.map(c=>Number(c.ordem)||0))+1:0;
 const {data,error}=await db.from("ligfood_categorias").insert({restaurante_id:restaurantId,nome:clean,ordem,ativo:true}).select("id,nome,ordem,ativo").single();
 if(error)throw error;categoriesCache.push(data);return data;
}
$("categoryForm").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget,name=form.elements.nome.value.trim(),button=form.querySelector("button[type=submit]");
 if(!name){msg("categoryMessage","Informe o nome da categoria.",true);return;}
 if(categoriesCache.some(c=>c.nome.trim().toLocaleLowerCase("pt-BR")===name.toLocaleLowerCase("pt-BR"))){msg("categoryMessage","Essa categoria já existe nesta loja.",true);return;}
 button.disabled=true;button.textContent="Criando…";
 try{await ensureCategory(name);form.reset();await loadCategories();msg("categoryMessage","Categoria criada com sucesso!");}
 catch(error){msg("categoryMessage","Não foi possível criar: "+(error.message||"erro inesperado"),true);}
 finally{button.disabled=false;button.textContent="Criar categoria";}
});
$("categorySearch").addEventListener("input",renderCategories);
$("categoriesList").addEventListener("click",async e=>{
 const rename=e.target.closest("[data-category-rename]"),toggle=e.target.closest("[data-category-toggle]"),remove=e.target.closest("[data-category-delete]"),move=e.target.closest("[data-category-move]");
 if(rename){
  const c=categoriesCache.find(x=>String(x.id)===rename.dataset.categoryRename);if(!c)return;
  const value=prompt("Novo nome da categoria:",c.nome);if(value===null)return;const nome=value.trim();
  if(!nome){alert("O nome não pode ficar vazio.");return;}
  if(categoriesCache.some(x=>String(x.id)!==String(c.id)&&x.nome.trim().toLocaleLowerCase("pt-BR")===nome.toLocaleLowerCase("pt-BR"))){alert("Essa categoria já existe nesta loja.");return;}
  rename.disabled=true;const {error}=await db.from("ligfood_categorias").update({nome}).eq("id",c.id).eq("restaurante_id",restaurantId);
  if(error){alert("Não foi possível renomear: "+error.message);rename.disabled=false;return;}
  const {error:pe}=await db.from("produtos").update({categoria:nome}).eq("categoria_id",c.id).eq("restaurante_id",restaurantId);
  await Promise.all([loadCategories(),loadProducts()]);msg("categoryMessage",pe?"Categoria renomeada, mas alguns textos de produtos não foram atualizados.":"Categoria renomeada com sucesso.",!!pe);return;
 }
 if(toggle){
  const id=toggle.dataset.categoryToggle,active=toggle.dataset.active==="true";toggle.disabled=true;
  const {error}=await db.from("ligfood_categorias").update({ativo:!active}).eq("id",id).eq("restaurante_id",restaurantId);
  if(error){alert("Não foi possível alterar a categoria: "+error.message);toggle.disabled=false;return;}
  await loadCategories();msg("categoryMessage",active?"Categoria desativada. Produtos preservados.":"Categoria ativada.");return;
 }
 if(remove){
   const id=remove.dataset.categoryDelete;
   const category=categoriesCache.find(c=>String(c.id)===String(id));if(!category)return;
   remove.disabled=true;
   const productsCheck=await db.from("produtos").select("id",{count:"exact",head:true}).eq("restaurante_id",restaurantId).eq("categoria_id",id);
   if(productsCheck.error){alert("Não foi possível verificar os vínculos desta categoria. Nenhum dado foi excluído. "+productsCheck.error.message);remove.disabled=false;return;}
   const productCount=productsCheck.count||0;
   if(productCount){alert("Não é possível excluir \""+category.nome+"\" porque ela possui "+productCount+" produto(s) vinculado(s). Reorganize esses itens primeiro. Para apenas ocultar a categoria, use Desativar.");remove.disabled=false;return;}
   pendingCategoryDelete={id,category,button:remove};
   $("deleteCategoryName").textContent=category.nome;
   $("deleteCategoryModal").classList.remove("hidden");
   $("cancelDeleteCategory").focus();
   return;
  }
  if(move){
  const index=categoriesCache.findIndex(c=>String(c.id)===move.dataset.categoryMove),target=categoriesCache[index+Number(move.dataset.direction)];if(index<0||!target)return;
  const current=categoriesCache[index];
  const {error}=await db.from("ligfood_categorias").update({ordem:target.ordem}).eq("id",current.id).eq("restaurante_id",restaurantId);
  if(error){alert("Não foi possível organizar: "+error.message);return;}
  const {error:swap}=await db.from("ligfood_categorias").update({ordem:current.ordem}).eq("id",target.id).eq("restaurante_id",restaurantId);
  if(swap){alert("A ordem foi atualizada parcialmente: "+swap.message);await loadCategories();return;}
  await loadCategories();
 }
});


let pendingCategoryDelete=null;
function closeDeleteCategoryModal(){
 $("deleteCategoryModal").classList.add("hidden");
 if(pendingCategoryDelete?.button)pendingCategoryDelete.button.disabled=false;
 pendingCategoryDelete=null;
}
$("cancelDeleteCategory").addEventListener("click",closeDeleteCategoryModal);
$("deleteCategoryModal").addEventListener("click",e=>{if(e.target.id==="deleteCategoryModal")closeDeleteCategoryModal();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("deleteCategoryModal").classList.contains("hidden"))closeDeleteCategoryModal();});
$("confirmDeleteCategory").addEventListener("click",async()=>{
 const pending=pendingCategoryDelete;if(!pending)return;
 const button=$("confirmDeleteCategory");button.disabled=true;button.textContent="Excluindo…";
 try{
  const {data,error}=await db.from("ligfood_categorias").delete().eq("id",pending.id).eq("restaurante_id",restaurantId).select("id");
  if(error)throw error;
  if(!data||!data.length)throw new Error("A categoria não foi excluída. Atualize a lista e tente novamente.");
  $("deleteCategoryModal").classList.add("hidden");pendingCategoryDelete=null;
  msg("categoryMessage","Categoria excluída com sucesso.");
 }catch(error){alert("Não foi possível excluir a categoria: "+(error.message||"erro inesperado."));closeDeleteCategoryModal();}
 finally{button.disabled=false;button.textContent="Excluir";}
});

function applyProductSearch(){
 const term=String($("productSearch")?.value||"").trim().toLocaleLowerCase("pt-BR");
 const status=String($("productStatusFilter")?.value||"all");
 const cards=[...productsList.querySelectorAll("[data-product-card]")];
 let visible=0;
 cards.forEach(card=>{
  const name=card.querySelector(".product-card-title > span:first-child")?.textContent||"";
  const category=card.querySelector(".product-card-category")?.textContent||"";
  const searchable=(name+" "+category).toLocaleLowerCase("pt-BR");
  const textMatch=!term||searchable.includes(term);
  const active=card.querySelector(".product-status")?.textContent.trim()==="Disponível";
  const statusMatch=status==="all"||(status==="available"&&active)||(status==="unavailable"&&!active);
  const match=textMatch&&statusMatch;
  card.hidden=!match;
  if(match)visible++;
 });
 productsList.querySelectorAll("[data-product-category]").forEach(group=>{
  const hasVisible=[...group.querySelectorAll("[data-product-card]")].some(card=>!card.hidden);
  group.hidden=!hasVisible;
  if((term||status!=="all")&&hasVisible)group.open=true;
 });
 const empty=$("productSearchEmpty");
 if(empty)empty.classList.toggle("hidden",visible>0);
}
async function loadProducts(){
 const products=[];
 const pageSize=500;
 let offset=0;
 while(true){
  const {data,error}=await db.from("produtos").select("id,nome,categoria,categoria_id,descricao,preco_app,preco,imagem_url,ativo,promocao_ativa,promocao_tipo,promocao_valor,promocao_inicio,promocao_fim,promocao_limite_unidades,promocao_unidades_vendidas,promocao_ciclo_id").eq("restaurante_id",restaurantId).order("nome").range(offset,offset+pageSize-1);
  if(error){$("productsList").innerHTML='<p class="muted">Não foi possível carregar o cardápio.</p>';return;}
  const page=data||[];
  products.push(...page);
  if(page.length<pageSize)break;
  offset+=pageSize;
 }
$("statProducts").textContent=products.filter(p=>p.ativo).length;$("statUnavailable").textContent=products.filter(p=>!p.ativo).length;
const categoryGroups=new Map();
  categoriesCache.forEach(c=>categoryGroups.set(String(c.id),{id:String(c.id),name:c.nome,order:Number(c.ordem)||0,products:[]}));
  const uncategorized={id:"uncategorized",name:"Sem categoria",order:Number.MAX_SAFE_INTEGER,products:[]};
  products.forEach(p=>{
   const key=p.categoria_id!=null?String(p.categoria_id):"";
   const group=categoryGroups.get(key)||[...categoryGroups.values()].find(g=>g.name.trim().toLocaleLowerCase("pt-BR")===String(p.categoria||"").trim().toLocaleLowerCase("pt-BR"));
   if(group)group.products.push(p);else uncategorized.products.push(p);
  });
  const groups=[...categoryGroups.values()].filter(g=>g.products.length).sort((a,b)=>a.order-b.order||a.name.localeCompare(b.name,"pt-BR"));
  if(uncategorized.products.length)groups.push(uncategorized);
  $("productsList").innerHTML=groups.length?groups.map(group=>'<details class="product-category-card" data-product-category="'+esc(group.id)+'"><summary class="product-category-heading"><span>'+esc(group.name)+'</span><span class="product-category-count">'+group.products.length+' '+(group.products.length===1?'produto':'produtos')+'</span></summary><div class="product-category-content">'+group.products.map(p=>{const now=Date.now(),start=p.promocao_inicio?new Date(p.promocao_inicio).getTime():null,end=p.promocao_fim?new Date(p.promocao_fim).getTime():null,limitReached=p.promocao_limite_unidades!=null&&Number(p.promocao_unidades_vendidas||0)>=Number(p.promocao_limite_unidades),promotionInPeriod=Boolean(p.promocao_ativa)&&(start===null||!Number.isFinite(start)||start<=now)&&(end===null||!Number.isFinite(end)||end>=now)&&!limitReached,basePrice=Number(p.preco),discountValue=Number(p.promocao_valor),discountedPrice=p.promocao_tipo==="valor_fixo"?basePrice-discountValue:basePrice*(1-discountValue/100),validPromotion=promotionInPeriod&&Number.isFinite(basePrice)&&basePrice>0&&Number.isFinite(discountValue)&&discountValue>0&&Number.isFinite(discountedPrice)&&discountedPrice>0&&discountedPrice<basePrice,promotionPriceHtml=validPromotion?'<div class="product-card-promotion-price"><small>Preço da promoção</small><strong>'+money(Math.round((discountedPrice+Number.EPSILON)*100)/100)+'</strong></div>':"";return '<article class="product-item" data-product-card="'+esc(p.id)+'"><div class="product-card-identity">'+(p.imagem_url?'<img class="product-photo" src="'+esc(p.imagem_url)+'" alt="Foto de '+esc(p.nome)+'" loading="lazy">':'<div class="product-photo-placeholder" aria-hidden="true">'+esc(String(p.nome||"P").trim().charAt(0).toLocaleUpperCase("pt-BR"))+'</div>')+'<div class="product-card-heading"><div class="product-card-title"><span>'+esc(p.nome)+'</span><span class="product-status '+(p.ativo?"product-status-available":"product-status-unavailable")+'">'+(p.ativo?"Disponível":"Indisponível")+'</span></div></div></div><div class="product-card-prices"><div><small>Preço cadastrado</small><strong>'+money(p.preco)+'</strong></div>'+promotionPriceHtml+'</div><p class="product-card-category"><strong>Categoria:</strong> '+esc(p.categoria||"Sem categoria")+'</p>'+(p.descricao?'<p>'+esc(p.descricao)+'</p>':"")+'<div class="order-actions"><button type="button" class="btn product-availability" style="'+(p.ativo?"background-color:#168a45;color:#ffffff;border:1px solid #116b3b":"background-color:#c62828;color:#ffffff;border:1px solid #a51f1f")+'" data-toggle-product="'+esc(p.id)+'" data-next-active="'+(p.ativo?"false":"true")+'">'+(p.ativo?"Marcar indisponível":"Reativar produto")+'</button><button type="button" class="btn btn-light product-complements-button" data-manage-complements="'+esc(p.id)+'">Gerenciar complementos</button><button type="button" class="btn btn-light product-edit" data-edit-product="'+esc(p.id)+'">Editar produto</button></div><form class="product-edit-form hidden" data-product-edit-form="'+esc(p.id)+'"><h4>Editar informações do produto</h4><p class="muted">Atualize os dados abaixo. O preço do aplicativo será recalculado ao salvar.</p><div class="product-edit-photo"><strong>Foto do produto</strong><img class="product-edit-photo-preview" src="'+(p.imagem_url?esc(p.imagem_url):"")+'" alt="Foto atual de '+esc(p.nome)+'" '+(p.imagem_url?'':'hidden')+'><p class="product-edit-photo-empty muted" '+(p.imagem_url?'hidden':'')+'>Este produto ainda não tem foto.</p><label>Escolher uma nova foto<input class="product-edit-photo-input" name="imagem" type="file" accept="image/jpeg,image/png,image/webp"></label><small class="muted">JPG, PNG ou WEBP · máximo 5 MB. A foto atual será mantida se você não escolher outra.</small></div><label>Nome<input name="nome" required maxlength="120" value="'+esc(p.nome)+'"></label><label>Categoria<select name="categoria_id" class="product-edit-category" required><option value="">Selecione uma categoria</option>'+categoriesCache.filter(c=>c.ativo).map(c=>'<option value="'+esc(c.id)+'" '+(String(c.id)===String(p.categoria_id)||((p.categoria_id==null)&&c.nome.trim().toLocaleLowerCase("pt-BR")===String(p.categoria||"").trim().toLocaleLowerCase("pt-BR"))?'selected':'')+'>'+esc(c.nome)+'</option>').join("")+'</select><small class="field-help">Escolha uma categoria já cadastrada na loja.</small></label><label>Descrição<textarea name="descricao" rows="3" maxlength="1000">'+esc(p.descricao||"")+'</textarea></label><label>Preço físico (R$)<input name="preco" type="number" min="0.01" step="0.01" required inputmode="decimal" value="'+esc(p.preco??"")+'"></label><p class="product-edit-price-note product-edit-price-preview" aria-live="polite">Preço normal no aplicativo: '+money(Math.round((Number(p.preco||0)*1.3+Number.EPSILON)*100)/100)+'</p><details class="product-promotion-editor"><summary>🏷️ Promoção deste produto</summary><label class="promotion-check"><input type="checkbox" name="promocao_ativa" '+(p.promocao_ativa?"checked":"")+' > Ativar promoção</label><label>Tipo de desconto<select name="promocao_tipo"><option value="percentual" '+(p.promocao_tipo==="percentual"?"selected":"")+' >Percentual (%)</option><option value="valor_fixo" '+(p.promocao_tipo==="valor_fixo"?"selected":"")+' >Valor fixo (R$)</option></select></label><label>Desconto<input name="promocao_valor" type="number" min="0.01" step="0.01" value="'+esc(p.promocao_valor??"")+'" placeholder="Ex.: 10"></label><label>Início<input name="promocao_inicio" type="datetime-local" value="'+(p.promocao_inicio?esc(new Date(p.promocao_inicio).toISOString().slice(0,16)):"")+'"></label><label>Fim<input name="promocao_fim" type="datetime-local" value="'+(p.promocao_fim?esc(new Date(p.promocao_fim).toISOString().slice(0,16)):"")+'"></label><label>Limite de unidades (opcional)<input name="promocao_limite_unidades" type="number" min="1" step="1" value="'+esc(p.promocao_limite_unidades??"")+'"></label><small class="field-help">O desconto é aplicado ao preço físico. Depois, o aplicativo calcula os 30% da reserva LIGFOOD sobre o novo preço físico. Vendidas na promoção: '+Number(p.promocao_unidades_vendidas||0)+'</small><div class="promotion-live-preview" data-promotion-preview aria-live="polite"><strong>Prévia para o cliente</strong><div class="promotion-preview-card"><span class="promotion-preview-badge" data-preview-badge>OFERTA</span><div><b data-preview-name>'+esc(p.nome)+'</b><small data-preview-period>Defina o período da promoção</small></div><div class="promotion-preview-prices"><del data-preview-old>'+money(p.preco_app||Number(p.preco||0)*1.3)+'</del><strong data-preview-new>Preencha o desconto para ver o preço</strong></div><small data-preview-stock>Sem limite de unidades informado</small></div><p class="field-help" data-preview-summary>Ative a promoção e informe o desconto para visualizar a oferta.</p></div></details><div class="order-actions"><button class="btn btn-primary" type="submit">Salvar alterações</button><button class="btn btn-light product-edit-cancel" type="button">Cancelar</button></div><p class="message" role="status"></p></form></article>';}).join("")+'</div></details>').join(""):'<p class="muted">Nenhum produto cadastrado ainda.</p>';
  applyProductSearch();
  try{await loadPromotionManagement(products);}catch(error){console.error("Falha ao atualizar o painel de promoções:",error);const panel=$("promotionManagementContent");if(panel)panel.innerHTML='<p class="message">Não foi possível atualizar os alertas agora. Seus produtos continuam disponíveis; toque em Atualizar no painel de promoções.</p>';}
}


/* Painel de controle e auditoria das promoções */
let promotionManagementFilter="all";
let promotionLoadSequence=0;
async function loadPromotionManagement(productsFromLoadProducts){
 const loadSequence=++promotionLoadSequence;
 const host=$("promotionManagementContent");if(!host||!restaurantId)return;
 const mainRefresh=document.querySelector("[data-promotion-refresh-main]");if(mainRefresh)mainRefresh.onclick=loadPromotionManagement;
 host.innerHTML='<p class="muted">Atualizando suas promoções…</p>';
 const productRequest=Array.isArray(productsFromLoadProducts)?Promise.resolve({data:productsFromLoadProducts,error:null}):db.from("produtos").select("id,nome,ativo,preco,preco_app,promocao_ativa,promocao_tipo,promocao_valor,promocao_inicio,promocao_fim,promocao_limite_unidades,promocao_unidades_vendidas,promocao_ciclo_id").eq("restaurante_id",restaurantId).order("nome");
 const [pr,hr,ur,vr]=await Promise.all([
  productRequest,
  db.from("ligfood_promocao_historico").select("id,produto_nome,evento,promocao_tipo,promocao_valor,promocao_inicio,promocao_fim,promocao_limite_unidades,promocao_unidades_vendidas,registrado_em").eq("restaurante_id",restaurantId).order("registrado_em",{ascending:false}).limit(300),
  db.from("ligfood_promocao_usos").select("id,pedido_id,usado_em,liberado_em,motivo_liberacao,ciclo_id,itens_promocionais").eq("restaurante_id",restaurantId).order("usado_em",{ascending:false}).limit(301),
  db.from("ligfood_promocao_visualizacoes").select("produto_id,sessao_id,visualizado_em,dia_local").eq("restaurante_id",restaurantId).order("visualizado_em",{ascending:false}).limit(5001)
 ]);
 if(loadSequence!==promotionLoadSequence)return;
 if(pr.error||hr.error||ur.error||vr.error){console.error(pr.error||hr.error||ur.error||vr.error);host.innerHTML='<p class="message">Não foi possível carregar todos os dados. Atualize a página ou fale com o suporte.</p>';return;}
 const products=pr.data||[],history=hr.data||[],usesLoaded=ur.data||[],viewsLoaded=vr.data||[],usesLimitReached=usesLoaded.length>300,viewsLimitReached=viewsLoaded.length>5000,uses=usesLoaded.slice(0,300),views=viewsLoaded.slice(0,5000),now=Date.now(),reportSnapshotAt=new Date();
  let dataLimitWarningHtml="";
  if(usesLimitReached)dataLimitWarningHtml+='<p class="field-help" role="status"><strong>Atenção:</strong> há mais de 300 utilizações promocionais recentes. Os indicadores de pedidos e as comparações usam as 300 mais recentes e podem estar incompletos.</p>';
  if(viewsLimitReached)dataLimitWarningHtml+='<p class="field-help" role="status"><strong>Atenção:</strong> há mais de 5.000 visualizações recentes. Os indicadores de visualizações usam as 5.000 mais recentes e podem estar incompletos.</p>';
 const validViews=views.filter(v=>String(v.sessao_id||"").trim()&&String(v.dia_local||"").trim()&&Number.isFinite(new Date(v.visualizado_em).getTime()));
 const viewsByProduct=new Map();validViews.forEach(v=>{const k=String(v.produto_id),day=String(v.dia_local||"");if(!viewsByProduct.has(k))viewsByProduct.set(k,new Set());viewsByProduct.get(k).add(String(v.sessao_id)+":"+day);});
 const ordersByProduct=new Map();uses.filter(u=>!u.liberado_em).forEach(u=>(Array.isArray(u.itens_promocionais)?u.itens_promocionais:[]).forEach(item=>{const k=String(item.produto_id);if(!ordersByProduct.has(k))ordersByProduct.set(k,new Set());ordersByProduct.get(k).add(String(u.pedido_id));}));
 const state=p=>!p.promocao_ativa?"ended":p.promocao_inicio&&new Date(p.promocao_inicio).getTime()>now?"scheduled":p.promocao_fim&&new Date(p.promocao_fim).getTime()<now?"ended":p.promocao_limite_unidades!=null&&Number(p.promocao_unidades_vendidas||0)>=Number(p.promocao_limite_unidades)?"soldout":"active";
 const labels={active:"Ativa",scheduled:"Programada",ended:"Encerrada",soldout:"Estoque esgotado"};
 const date=v=>v?new Date(v).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}):"Não informado";
 // Alertas automáticos: estoque baixo, fim próximo, esgotada e promoção vencida.
 const alerts=[];
 products.forEach(p=>{
  // Só considera produtos que tiveram uma promoção configurada; assim não alerta produtos comuns.
  const hasPromotionData=Boolean(p.promocao_tipo)&&p.promocao_valor!=null;
  if(!p.promocao_ativa&&!hasPromotionData)return;
  const s=state(p),left=p.promocao_limite_unidades==null?null:Math.max(0,Number(p.promocao_limite_unidades)-Number(p.promocao_unidades_vendidas||0));
  const end=p.promocao_fim?new Date(p.promocao_fim).getTime():null;
  if(s==="soldout")alerts.push({p,kind:"soldout",title:"Promoção esgotada",detail:"As unidades promocionais acabaram. A oferta não está mais disponível para compra.",action:"Confira o estoque físico. Se não houver mais unidades, mantenha a promoção encerrada; se houver, revise o limite antes de criar uma nova oferta."});
  else if(s==="ended"){
   const detail=end!==null&&Number.isFinite(end)&&end<now?"O prazo desta oferta terminou em "+date(p.promocao_fim)+".":"Esta promoção foi encerrada e não está mais disponível para compra.";
   alerts.push({p,kind:"ended",title:"Promoção encerrada",detail,action:"Confira o motivo e a validade. Se quiser fazer uma nova campanha, revise preço, período e quantidade antes de ativá-la novamente."});
  }else if(s==="active"&&left!==null&&left>0&&left<=5)alerts.push({p,kind:"stock",title:"Estoque promocional baixo",detail:"Restam apenas "+left+" unidade(s) promocional(is).",action:"Confira quantas unidades desse produto ainda existem na loja. Se o estoque físico for maior, ajuste o limite promocional; se estiver acabando, prepare a reposição ou encerre a oferta."});
  if(s==="active"&&end!==null&&Number.isFinite(end)&&end>=now&&end-now<=48*60*60*1000)alerts.push({p,kind:"expiry",title:"Promoção perto do fim",detail:"Esta oferta termina em "+date(p.promocao_fim)+".",action:"Decida se a oferta deve terminar nessa data. Se quiser continuar, revise a validade e as condições antes do encerramento; não é necessário fazer nada se o prazo estiver correto."});
  const start=p.promocao_inicio?new Date(p.promocao_inicio).getTime():null;
  if(s==="scheduled"&&start!==null&&Number.isFinite(start)&&start>now&&start-now<=24*60*60*1000)alerts.push({p,kind:"scheduled",title:"Promoção prestes a começar",detail:"Esta oferta começa em "+date(p.promocao_inicio)+".",action:"Confira se o produto, o preço e o estoque estão prontos para quando a oferta começar."});
 });
 // Alerta de desempenho: agrega os dados do ciclo atual em uma única passagem.
 const activePromotionByProduct=new Map(products.filter(p=>state(p)==="active").map(p=>[String(p.id),p]));
 const currentViewsByProduct=new Map(),currentOrdersByProduct=new Map();
 validViews.forEach(v=>{
  const key=String(v.produto_id),p=activePromotionByProduct.get(key);
  if(!p)return;
  const start=p.promocao_inicio?new Date(p.promocao_inicio).getTime():null;
  const viewedAt=new Date(v.visualizado_em).getTime(),viewDay=String(v.dia_local||"");
  if(!viewDay||!Number.isFinite(viewedAt)||(Number.isFinite(start)&&start!==null&&viewedAt<start))return;
  if(!currentViewsByProduct.has(key))currentViewsByProduct.set(key,new Set());
  currentViewsByProduct.get(key).add(String(v.sessao_id)+":"+viewDay);
 });
 uses.forEach(u=>{
  if(u.liberado_em)return;
  (Array.isArray(u.itens_promocionais)?u.itens_promocionais:[]).forEach(item=>{
   const key=String(item.produto_id),p=activePromotionByProduct.get(key);
   if(!p)return;
   const usedAt=new Date(u.usado_em).getTime();
   if(!Number.isFinite(usedAt))return;
   const start=p.promocao_inicio?new Date(p.promocao_inicio).getTime():null;
   if(p.promocao_ciclo_id){
    if(String(u.ciclo_id)!==String(p.promocao_ciclo_id))return;
   }else if(Number.isFinite(start)&&start!==null&&usedAt<start)return;
   if(!currentOrdersByProduct.has(key))currentOrdersByProduct.set(key,new Set());
   currentOrdersByProduct.get(key).add(String(u.pedido_id));
  });
 });
 activePromotionByProduct.forEach((p,key)=>{
  const viewCount=currentViewsByProduct.get(key)?.size||0;
  const orderCount=currentOrdersByProduct.get(key)?.size||0;
  if(viewCount>=10&&orderCount===0)alerts.push({p,kind:"performance",title:"Muitas visualizações e nenhum pedido",detail:"Esta promoção atual teve "+viewCount+" visualizações e ainda não gerou pedido promocional. Nenhuma alteração será feita automaticamente.",action:"Confira se a foto mostra bem o produto, se a descrição está clara e se o preço está competitivo. Faça uma mudança por vez para conseguir avaliar o resultado."});
 });
 const alertsHtml='<section class="promotion-alert-center" aria-labelledby="promotionAlertsTitle"><div class="promotion-alert-heading"><div><span class="eyebrow">ATENÇÃO ÀS SUAS OFERTAS</span><h4 id="promotionAlertsTitle">Alertas das promoções</h4><p class="muted">Avisos atualizados sempre que o painel é carregado.</p></div><strong>'+alerts.length+' '+(alerts.length===1?"alerta":"alertas")+'</strong></div>'+(alerts.length?'<div class="promotion-alert-list">'+alerts.map(x=>'<article class="promotion-alert-item '+x.kind+'"><div><b>'+esc(x.title)+'</b><strong>'+esc(x.p.nome)+'</strong><p>'+esc(x.detail)+'</p><p class="promotion-alert-action"><strong>O que fazer:</strong> '+esc(x.action||"Confira os dados desta promoção antes de fazer alterações.")+'</p></div><button class="btn btn-light" type="button" data-promotion-alert-product="'+esc(x.p.id)+'">Ver produto</button></article>').join("")+'</div>':'<p class="promotion-alert-empty">Nenhum alerta no momento. Suas promoções estão sob controle!</p>')+'</section>';
 const discount=p=>p.promocao_tipo==="percentual"?Number(p.promocao_valor||0).toLocaleString("pt-BR")+"% OFF":money(p.promocao_valor||0)+" OFF";
 const current=products.filter(p=>p.promocao_ativa||p.promocao_tipo||p.promocao_valor!=null);
 const active=current.filter(p=>state(p)==="active"),scheduled=current.filter(p=>state(p)==="scheduled"),ended=current.filter(p=>["ended","soldout"].includes(state(p)));
 const sold=current.reduce((n,p)=>n+Number(p.promocao_unidades_vendidas||0),0);
 const filtered=current.filter(p=>promotionManagementFilter==="all"||state(p)===promotionManagementFilter||(promotionManagementFilter==="ended"&&state(p)==="soldout"));
 const cards=filtered.map(p=>{const s=state(p),left=p.promocao_limite_unidades==null?null:Math.max(0,Number(p.promocao_limite_unidades)-Number(p.promocao_unidades_vendidas||0));return '<article class="promotion-management-card"><div class="promotion-management-card-head"><div><strong>'+esc(p.nome)+'</strong><span class="promotion-status-badge '+s+'">'+labels[s]+'</span></div><b>'+esc(discount(p))+'</b></div><div class="promotion-management-details"><span>Preço físico: '+money(p.preco)+'</span><span>Preço no app: '+money(p.preco_app)+'</span><span>Início: '+date(p.promocao_inicio)+'</span><span>Fim: '+date(p.promocao_fim)+'</span><span>Vendidas: '+Number(p.promocao_unidades_vendidas||0)+'</span><span>Restantes: '+(left==null?"Sem limite":left)+'</span><span>Produto: '+(p.ativo?"Disponível":"Indisponível")+'</span><span>Ciclo: '+(p.promocao_ciclo_id||"—")+'</span></div>'+(s==="active"||s==="scheduled"?'<button class="btn promotion-end-button" type="button" data-end-promotion="'+esc(p.id)+'">Encerrar promoção</button>':"")+'</article>';}).join("");
 host.innerHTML=alertsHtml+'<div class="promotion-management-stats"><article><small>Promoções ativas</small><strong>'+active.length+'</strong></article><article><small>Programadas</small><strong>'+scheduled.length+'</strong></article><article><small>Unidades vendidas</small><strong>'+sold+'</strong></article><article><small>Usos registrados</small><strong>'+uses.length+'</strong></article></div><div class="promotion-management-toolbar"><label>Mostrar<select id="promotionManagementFilter"><option value="all">Todas</option><option value="active">Ativas</option><option value="scheduled">Programadas</option><option value="ended">Encerradas / esgotadas</option></select></label><button class="btn btn-light" type="button" data-promotion-refresh>Atualizar dados</button></div>'+(cards?'<div class="promotion-management-list">'+cards+'</div>':'<p class="muted">Nenhuma promoção neste filtro.</p>')+
 '<details class="promotion-audit-details"><summary>Histórico de alterações ('+history.length+')</summary><p class="muted">Até 300 eventos recentes: criação, alterações, encerramentos, reativações, exclusões e mudanças de unidades.</p>'+(history.length?'<div class="promotion-audit-list">'+history.map(x=>'<article><strong>'+esc(x.produto_nome)+'</strong><span>'+esc(({criada:"Criada",atualizada:"Alterada",encerrada:"Encerrada",reativada:"Reativada",removida:"Produto removido",estoque_atualizado:"Unidades atualizadas"}[x.evento]||x.evento))+' · '+date(x.registrado_em)+'</span><small>'+esc(x.promocao_tipo==="percentual"?Number(x.promocao_valor||0).toLocaleString("pt-BR")+"%":money(x.promocao_valor||0))+' · Vendidas: '+Number(x.promocao_unidades_vendidas||0)+' · Limite: '+(x.promocao_limite_unidades??"Sem limite")+' · '+date(x.promocao_inicio)+' até '+date(x.promocao_fim)+'</small></article>').join("")+'</div>':'<p class="muted">O histórico começará a receber eventos com esta atualização.</p>')+'</details>'+
 '<details class="promotion-audit-details"><summary>Utilizações por pedido ('+uses.length+')</summary><p class="muted">Até 300 usos recentes, sem expor dados pessoais. Cancelamentos que devolveram o direito continuam identificados.</p>'+(uses.length?'<div class="promotion-audit-list">'+uses.map(x=>'<article><strong>Pedido #'+esc(x.pedido_id)+'</strong><span>Ciclo: '+esc(x.ciclo_id||"—")+'</span><small>'+date(x.usado_em)+' · '+(x.liberado_em?"Direito devolvido em "+date(x.liberado_em)+" ("+esc(x.motivo_liberacao||"cancelamento")+")":"Uso ativo")+'</small></article>').join("")+'</div>':'<p class="muted">Nenhuma utilização registrada.</p>')+'</details>';

 const topProducts=[...current].sort((a,b)=>Number(b.promocao_unidades_vendidas||0)-Number(a.promocao_unidades_vendidas||0)).slice(0,5);
 const maxSold=Math.max(1,...topProducts.map(p=>Number(p.promocao_unidades_vendidas||0)));
 const topViewedProducts=[...current].map(p=>({product:p,count:viewsByProduct.get(String(p.id))?.size||0})).filter(x=>x.count>0).sort((a,b)=>b.count-a.count||a.product.nome.localeCompare(b.product.nome,"pt-BR")).slice(0,5);
 const maxViews=Math.max(1,...topViewedProducts.map(x=>x.count));
 const today=new Date();today.setHours(0,0,0,0);
 const daily=Array.from({length:7},(_,i)=>{const d=new Date(today);d.setDate(today.getDate()-(6-i));const key=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");return {key,label:d.toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit"}),count:0};});
 const dailyUseCounts=new Map(daily.map(d=>[d.key,0]));
 uses.forEach(u=>{if(!u.usado_em||u.liberado_em)return;const x=new Date(u.usado_em);if(!Number.isFinite(x.getTime()))return;const key=[x.getFullYear(),String(x.getMonth()+1).padStart(2,"0"),String(x.getDate()).padStart(2,"0")].join("-");if(dailyUseCounts.has(key))dailyUseCounts.set(key,dailyUseCounts.get(key)+1);});
 daily.forEach(d=>{d.count=dailyUseCounts.get(d.key)||0;});
 const maxDaily=Math.max(1,...daily.map(d=>d.count));
 const periodStart=new Date(today);periodStart.setDate(today.getDate()-6);

 const previousStart=new Date(today);previousStart.setDate(today.getDate()-13);
 const tomorrow=new Date(today);tomorrow.setDate(today.getDate()+1);
 const viewsByProduct7d=new Map(),dailyViews=Array.from({length:7},(_,i)=>{const d=new Date(today);d.setDate(today.getDate()-(6-i));const key=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");return {key,label:d.toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit"}),sessions:new Set()};});
 const viewsByProductPrevious7d=new Map(),dailyViewsByKey=new Map(dailyViews.map(d=>[d.key,d]));
 validViews.forEach(v=>{const x=new Date(v.visualizado_em);if(x<previousStart||x>=tomorrow)return;const k=String(v.produto_id),session=String(v.sessao_id),dayKey=String(v.dia_local||""),time=x.getTime();if(!dayKey)return;if(time>=periodStart.getTime()){const day=dailyViewsByKey.get(dayKey);if(day)day.sessions.add(k+":"+session);if(!viewsByProduct7d.has(k))viewsByProduct7d.set(k,new Set());viewsByProduct7d.get(k).add(session+":"+dayKey);}else{if(!viewsByProductPrevious7d.has(k))viewsByProductPrevious7d.set(k,new Set());viewsByProductPrevious7d.get(k).add(session+":"+dayKey);}});
 dailyViews.forEach(d=>{d.count=d.sessions.size;});
 const maxDailyViews=Math.max(1,...dailyViews.map(d=>d.count));
 const validUses=uses.filter(u=>u.usado_em&&!u.liberado_em);
 let currentPeriodUses=0,previousPeriodUses=0;
 validUses.forEach(u=>{const time=new Date(u.usado_em).getTime();if(!Number.isFinite(time))return;if(time>=periodStart.getTime()&&time<tomorrow.getTime())currentPeriodUses++;else if(time>=previousStart.getTime()&&time<periodStart.getTime())previousPeriodUses++;});
 const ordersByProduct7d=new Map(),ordersByProductPrevious7d=new Map();
 const addProductOrders=(target,use)=>(Array.isArray(use.itens_promocionais)?use.itens_promocionais:[]).forEach(item=>{
  const key=String(item.produto_id);
  if(!target.has(key))target.set(key,new Set());
  target.get(key).add(String(use.pedido_id));
 });
 validUses.forEach(use=>{
  const time=new Date(use.usado_em).getTime();
  if(!Number.isFinite(time))return;
  if(time>=periodStart.getTime()&&time<tomorrow.getTime())addProductOrders(ordersByProduct7d,use);
  else if(time>=previousStart.getTime()&&time<periodStart.getTime())addProductOrders(ordersByProductPrevious7d,use);
 });
 const formatOrderChange=(currentCount,previousCount)=>previousCount===0?(currentCount===0?"Sem variação":"Novos pedidos"):(currentCount-previousCount>0?"+":"")+(currentCount-previousCount)+" ("+(Math.round((currentCount-previousCount)/previousCount*100)>0?"+":"")+Math.round((currentCount-previousCount)/previousCount*100)+"%)";
 const periodLabel=(start,end)=>start.toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})+" a "+new Date(end.getTime()-86400000).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"});
 const periodChange=previousPeriodUses===0?(currentPeriodUses===0?"Sem variação":"Novas utilizações no período"):(Math.round((currentPeriodUses-previousPeriodUses)/previousPeriodUses*100)>0?"+":"")+Math.round((currentPeriodUses-previousPeriodUses)/previousPeriodUses*100)+"%";
 const periodDifference=currentPeriodUses-previousPeriodUses;
 const periodTrend=periodDifference>0?"positive":periodDifference<0?"negative":"neutral";
 const limited=current.filter(p=>Number(p.promocao_limite_unidades)>0);
 const totalLimit=limited.reduce((n,p)=>n+Number(p.promocao_limite_unidades||0),0);
 const totalSoldLimited=limited.reduce((n,p)=>n+Math.min(Number(p.promocao_unidades_vendidas||0),Number(p.promocao_limite_unidades||0)),0);
 const stockRate=totalLimit?Math.round(totalSoldLimited/totalLimit*100):null;
 const noMovement=active.filter(p=>Number(p.promocao_unidades_vendidas||0)===0);
 const formatViewChange=(currentCount,previousCount)=>previousCount===0?(currentCount===0?"Sem variação":"Novas visualizações"):(currentCount-previousCount>0?"+":"")+(currentCount-previousCount)+" ("+(Math.round((currentCount-previousCount)/previousCount*100)>0?"+":"")+Math.round((currentCount-previousCount)/previousCount*100)+"%)";
 const performanceRows=current.map(p=>{const viewCount=viewsByProduct.get(String(p.id))?.size||0,viewCount7d=viewsByProduct7d.get(String(p.id))?.size||0,viewCountPrevious7d=viewsByProductPrevious7d.get(String(p.id))?.size||0,viewChange=formatViewChange(viewCount7d,viewCountPrevious7d),orderCount=ordersByProduct.get(String(p.id))?.size||0,orderCount7d=ordersByProduct7d.get(String(p.id))?.size||0,orderCountPrevious7d=ordersByProductPrevious7d.get(String(p.id))?.size||0,orderChange=formatOrderChange(orderCount7d,orderCountPrevious7d),conversion=viewCount?Math.round(orderCount/viewCount*100):null;const count=Number(p.promocao_unidades_vendidas||0),limit=p.promocao_limite_unidades==null?null:Number(p.promocao_limite_unidades),left=limit===null?null:Math.max(0,limit-count),rate=limit>0?Math.min(100,Math.round(count/limit*100)):null;const movement=state(p)==="scheduled"?"Ainda não começou":count>0?count+" vendida(s)":"Sem vendas";const performanceSignal=orderCount>0?"Já gerou pedidos":viewCount>=10?"Revisar preço, foto ou descrição":"Coletando dados";return '<tr><td><strong>'+esc(p.nome)+'</strong><small>'+labels[state(p)]+'</small></td><td>'+count+'</td><td>'+(left===null?"Sem limite":left)+'</td><td>'+(rate===null?"—":rate+"%")+'</td><td>'+movement+'</td><td>'+viewCount+'</td><td>'+viewCount7d+'</td><td>'+viewCountPrevious7d+'</td><td>'+esc(viewChange)+'</td><td>'+orderCount7d+'</td><td>'+orderCountPrevious7d+'</td><td>'+esc(orderChange)+'</td><td>'+orderCount+'</td><td>'+(conversion===null?'Aguardando dados':conversion+' por 100')+'</td><td><strong>'+performanceSignal+'</strong></td></tr>';}).join("");
 const friendlyPromotionCards=current.filter(p=>["active","scheduled"].includes(state(p))).map(p=>{
  const productViews=viewsByProduct.get(String(p.id))?.size||0;
  const productOrders=ordersByProduct.get(String(p.id))?.size||0;
  const unitsSold=Number(p.promocao_unidades_vendidas||0);
  const remaining=p.promocao_limite_unidades==null?null:Math.max(0,Number(p.promocao_limite_unidades)-unitsSold);
  const promotionState=state(p);
  const guidance=promotionState==="scheduled"?"Sua oferta ainda não começou. Ela ficará disponível na data programada.":productOrders>0?"Boa notícia! Esta oferta já gerou pedidos. Continue acompanhando o estoque.":productViews>=10?"Muitas pessoas viram a oferta, mas ainda não houve pedidos. Vale revisar a foto, a descrição ou o preço.":"Ainda estamos reunindo visualizações. Aguarde mais pessoas conhecerem sua oferta antes de fazer mudanças.";
  return '<article class="promotion-report-card"><div class="promotion-management-card-head"><strong>'+esc(p.nome)+'</strong><span class="promotion-status-badge '+promotionState+'">'+labels[promotionState]+'</span></div><div class="promotion-performance-kpis"><article><small>Unidades vendidas</small><strong>'+unitsSold+'</strong></article><article><small>Vezes que foi vista</small><strong>'+productViews+'</strong></article><article><small>Unidades disponíveis</small><strong>'+(remaining===null?"Sem limite":remaining)+'</strong></article></div><p class="field-help">'+guidance+'</p></article>';
 }).join("");
 const endedPromotionList=ended.length?'<details class="promotion-simple-ended"><summary>Ver '+ended.length+' promoção(ões) encerrada(s) ou esgotada(s)</summary><ul>'+ended.map(p=>'<li><strong>'+esc(p.nome)+'</strong> — '+labels[state(p)]+'</li>').join('')+'</ul></details>':'';
 const simpleOverview='<div class="promotion-simple-overview"><article><small>Encerradas ou esgotadas</small><strong>'+ended.length+'</strong></article><article><small>Precisam de atenção</small><strong>'+alerts.length+'</strong></article></div><p class="field-help">'+(alerts.length?alerts.length+' aviso(s) para conferir na seção “Alertas das promoções”, acima.':'Nenhuma promoção precisa de atenção neste momento.')+'</p>';
 const friendlySummaryHtml='<section class="promotion-report-card" aria-labelledby="promotionSimpleTitle"><span class="eyebrow">RESUMO SIMPLES</span><h4 id="promotionSimpleTitle">Entenda suas promoções</h4><p class="muted">Veja rapidamente como estão suas ofertas e quais precisam de atenção.</p>'+simpleOverview+endedPromotionList+(friendlyPromotionCards||'<p class="muted">Você não tem ofertas ativas ou programadas neste momento.</p>')+'<p class="field-help">“Vezes que foi vista” é uma contagem anônima por sessão e dia; não identifica clientes. Os resultados são atualizados quando o painel carrega ou quando você toca em Atualizar.</p></section>';
 const reportHtml='<section class="promotion-report" aria-labelledby="promotionReportTitle">'+friendlySummaryHtml+'<details class="promotion-advanced-report"><summary>Ver relatório completo e baixar planilha (opcional)</summary><div class="promotion-advanced-report-content"><div class="promotion-report-head"><div><span class="eyebrow">DADOS DETALHADOS</span><h4 id="promotionReportTitle">Relatório completo</h4><p class="muted">Informações adicionais para quem deseja analisar os números ou trabalhar com planilhas.</p></div><button class="btn btn-light" type="button" id="exportPromotionReport">Baixar planilha CSV</button></div><div id="promotionPerformanceSummary" class="promotion-performance-kpis"><article><small>Unidades vendidas</small><strong>'+sold+'</strong></article><article><small>Estoque promocional utilizado</small><strong>'+(stockRate===null?"Sem limite definido":stockRate+"%")+'</strong><span>'+(totalLimit?totalSoldLimited+" de "+totalLimit+" unidades limitadas":"Cadastre limites para acompanhar")+'</span></article><article><small>Ofertas ativas sem vendas</small><strong>'+noMovement.length+'</strong></article><article><small>Ofertas com vendas</small><strong>'+current.filter(p=>Number(p.promocao_unidades_vendidas||0)>0).length+'</strong></article></div><article id="promotionPerformanceTable" class="promotion-report-card promotion-performance-table"><h5>Acompanhamento de cada promoção</h5>'+dataLimitWarningHtml+'<p class="field-help">Os pedidos são contados uma vez por pedido e produto, usando até 300 utilizações promocionais recentes carregadas. O aviso acima aparece automaticamente quando houver mais registros que o limite.</p>'+(performanceRows?'<div class="promotion-performance-table-wrap"><table><thead><tr><th>Promoção</th><th>Vendidas</th><th>Restantes</th><th>Estoque usado</th><th>Movimento</th><th>Visualizações</th><th>Visualizações (7 dias)</th><th>7 dias anteriores</th><th>Variação</th><th>Pedidos (7 dias)</th><th>Pedidos (7 dias anteriores)</th><th>Variação de pedidos</th><th>Pedidos promocionais</th><th>Pedidos por 100 visualizações</th><th>Análise da oferta</th></tr></thead><tbody>'+performanceRows+'</tbody></table></div>':'<p class="muted">Ainda não há promoções cadastradas.</p>')+'</article><article class="promotion-report-card promotion-period-comparison"><h5>Comparação de períodos</h5><p class="field-help">Utilizações promocionais por ciclo (registros de uso), não quantidade de pedidos distintos, comparadas aos 7 dias anteriores.</p><div class="promotion-period-values"><div><small>Últimos 7 dias ('+periodLabel(periodStart,tomorrow)+')</small><strong>'+currentPeriodUses+'</strong></div><div><small>7 dias anteriores ('+periodLabel(previousStart,periodStart)+')</small><strong>'+previousPeriodUses+'</strong></div></div><div class="promotion-period-change '+periodTrend+'"><strong>'+periodChange+'</strong><span>'+(periodDifference>0?'+':'')+periodDifference+' utilização(ões) em relação ao período anterior</span></div><p class="field-help">Considera utilizações registradas sem direito devolvido por cancelamento. A comparação usa até 300 registros recentes carregados.</p><p class="field-help">Análise da oferta: abaixo de 10 visualizações, os dados ainda estão sendo coletados. Com 10 ou mais visualizações e nenhum pedido, revise preço, foto e descrição. A partir de um pedido promocional registrado, a oferta aparece como já gerou pedidos. O indicador não associa pessoas às visualizações.</p></article><div class="promotion-report-grid"><article class="promotion-report-card"><h5>Mais vendidas</h5>'+(topProducts.length?'<div class="promotion-report-bars">'+topProducts.map(p=>{const count=Number(p.promocao_unidades_vendidas||0);return '<div class="promotion-report-bar-row"><div><span>'+esc(p.nome)+'</span><b>'+count+' un.</b></div><div class="promotion-report-track"><i style="width:'+Math.max(0,Math.min(100,count/maxSold*100))+'%"></i></div></div>';}).join("")+'</div>':'<p class="muted">Ainda não há promoções cadastradas.</p>')+'</article><article class="promotion-report-card"><h5>Mais visualizadas</h5>'+(topViewedProducts.length?'<div class="promotion-report-bars">'+topViewedProducts.map(x=>'<div class="promotion-report-bar-row"><div><span>'+esc(x.product.nome)+'</span><b>'+x.count+' visualizaç'+(x.count===1?'ão':'ões')+'</b></div><div class="promotion-report-track"><i style="width:'+Math.max(0,Math.min(100,x.count/maxViews*100))+'%"></i></div></div>').join('')+'</div>':'<p class="muted">Ainda não há visualizações registradas.</p>')+'</article><article class="promotion-report-card"><h5>Utilizações nos últimos 7 dias</h5><div class="promotion-report-days">'+daily.map(d=>'<div class="promotion-report-day"><b>'+d.count+'</b><div class="promotion-report-day-track"><i style="height:'+Math.max(3,d.count/maxDaily*100)+'%"></i></div><small>'+d.label+'</small></div>').join("")+'</div><p class="field-help">Cancelamentos com direito devolvido não entram no gráfico. São exibidos até 300 registros recentes.</p></article><article class="promotion-report-card"><h5>Visualizações das ofertas nos últimos 7 dias</h5><div class="promotion-report-days">'+dailyViews.map(d=>'<div class="promotion-report-day"><b>'+d.count+'</b><div class="promotion-report-day-track"><i style="height:'+Math.max(3,d.count/maxDailyViews*100)+'%"></i></div><small>'+d.label+'</small></div>').join('')+'</div><p class="field-help">Contagem de sessões anônimas por produto e dia, conforme os registros recentes disponíveis. A comparação por produto considera os mesmos registros carregados (até 5.000); se o limite for atingido, os números podem estar incompletos.</p></article></div><p id="promotionExportMessage" class="field-help" role="status">Visualização conta após 1 segundo de cartão visível. Uma sessão anônima por produto/dia. O indicador mostra pedidos promocionais sem direito devolvido por 100 visualizações, não identifica pessoas nem associa cada pedido à sessão que visualizou. Dados anônimos; até 5.000 visualizações recentes.</p></div></details></section>';
 host.insertAdjacentHTML("beforeend",reportHtml);
 const exportMessage=$("promotionExportMessage");
 if(exportMessage)exportMessage.textContent+=" Dados consultados em "+reportSnapshotAt.toLocaleString("pt-BR")+". A exportação revalida o painel antes do download.";
 const exportButton=$("exportPromotionReport");
 if(exportButton)exportButton.addEventListener("click",async()=>{
  if(exportButton.disabled)return;
  exportButton.disabled=true;
  const feedback=$("promotionExportMessage");
  const freshness=await Promise.all([
   db.from("produtos").select("id,nome,ativo,preco,preco_app,promocao_ativa,promocao_tipo,promocao_valor,promocao_inicio,promocao_fim,promocao_limite_unidades,promocao_unidades_vendidas,promocao_ciclo_id").eq("restaurante_id",restaurantId).order("nome"),
   db.from("ligfood_promocao_historico").select("id,produto_nome,evento,promocao_tipo,promocao_valor,promocao_inicio,promocao_fim,promocao_limite_unidades,promocao_unidades_vendidas,registrado_em").eq("restaurante_id",restaurantId).order("registrado_em",{ascending:false}).limit(300),
   db.from("ligfood_promocao_usos").select("id,pedido_id,usado_em,liberado_em,motivo_liberacao,ciclo_id,itens_promocionais").eq("restaurante_id",restaurantId).order("usado_em",{ascending:false}).limit(301),
   db.from("ligfood_promocao_visualizacoes").select("produto_id,sessao_id,visualizado_em,dia_local").eq("restaurante_id",restaurantId).order("visualizado_em",{ascending:false}).limit(5001)
  ]).then(results=>({results})).catch(error=>({error}));
  if(freshness.error||freshness.results.some(result=>result.error)){
   if(feedback)feedback.textContent="Não foi possível confirmar se os dados estão atualizados. Nenhum CSV foi gerado. Tente novamente.";
   console.error("LIGFOOD: falha ao revalidar dados antes do CSV:",freshness.error||freshness.results.find(result=>result.error).error);
   exportButton.disabled=false;return;
  }
  const [freshProducts,freshHistory,freshUses,freshViews]=freshness.results.map(result=>result.data||[]);
  const signature=(items,fields)=>items.map(item=>JSON.stringify(fields.map(field=>item[field]??null))).sort().join("\n");
  const productFields=["id","nome","ativo","preco","preco_app","promocao_ativa","promocao_tipo","promocao_valor","promocao_inicio","promocao_fim","promocao_limite_unidades","promocao_unidades_vendidas","promocao_ciclo_id"];
  const historyFields=["id","produto_nome","evento","promocao_tipo","promocao_valor","promocao_inicio","promocao_fim","promocao_limite_unidades","promocao_unidades_vendidas","registrado_em"];
  const useFields=["id","pedido_id","usado_em","liberado_em","motivo_liberacao","ciclo_id","itens_promocionais"];
  const viewFields=["produto_id","sessao_id","visualizado_em","dia_local"];
  const dataIsCurrent=signature(products,productFields)===signature(freshProducts,productFields)&&signature(history,historyFields)===signature(freshHistory,historyFields)&&signature(usesLoaded,useFields)===signature(freshUses,useFields)&&signature(viewsLoaded,viewFields)===signature(freshViews,viewFields);
  if(!dataIsCurrent){
   if(feedback)feedback.textContent="Exportação bloqueada: os dados mudaram desde a última atualização do painel. Toque em Atualizar dados e gere o CSV novamente.";
   exportButton.disabled=false;return;
  }
  const safe=value=>{let v=String(value??"");if(/^[\u0000-\u0020]*[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
  const rows=[["RELATORIO DE PROMOCOES LIGFOOD"],["Gerado em",new Date().toLocaleString("pt-BR")],["Dados consultados em",reportSnapshotAt.toLocaleString("pt-BR")],[],["COMPARACAO DE PERIODOS (UTILIZACOES PROMOCIONAIS)"],["Periodo atual",periodLabel(periodStart,tomorrow),currentPeriodUses],["Periodo anterior",periodLabel(previousStart,periodStart),previousPeriodUses],["Variacao",periodChange,periodDifference],["Observacao","A comparacao conta registros de utilizacao por ciclo, nao pedidos distintos. Os indicadores usam ate 300 utilizacoes e 5000 visualizacoes recentes. Os limites foram ultrapassados nesta exportacao? Utilizacoes: "+(usesLimitReached?"SIM":"NAO")+" ("+usesLoaded.length+" registros verificados); visualizacoes: "+(viewsLimitReached?"SIM":"NAO")+" ("+viewsLoaded.length+" registros verificados). Se ultrapassados, os indicadores podem estar incompletos. Cancelamentos com direito devolvido sao excluidos dos indicadores de pedidos."],[],["PROMOCOES CADASTRADAS"],["Produto","Status","Desconto","Preco fisico","Preco no app","Inicio","Fim","Unidades vendidas","Limite de unidades","Ciclo"]];
  current.forEach(p=>rows.push([p.nome,labels[state(p)],discount(p),p.preco,p.preco_app,p.promocao_inicio,p.promocao_fim,Number(p.promocao_unidades_vendidas||0),p.promocao_limite_unidades??"Sem limite",p.promocao_ciclo_id]));
  rows.push([],["HISTORICO DE ALTERACOES (ate 300 mais recentes)"],["Produto","Evento","Registrado em","Tipo","Valor","Inicio","Fim","Vendidas","Limite"]);
  history.forEach(x=>rows.push([x.produto_nome,x.evento,x.registrado_em,x.promocao_tipo,x.promocao_valor,x.promocao_inicio,x.promocao_fim,x.promocao_unidades_vendidas,x.promocao_limite_unidades]));
  rows.push([],["DESEMPENHO POR PRODUTO"],["Produto","Vendidas","Restantes","Estoque usado","Movimento","Visualizacoes (sessao/produto/dia)","Visualizacoes nos ultimos 7 dias","Visualizacoes nos 7 dias anteriores","Variacao de visualizacoes","Pedidos nos ultimos 7 dias","Pedidos nos 7 dias anteriores","Variacao de pedidos","Pedidos promocionais","Pedidos por 100 visualizacoes","Analise da oferta"]);current.forEach(p=>{const v=viewsByProduct.get(String(p.id))?.size||0,v7=viewsByProduct7d.get(String(p.id))?.size||0,vPrevious=viewsByProductPrevious7d.get(String(p.id))?.size||0,o=ordersByProduct.get(String(p.id))?.size||0,o7=ordersByProduct7d.get(String(p.id))?.size||0,oPrevious=ordersByProductPrevious7d.get(String(p.id))?.size||0,count=Number(p.promocao_unidades_vendidas||0),limit=p.promocao_limite_unidades==null?null:Number(p.promocao_limite_unidades),left=limit===null?null:Math.max(0,limit-count),rate=limit>0?Math.min(100,Math.round(count/limit*100)):null,movement=state(p)==="scheduled"?"Ainda nao comecou":count>0?count+" vendida(s)":"Sem vendas",signal=o>0?"Ja gerou pedidos":v>=10?"Revisar preco, foto ou descricao":"Coletando dados";rows.push([p.nome,count,left===null?"Sem limite":left,rate===null?"—":rate+"%",movement,v,v7,vPrevious,formatViewChange(v7,vPrevious),o7,oPrevious,formatOrderChange(o7,oPrevious),o,v?Math.round(o/v*100)+" por 100":"Aguardando dados",signal]);});
  rows.push([],["UTILIZACOES (ate 300 mais recentes; comparacao por ciclo)"],["Pedido","Ciclo","Usado em","Direito devolvido em","Motivo da devolucao"]);
  uses.forEach(x=>rows.push([x.pedido_id,x.ciclo_id,x.usado_em,x.liberado_em,x.motivo_liberacao]));
  rows.push([],["VISUALIZACOES ANONIMAS (ate 5000 mais recentes)"],["Produto ID","Sessao","Visualizado em","Dia local"]);views.forEach(x=>rows.push([x.produto_id,x.sessao_id,x.visualizado_em,x.dia_local]));
  const performanceSectionIndex=rows.findIndex(row=>row[0]==="DESEMPENHO POR PRODUTO");
  const usesSectionIndex=rows.findIndex(row=>row[0]==="UTILIZACOES (ate 300 mais recentes; comparacao por ciclo)");
  const viewsSectionIndex=rows.findIndex(row=>row[0]==="VISUALIZACOES ANONIMAS (ate 5000 mais recentes)");
  const csvPerformanceRows=performanceSectionIndex>=0&&usesSectionIndex>performanceSectionIndex?rows.slice(performanceSectionIndex+2,usesSectionIndex).filter(row=>row.length):[];
  const csvHistoryIndex=rows.findIndex(row=>row[0]==="HISTORICO DE ALTERACOES (ate 300 mais recentes)");
  const csvHistoryRows=csvHistoryIndex>=0&&performanceSectionIndex>csvHistoryIndex?rows.slice(csvHistoryIndex+2,performanceSectionIndex).filter(row=>row.length):[];
  const csvUseRows=usesSectionIndex>=0&&viewsSectionIndex>usesSectionIndex?rows.slice(usesSectionIndex+2,viewsSectionIndex).filter(row=>row.length):[];
  const csvViewRows=viewsSectionIndex>=0?rows.slice(viewsSectionIndex+2).filter(row=>row.length):[];
  const sameNumber=(value,expected)=>Number(value)===Number(expected);
  const performanceRowsMatch=csvPerformanceRows.length===current.length&&csvPerformanceRows.every((row,index)=>{
   const p=current[index],key=String(p.id),expected=[Number(p.promocao_unidades_vendidas||0),viewsByProduct.get(key)?.size||0,viewsByProduct7d.get(key)?.size||0,viewsByProductPrevious7d.get(key)?.size||0,ordersByProduct7d.get(key)?.size||0,ordersByProductPrevious7d.get(key)?.size||0,ordersByProduct.get(key)?.size||0];
   return [1,5,6,7,9,10,12].every((column,metricIndex)=>sameNumber(row[column],expected[metricIndex]));
  });
  const csvSoldTotal=csvPerformanceRows.reduce((total,row)=>total+Number(row[1]||0),0);
  const auditChecks=[
   {name:"produtos e indicadores por produto",ok:performanceRowsMatch},
   {name:"total de unidades vendidas",ok:sameNumber(csvSoldTotal,sold)},
   {name:"histórico",ok:csvHistoryRows.length===history.length},
   {name:"utilizações",ok:csvUseRows.length===uses.length},
   {name:"visualizações",ok:csvViewRows.length===views.length}
  ];
  const auditOk=auditChecks.every(check=>check.ok);
  const auditFeedback=$("promotionExportMessage");
  if(!auditOk){
   const failed=auditChecks.filter(check=>!check.ok).map(check=>check.name).join(", ");
   if(auditFeedback)auditFeedback.textContent="Conferência interrompida: foram encontradas divergências em "+failed+". Atualize os dados antes de exportar.";
   console.error("LIGFOOD: conferência do CSV encontrou divergências.",auditChecks);
   exportButton.disabled=false;return;
  }
  rows.push([],["CONFERENCIA AUTOMATICA","OK","Painel e CSV conferidos antes da exportação."],["Registros conferidos","Produtos",csvPerformanceRows.length,"Histórico",csvHistoryRows.length,"Utilizações",csvUseRows.length,"Visualizações",csvViewRows.length],["Totais conferidos","Unidades vendidas",csvSoldTotal,"Limites ultrapassados","Utilizações: "+(usesLimitReached?"SIM":"NAO")+"; visualizações: "+(viewsLimitReached?"SIM":"NAO")]);
  if(auditFeedback)auditFeedback.textContent="Conferência OK: painel e CSV estão consistentes. Preparando o download.";
  const csv="\uFEFF"+rows.map(row=>row.map(safe).join(";")).join("\r\n");
  const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});
  const url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download="ligfood-relatorio-promocoes-"+new Date().toISOString().slice(0,10)+".csv";
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  if(feedback)feedback.textContent="Conferência OK · dados revalidados · relatório baixado. Confira a pasta de downloads do aparelho.";
  exportButton.disabled=false;
 });

 host.querySelectorAll("[data-promotion-alert-product]").forEach(button=>button.addEventListener("click",()=>{
  const card=document.querySelector('[data-product-card="'+CSS.escape(String(button.dataset.promotionAlertProduct))+'"]');
  if(!card)return;
  const category=card.closest("details");if(category)category.open=true;
  card.scrollIntoView({behavior:"smooth",block:"center"});
  card.querySelector("[data-edit-product]")?.click();
 }));
 const filter=$("promotionManagementFilter");if(filter){filter.value=promotionManagementFilter;filter.addEventListener("change",()=>{promotionManagementFilter=filter.value;loadPromotionManagement();});}
 host.querySelector("[data-promotion-refresh]")?.addEventListener("click",loadPromotionManagement);
 host.querySelectorAll("[data-end-promotion]").forEach(button=>button.addEventListener("click",async()=>{const p=products.find(x=>String(x.id)===button.dataset.endPromotion);if(!p)return;if(!confirm('Encerrar a promoção de "'+p.nome+'"? O histórico e as unidades vendidas serão preservados.'))return;button.disabled=true;button.textContent="Encerrando…";const {error}=await db.from("produtos").update({promocao_ativa:false}).eq("id",p.id).eq("restaurante_id",restaurantId);if(error){alert("Não foi possível encerrar: "+error.message);button.disabled=false;button.textContent="Encerrar promoção";return;}await loadProducts();}));
}

/* Gerenciador de complementos por produto */
let complementsProduct=null;
const complementsModal=$("complementsModal");
const deleteComplementModal=$("deleteComplementModal");
let pendingDeleteComplement=null;
function closeDeleteComplement(){deleteComplementModal?.classList.add("hidden");pendingDeleteComplement=null;$("deleteComplementError")?.classList.add("hidden");}
function openDeleteComplement(id,name,groupId){pendingDeleteComplement={id:Number(id),groupId:Number(groupId),name:String(name||"")};$("deleteComplementName").textContent=pendingDeleteComplement.name;deleteComplementModal?.classList.remove("hidden");}
$("cancelDeleteComplement")?.addEventListener("click",closeDeleteComplement);
deleteComplementModal?.addEventListener("click",e=>{if(e.target===deleteComplementModal)closeDeleteComplement();});
$("confirmDeleteComplement")?.addEventListener("click",async()=>{
 if(!pendingDeleteComplement)return;
 const target={...pendingDeleteComplement},button=$("confirmDeleteComplement");
 button.disabled=true;button.textContent="Excluindo…";
 try{
  const {error}=await db.from("ligfood_opcoes_produto").delete().eq("id",target.id).eq("grupo_id",target.groupId);
  if(error)throw error;
  closeDeleteComplement();
  await renderComplementsKeepingPosition();
  const feedback=$("complementsFeedback");
  if(feedback){feedback.textContent='Opção "'+target.name+'" excluída com sucesso.';feedback.style.color="#116b3b";}
 }catch(error){
  const message=$("deleteComplementError");
  if(message){message.textContent="Não foi possível excluir a opção: "+(error?.message||"erro inesperado.");message.classList.remove("hidden");}
 }finally{button.disabled=false;button.textContent="Sim, excluir opção";}
});

function closeComplements(){complementsModal?.classList.add("hidden");complementsProduct=null;}
$("complementsClose")?.addEventListener("click",closeComplements);
complementsModal?.addEventListener("click",e=>{if(e.target===complementsModal)closeComplements();});
async function openComplements(productId){
 const card=$('[data-product-card="'+CSS.escape(String(productId))+'"]');
 const productName=card?.querySelector(".product-card-title span")?.textContent||"Produto";
 complementsProduct={id:Number(productId),name:productName};
 $("complementsProductName").textContent=productName;
 $("complementsContent").innerHTML='<p class="muted">Carregando grupos e opções…</p>';
 complementsModal.classList.remove("hidden");
 await renderComplementsKeepingPosition();
}
/* Captura global do botão para garantir abertura da janela em dispositivos móveis */
document.addEventListener("click",async function(e){
 const manageButton=e.target.closest("[data-manage-complements]");
 if(!manageButton)return;
 e.preventDefault();
 e.stopPropagation();
 try{
  await openComplements(manageButton.dataset.manageComplements);
 }catch(error){
  if(complementsModal)complementsModal.classList.remove("hidden");
  const content=$("complementsContent");
  if(content)content.innerHTML='<p class="message">Não foi possível abrir os complementos: '+esc(error?.message||"erro inesperado")+'</p>';
 }
},true);


// Reduz imagens de complementos no aparelho do parceiro antes do envio.
// Mantém o lado do cliente leve: miniaturas WebP de até 480 px.
async function compressComplementImage(file){
 if(!file)return null;
 if(!window.createImageBitmap)return file;
 let bitmap;
 try{bitmap=await createImageBitmap(file);}catch(_){return file;}
 try{
  const scale=Math.min(1,480/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext("2d",{alpha:false});
  if(!context)return file;
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const output=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",0.74));
  if(output&&output.type==="image/webp")return new File([output],"complemento.webp",{type:"image/webp",lastModified:Date.now()});
  const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.78));
  return jpeg?new File([jpeg],"complemento.jpg",{type:"image/jpeg",lastModified:Date.now()}):file;
 }finally{bitmap.close?.();}
}
async function uploadComplementImage(file){
 if(!file)return null;
 if(file.size>5*1024*1024)throw new Error("A foto deve ter no máximo 5 MB antes da compressão.");
 if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("Use uma foto JPG, PNG ou WEBP.");
 const optimized=await compressComplementImage(file);
 const ext=optimized.type==="image/webp"?"webp":optimized.type==="image/png"?"png":"jpg";
 const path=restaurantId+"/"+crypto.randomUUID()+"."+ext;
 const {error}=await db.storage.from("ligfood-produtos-parceiros").upload(path,optimized,{contentType:optimized.type,upsert:false});
 if(error)throw error;
 return db.storage.from("ligfood-produtos-parceiros").getPublicUrl(path).data.publicUrl;
}

async function renderComplements(){
 if(!complementsProduct)return;
 const productId=complementsProduct.id;
 const {data:groups,error}=await db.from("ligfood_grupos_opcoes_produto").select("id,restaurante_id,titulo,tipo,minimo_escolhas,maximo_escolhas,disponibilidade_texto,ativo,ordem").eq("restaurante_id",restaurantId).order("ordem").order("id");
 if(error){$("complementsContent").innerHTML='<p class="message">Não foi possível carregar a biblioteca de complementos: '+esc(error.message)+'</p>';return;}
 const {data:links, error:linksError}=await db.from("ligfood_produtos_grupos_complementos").select("grupo_id").eq("produto_id",productId).eq("restaurante_id",restaurantId);
 if(linksError){$("complementsContent").innerHTML='<p class="message">Não foi possível carregar os vínculos: '+esc(linksError.message)+'</p>';return;}
 const linkedIds=new Set((links||[]).map(x=>String(x.grupo_id)));
 const ids=(groups||[]).map(g=>g.id);let options=[];
 if(ids.length){const result=await db.from("ligfood_opcoes_produto").select("id,grupo_id,nome,preco_fisico,preco_app,imagem_url,max_quantidade,ativo,ordem").in("grupo_id",ids).order("ordem").order("id");if(result.error){$("complementsContent").innerHTML='<p class="message">Não foi possível carregar as opções: '+esc(result.error.message)+'</p>';return;}options=result.data||[];}
 const typeName={obrigatorio:"Obrigatório",gratis:"Opcional",pago:"Opcional"};
 const groupCards=(groups||[]).map(g=>{
  const items=options.filter(o=>String(o.grupo_id)===String(g.id));
  const linked=linkedIds.has(String(g.id));
  return '<details class="complement-group-card complement-accordion '+(!g.ativo?'complement-inactive':'')+'" data-complement-group="'+g.id+'"><summary class="complement-accordion-summary"><div><h3>'+esc(g.titulo)+' '+(!g.ativo?'<small>(inativo)</small>':'')+'</h3><div class="complement-group-meta">'+(typeName[g.tipo]||g.tipo)+' · Mínimo: '+g.minimo_escolhas+' · Máximo: '+(g.maximo_escolhas==null?'Sem limite':g.maximo_escolhas)+(g.disponibilidade_texto?' · '+esc(g.disponibilidade_texto):'')+'</div></div><span class="complement-accordion-indicator" aria-hidden="true"></span></summary><div class="complement-accordion-body"><div class="complement-group-actions">'+(linked?'<span class="complement-linked-status"><strong>Grupo já adicionado</strong><small>Já faz parte deste produto</small></span><button type="button" class="btn btn-light" data-link-complement-group="'+g.id+'" data-linked="true">Remover vínculo</button>':'<button type="button" class="btn btn-light" data-link-complement-group="'+g.id+'" data-linked="false">Vincular a este produto</button>')+'<button type="button" class="btn btn-light" data-edit-complement-group="'+g.id+'">Editar</button><button type="button" class="btn btn-light" data-toggle-complement-group="'+g.id+'" data-active="'+g.ativo+'">'+(g.ativo?'Desativar':'Ativar')+'</button></div><div class="complement-options">'+(items.length?items.map(o=>'<div class="complement-option '+(!o.ativo?'complement-inactive':'')+'" data-complement-option="'+o.id+'">'+(o.imagem_url?'<img src="'+esc(o.imagem_url)+'" alt="" loading="lazy" decoding="async" width="48" height="48" style="width:48px;height:48px;object-fit:cover;border-radius:8px;flex:0 0 48px">':'')+'<div class="complement-option-info"><strong>'+esc(o.nome)+(o.ativo?'':' (inativa)')+'</strong><small>Preço cadastrado: '+money(o.preco_fisico)+' cada · Máximo por pedido: '+Number(o.max_quantidade||1)+'</small></div><div class="complement-option-actions"><button type="button" class="btn btn-light" data-edit-complement-option="'+o.id+'">Editar</button><button type="button" class="btn btn-light" data-toggle-complement-option="'+o.id+'" data-active="'+o.ativo+'">'+(o.ativo?'Desativar':'Ativar')+'</button><button type="button" class="btn btn-light complement-delete-option" data-delete-complement-option="'+o.id+'" data-option-name="'+esc(o.nome)+'">Excluir</button></div></div>').join(''):'<p class="muted">Nenhuma opção cadastrada neste grupo.</p>')+'</div><form class="complements-add-option" data-add-complement-option="'+g.id+'"><label class="wide">Nome da opção<input name="nome" required maxlength="120" placeholder="Ex.: Bacon extra"></label><label>Preço físico (R$)<input name="preco_fisico" type="number" min="0" step="0.01" value="0.00" required inputmode="decimal"></label><label>Máximo por pedido<input name="max_quantidade" type="number" min="1" max="99" step="1" value="1" required inputmode="numeric"><small class="muted">Quantas unidades o cliente pode pedir desta opção.</small></label><label class="wide">Foto da opção (opcional)<input name="imagem" type="file" accept="image/jpeg,image/png,image/webp"><small class="muted">A foto será reduzida automaticamente para carregar mais rápido.</small></label><div class="wide"><small class="muted">O aplicativo acrescenta automaticamente 30% ao preço físico. '+'O preço é definido individualmente em cada opção. Use R$ 0,00 para uma opção gratuita.'+'</small></div><button class="btn btn-primary" type="submit">Adicionar opção</button><p class="message wide" role="status"></p></form></div></details>';
 }).join("");
 $("complementsContent").innerHTML='<p id="complementsFeedback" class="message wide" role="status" aria-live="polite"></p><form id="complementsGroupForm" class="complements-create-group"><h3>Criar novo grupo de escolhas</h3><label class="wide">Nome do grupo<input name="titulo" required maxlength="100" placeholder="Ex.: Escolha o tamanho"></label><label>Tipo do grupo<select name="tipo"><option value="pago" selected>Opcional</option><option value="obrigatorio">Obrigatório</option></select></label><label>Mínimo de escolhas<input name="minimo_escolhas" type="number" min="0" step="1" value="0" required></label><label>Máximo de escolhas<input name="maximo_escolhas" type="number" min="0" step="1" placeholder="Sem limite"></label><label class="wide">Orientação ao cliente (opcional)<input name="disponibilidade_texto" maxlength="160" placeholder="Ex.: Escolha apenas um tamanho"></label><button class="btn btn-primary" type="submit">Criar grupo</button><p id="complementsGroupMessage" class="message wide" role="status"></p></form><div class="complements-note">O banco calcula automaticamente: preço físico + 30% no aplicativo. O restaurante recebe o preço físico; a diferença é a reserva LIGFOOD.</div><h3>Grupos cadastrados</h3>'+(groupCards||'<p class="muted">Ainda não há grupos de complementos para este produto.</p>');
}


/* Atualiza os complementos sem deslocar a posição de leitura do parceiro */
async function renderComplementsKeepingPosition(){
 const savedX=window.scrollX,savedY=window.scrollY;
 const openGroups=new Set(Array.from($("complementsContent")?.querySelectorAll("details[data-complement-group][open]")||[]).map(el=>String(el.dataset.complementGroup)));
 await renderComplements();
 $("complementsContent")?.querySelectorAll("details[data-complement-group]").forEach(el=>{el.open=openGroups.has(String(el.dataset.complementGroup));});
 window.scrollTo(savedX,savedY);
}

/* Mantém o mínimo coerente com o tipo escolhido, tanto ao criar quanto ao editar */
$("complementsContent")?.addEventListener("change",e=>{
 if(e.target.name!=="tipo")return;
 const form=e.target.closest("form");
 const minimum=form?.elements.namedItem("minimo_escolhas");
 if(!minimum)return;
 if(e.target.value==="obrigatorio"){minimum.min="1";if(Number(minimum.value)<1)minimum.value="1";}
 else {minimum.min="0";minimum.value="0";}
});
/* Salvamento delegado no documento em fase de captura para não perder o envio do modal */
document.addEventListener("submit",async e=>{
 const eg=e.target.closest("[data-edit-complement-group-form]");
 if(eg){e.preventDefault();e.stopPropagation();const d=new FormData(eg),title=String(d.get("titulo")||"").trim(),type=String(d.get("tipo")||""),min=Number(d.get("minimo_escolhas")),mt=String(d.get("maximo_escolhas")||"").trim(),max=mt===""?null:Number(mt),id=Number(eg.dataset.editComplementGroupForm),msg=eg.querySelector(".message"),btn=eg.querySelector('button[type="submit"]');const show=(t,b=false)=>{msg.textContent=t;msg.style.color=b?"#b42318":"#116b3b";};if(!title||!["obrigatorio","gratis","pago"].includes(type)||!Number.isInteger(min)||min<0||(type==="obrigatorio"&&min<1)||(max!==null&&(!Number.isInteger(max)||max<min))){show("Confira o nome, o tipo e os limites. Grupo obrigatório precisa de mínimo 1; o máximo deve ser igual ou maior que o mínimo.",true);return;}btn.disabled=true;btn.textContent="Salvando…";show("Salvando alterações do grupo…");try{const {error}=await db.from("ligfood_grupos_opcoes_produto").update({titulo:title,tipo,minimo_escolhas:min,maximo_escolhas:max,disponibilidade_texto:String(d.get("disponibilidade_texto")||"").trim()||null}).eq("id",id).eq("restaurante_id",restaurantId);if(error)throw error;await renderComplementsKeepingPosition();const f=$("complementsFeedback");if(f){f.textContent="Grupo atualizado com sucesso.";f.style.color="#116b3b";}}catch(error){show("Não foi possível salvar o grupo: "+(error?.message||"erro inesperado."),true);btn.disabled=false;btn.textContent="Salvar alterações";}return;}
 const eo=e.target.closest("[data-edit-complement-option-form]");
 if(eo){e.preventDefault();e.stopPropagation();const d=new FormData(eo),name=String(d.get("nome")||"").trim(),physical=Number(String(d.get("preco_fisico")||"").replace(",", ".")),photo=d.get("imagem"),id=Number(eo.dataset.editComplementOptionForm),gid=Number(eo.closest("[data-complement-group]")?.dataset.complementGroup||0),msg=eo.querySelector(".message"),btn=eo.querySelector('button[type="submit"]');const show=(t,b=false)=>{msg.textContent=t;msg.style.color=b?"#b42318":"#116b3b";};if(!name||!Number.isFinite(physical)||physical<0){show("Informe um nome e um preço físico válido.",true);return;}if(!Number.isInteger(maxQuantity)||maxQuantity<1||maxQuantity>99){show("Defina um máximo entre 1 e 99 unidades.",true);return;}btn.disabled=true;btn.textContent="Salvando…";show("Salvando alterações da opção…");try{const {data:g,error:ge}=await db.from("ligfood_grupos_opcoes_produto").select("tipo").eq("id",gid).eq("restaurante_id",restaurantId).maybeSingle();if(ge||!g)throw ge||new Error("Grupo não encontrado.");const maxQuantity=Number(String(d.get("max_quantidade")||"1").trim());if(!Number.isInteger(maxQuantity)||maxQuantity<1||maxQuantity>99){show("Defina um máximo entre 1 e 99 unidades.",true);return;}const changes={nome:name,preco_fisico:physical,max_quantidade:maxQuantity};if(photo instanceof File&&photo.size){changes.imagem_url=await uploadComplementImage(photo);}const {error}=await db.from("ligfood_opcoes_produto").update(changes).eq("id",id).eq("grupo_id",gid);if(error)throw error;await renderComplementsKeepingPosition();const f=$("complementsFeedback");if(f){f.textContent="Opção atualizada com sucesso. O preço do aplicativo considera os 30% automaticamente.";f.style.color="#116b3b";}}catch(error){show("Não foi possível salvar a opção: "+(error?.message||"erro inesperado."),true);btn.disabled=false;btn.textContent="Salvar alterações";}return;}
 const groupForm=e.target.closest("#complementsGroupForm");
 if(groupForm){
  e.preventDefault();e.stopPropagation();
  const message=$("complementsFeedback")||$("complementsGroupMessage");
  const button=groupForm.querySelector('button[type="submit"]');
  const d=new FormData(groupForm);
  const title=String(d.get("titulo")||"").trim();
  const type=String(d.get("tipo")||"obrigatorio");
  const min=Number(d.get("minimo_escolhas"));
  const maxText=String(d.get("maximo_escolhas")||"").trim();
  const max=maxText===""?null:Number(maxText);
  const productId=Number(complementsProduct?.id);
  const show=(text,error=false)=>{if(message){message.textContent=text;message.style.color=error?"#b42318":"#116b3b";}};
  if(!complementsProduct||!Number.isInteger(productId)||productId<=0){show("Não foi possível identificar o produto. Feche e abra os complementos novamente.",true);return;}
  if(!title||!["obrigatorio","gratis","pago"].includes(type)||!Number.isInteger(min)||min<0||(max!==null&&(!Number.isInteger(max)||max<0||max<min))||(type==="obrigatorio"&&min<1)){show("Confira o nome e os limites. Grupo obrigatório precisa ter mínimo de 1 escolha; o máximo deve ser igual ou maior que o mínimo.",true);return;}
  button.disabled=true;button.textContent="Salvando grupo…";show("Salvando grupo de escolhas…");
  try{
   const {data,error}=await db.from("ligfood_grupos_opcoes_produto").insert({produto_id:null,restaurante_id:restaurantId,titulo:title,tipo:type,minimo_escolhas:min,maximo_escolhas:max,disponibilidade_texto:String(d.get("disponibilidade_texto")||"").trim()||null,ativo:true,ordem:0}).select("id").single();
   if(error)throw error;
   await renderComplementsKeepingPosition();
   const feedback=$("complementsFeedback");
   if(feedback){feedback.textContent="Grupo criado com sucesso! Agora cadastre as opções e seus preços físicos.";feedback.style.color="#116b3b";}
  }catch(error){
   console.error("Erro ao criar grupo de complementos:",error);
   show("Não foi possível criar o grupo: "+(error?.message||"erro inesperado. Confira sua conexão e tente novamente."),true);
  }finally{
   if(button.isConnected){button.disabled=false;button.textContent="Criar grupo";}
  }
  return;
 }
 const optionForm=e.target.closest("[data-add-complement-option]");
 if(optionForm){
  e.preventDefault();e.stopPropagation();
  const d=new FormData(optionForm),name=String(d.get("nome")||"").trim(),physical=Number(String(d.get("preco_fisico")||"").replace(",",".")),maxQuantity=Number(String(d.get("max_quantidade")||"1").trim()),photo=d.get("imagem");
  const groupId=Number(optionForm.dataset.addComplementOption),status=optionForm.querySelector(".message"),button=optionForm.querySelector('button[type="submit"]');
  const show=(text,error=false)=>{status.textContent=text;status.style.color=error?"#b42318":"#116b3b";};
  if(!name||!Number.isFinite(physical)||physical<0){show("Informe um nome e um preço físico válido.",true);return;}
  button.disabled=true;button.textContent="Salvando opção…";show("Salvando opção…");
  try{
   const {data:group,error:groupError}=await db.from("ligfood_grupos_opcoes_produto").select("tipo").eq("id",groupId).eq("restaurante_id",restaurantId).maybeSingle();
   if(groupError||!group)throw groupError||new Error("Grupo não encontrado para este produto.");
   
   const imageUrl=photo instanceof File&&photo.size?await uploadComplementImage(photo):null;const {error}=await db.from("ligfood_opcoes_produto").insert({grupo_id:groupId,nome:name,preco_fisico:physical,max_quantidade:maxQuantity,imagem_url:imageUrl,ativo:true,ordem:0});
   if(error)throw error;
   await renderComplementsKeepingPosition();
   const feedback=$("complementsFeedback");
   if(feedback){feedback.textContent="Opção adicionada. O preço do aplicativo foi calculado automaticamente.";feedback.style.color="#116b3b";}
  }catch(error){
   console.error("Erro ao adicionar opção de complemento:",error);
   show("Não foi possível adicionar: "+(error?.message||"erro inesperado."),true);
  }finally{
   if(button.isConnected){button.disabled=false;button.textContent="Adicionar opção";}
  }
 }
},true);
$("complementsContent")?.addEventListener("click",async e=>{
 const deleteOption=e.target.closest("[data-delete-complement-option]");
 if(deleteOption){const row=deleteOption.closest("[data-complement-group]");openDeleteComplement(deleteOption.dataset.deleteComplementOption,deleteOption.dataset.optionName,row?.dataset.complementGroup);return;}
 const linkGroup=e.target.closest("[data-link-complement-group]");
 if(linkGroup){
  const groupId=Number(linkGroup.dataset.linkComplementGroup),linked=linkGroup.dataset.linked==="true";
  linkGroup.disabled=true;
  try{
   let result;
   if(linked){
    result=await db.from("ligfood_produtos_grupos_complementos").delete().eq("produto_id",complementsProduct.id).eq("grupo_id",groupId).eq("restaurante_id",restaurantId);
   }else{
    result=await db.from("ligfood_produtos_grupos_complementos").insert({produto_id:complementsProduct.id,grupo_id:groupId,restaurante_id:restaurantId});
   }
   if(result.error)throw result.error;
   await renderComplementsKeepingPosition();
  }catch(error){linkGroup.disabled=false;alert("Não foi possível alterar o vínculo: "+(error.message||"erro inesperado."));}
  return;
 }
 const cancelEdit=e.target.closest("[data-cancel-complement-edit]");if(cancelEdit){cancelEdit.closest(".complement-edit-form")?.remove();return;}
 const editGroup=e.target.closest("[data-edit-complement-group]");
 if(editGroup){const id=Number(editGroup.dataset.editComplementGroup),card=editGroup.closest("[data-complement-group]");card?.querySelector(".complement-edit-form")?.remove();const {data:g,error}=await db.from("ligfood_grupos_opcoes_produto").select("*").eq("id",id).eq("restaurante_id",restaurantId).maybeSingle();if(error||!g){const f=$("complementsFeedback");if(f)f.textContent="Não foi possível abrir o grupo: "+(error?.message||"grupo não encontrado.");return;}const form=document.createElement("form");form.className="complement-edit-form";form.dataset.editComplementGroupForm=String(id);form.innerHTML='<h4>Editar grupo de escolhas</h4><label class="wide">Nome do grupo<input name="titulo" required maxlength="100" value="'+esc(g.titulo)+'"></label><fieldset class="complement-type-choice wide"><legend>Quando o cliente deve escolher?</legend><div class="complement-type-options"><label><input type="radio" name="tipo" value="pago" '+(g.tipo!=="obrigatorio"?"checked":"")+'> <span>Opcional</span></label><label><input type="radio" name="tipo" value="obrigatorio" '+(g.tipo==="obrigatorio"?"checked":"")+'> <span>Obrigatório</span></label></div></fieldset><label>Mínimo de escolhas<input name="minimo_escolhas" type="number" min="'+(g.tipo==="obrigatorio"?"1":"0")+'" step="1" required value="'+esc(g.minimo_escolhas)+'"></label><label>Máximo de escolhas<input name="maximo_escolhas" type="number" min="0" step="1" placeholder="Sem limite" value="'+(g.maximo_escolhas==null?"":esc(g.maximo_escolhas))+'"></label><label class="wide">Orientação ao cliente<input name="disponibilidade_texto" maxlength="160" value="'+esc(g.disponibilidade_texto||"")+'" placeholder="Ex.: Escolha apenas um tamanho"></label><div class="complement-edit-actions"><button class="btn btn-primary" type="submit">Salvar alterações</button><button class="btn btn-light" type="button" data-cancel-complement-edit>Cancelar</button></div><p class="message wide" role="status" aria-live="polite"></p>';card?.appendChild(form);form.querySelector('input[name="titulo"]')?.focus();return;}
 const editOption=e.target.closest("[data-edit-complement-option]");
 if(editOption){const id=Number(editOption.dataset.editComplementOption),row=editOption.closest("[data-complement-option]");row?.querySelector(".complement-edit-form")?.remove();const {data:o,error}=await db.from("ligfood_opcoes_produto").select("id,grupo_id,nome,preco_fisico,imagem_url,max_quantidade").eq("id",id).maybeSingle();if(error||!o){const f=$("complementsFeedback");if(f)f.textContent="Não foi possível abrir a opção: "+(error?.message||"opção não encontrada.");return;}const form=document.createElement("form");form.className="complement-edit-form complement-option-edit-form";form.dataset.editComplementOptionForm=String(id);form.innerHTML='<h4>Editar opção</h4>'+(o.imagem_url?'<img src="'+esc(o.imagem_url)+'" alt="Foto atual da opção" loading="lazy" decoding="async" width="64" height="64" style="width:64px;height:64px;object-fit:cover;border-radius:10px">':'')+'<label class="wide">Nome da opção<input name="nome" required maxlength="120" value="'+esc(o.nome)+'"></label><label>Preço físico (R$)<input name="preco_fisico" type="number" min="0" step="0.01" required inputmode="decimal" value="'+esc(o.preco_fisico)+'"></label><label>Máximo por pedido<input name="max_quantidade" type="number" min="1" max="99" step="1" required inputmode="numeric" value="'+esc(o.max_quantidade||1)+'"><small class="muted">Quantidade máxima desta opção por unidade do produto.</small></label><label class="wide">Trocar foto (opcional)<input name="imagem" type="file" accept="image/jpeg,image/png,image/webp"><small class="muted">Se não escolher outra, a foto atual será mantida. A nova foto será otimizada automaticamente.</small></label><small class="muted wide">O aplicativo acrescenta automaticamente 30% ao preço físico.</small><div class="complement-edit-actions"><button class="btn btn-primary" type="submit">Salvar alterações</button><button class="btn btn-light" type="button" data-cancel-complement-edit>Cancelar</button></div><p class="message wide" role="status" aria-live="polite"></p>';row?.appendChild(form);form.querySelector('input[name="nome"]')?.focus();return;}
 const tg=e.target.closest("[data-toggle-complement-group]");
 if(tg){const id=Number(tg.dataset.toggleComplementGroup),active=tg.dataset.active!=="true",{error}=await db.from("ligfood_grupos_opcoes_produto").update({ativo:active}).eq("id",id).eq("restaurante_id",restaurantId);if(error)alert("Não foi possível alterar: "+error.message);else await renderComplementsKeepingPosition();return;}
 const to=e.target.closest("[data-toggle-complement-option]");
 if(to){const id=Number(to.dataset.toggleComplementOption),active=to.dataset.active!=="true",{error}=await db.from("ligfood_opcoes_produto").update({ativo:active}).eq("id",id);if(error)alert("Não foi possível alterar: "+error.message);else await renderComplementsKeepingPosition();}
});

function updatePromotionPreview(form){
 const preview=form?.querySelector("[data-promotion-preview]");if(!preview)return;
 const get=name=>form.querySelector('[name="'+name+'"]');
 const active=!!get("promocao_ativa")?.checked,type=get("promocao_tipo")?.value||"percentual";
 const price=Number(String(get("preco")?.value||"").replace(",","."));
 const value=Number(String(get("promocao_valor")?.value||"").replace(",","."));
 const start=get("promocao_inicio")?.value||"",end=get("promocao_fim")?.value||"",limit=String(get("promocao_limite_unidades")?.value||"").trim();
 const old=preview.querySelector("[data-preview-old]"),next=preview.querySelector("[data-preview-new]"),badge=preview.querySelector("[data-preview-badge]"),period=preview.querySelector("[data-preview-period]"),stock=preview.querySelector("[data-preview-stock]"),summary=preview.querySelector("[data-preview-summary]");
 const fmt=n=>money(Math.round((n+Number.EPSILON)*100)/100);
 const date=v=>v?new Date(v).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}):"";
 old.textContent=Number.isFinite(price)&&price>0?fmt(price*1.3):"Preço atual";
 if(!active){badge.textContent="PROMOÇÃO INATIVA";next.textContent="Oferta não será exibida";period.textContent="Ative a promoção para configurar a validade.";stock.textContent="";summary.textContent="Esta promoção está desligada. O produto continuará com o preço normal.";return;}
 if(!Number.isFinite(price)||price<=0||!Number.isFinite(value)||value<=0){badge.textContent="OFERTA";next.textContent="Informe preço e desconto";summary.textContent="Preencha o preço físico e o desconto para calcular a oferta."; }
 else{
  const discounted=type==="valor_fixo"?price-value:price*(1-value/100);
  if(discounted<=0||discounted>=price){next.textContent="Desconto inválido";summary.textContent="O desconto precisa ser menor que o preço físico."; }
  else{const percent=Math.round((1-discounted/price)*100);badge.textContent=percent+"% OFF";next.textContent=fmt(discounted*1.3);summary.textContent="Preço promocional estimado no aplicativo: "+fmt(discounted*1.3)+". Valor físico com desconto: "+fmt(discounted)+"."; }
 }
 period.textContent=start||end?"Válida: "+(start?date(start):"início imediato")+" até "+(end?date(end):"sem data final"):"Defina início e fim da promoção.";
 stock.textContent=limit?"Disponível para até "+limit+" unidades promocionais.":"Sem limite de unidades informado.";
}
const productsList=$("productsList");
const productSearchInput=$("productSearch");
if(productSearchInput)productSearchInput.addEventListener("input",applyProductSearch);
const productStatusFilter=$("productStatusFilter");
if(productStatusFilter)productStatusFilter.addEventListener("change",applyProductSearch);
productsList.addEventListener("input",e=>{
 const field=e.target.closest('[data-product-edit-form] input[name="preco"]');
 if(!field)return;
 const form=field.closest("[data-product-edit-form]");
 const preview=form&&form.querySelector(".product-edit-price-preview");
 if(!preview)return;
 const physical=Number(String(field.value||"").replace(",","."));
 if(!Number.isFinite(physical)||physical<=0){preview.textContent="Informe um preço físico maior que zero para calcular os valores.";return;}
 const app=Math.round((physical*1.3+Number.EPSILON)*100)/100;
 preview.textContent="Preço normal no aplicativo: "+money(app);
});
productsList.addEventListener("click",async e=>{
 const manage=e.target.closest("[data-manage-complements]");
 if(manage){await openComplements(manage.dataset.manageComplements);return;}
 const availability=e.target.closest("[data-toggle-product]");
 if(availability){
  const productId=availability.dataset.toggleProduct;
  const nextActive=availability.dataset.nextActive==="true";
  availability.disabled=true;
  availability.textContent="Atualizando…";
  try{
   const {data:updated,error}=await db.from("produtos").update({ativo:nextActive}).eq("id",productId).eq("restaurante_id",restaurantId).select("id").maybeSingle();
   if(error)throw error;
   if(!updated)throw new Error("Produto não foi alterado. Verifique o acesso da loja.");
   await loadProducts();
   msg("productMessage",nextActive?"Produto reativado e disponível!":"Produto marcado como indisponível.");
  }catch(error){
   availability.disabled=false;
   availability.textContent=nextActive?"Reativar produto":"Marcar indisponível";
   alert("Não foi possível alterar a disponibilidade: "+(error.message||"erro inesperado"));
  }
  return;
 }
 const edit=e.target.closest("[data-edit-product]");
 if(edit){
  const card=edit.closest("[data-product-card]");
  const form=card&&card.querySelector("[data-product-edit-form]");
  if(form){form.classList.remove("hidden");edit.classList.add("hidden");updatePromotionPreview(form);}
  return;
 }
 if(e.target.closest(".product-edit-cancel")){
  const form=e.target.closest("[data-product-edit-form]");
  if(form){form.classList.add("hidden");const card=form.closest("[data-product-card]");const button=card&&card.querySelector("[data-edit-product]");if(button)button.classList.remove("hidden");}
 }
});
productsList.addEventListener("submit",async e=>{
 const form=e.target.closest("[data-product-edit-form]");
 if(!form)return;
 e.preventDefault();
 const productId=form.dataset.productEditForm, data=new FormData(form);
 const name=String(data.get("nome")||"").trim();
 const categoriaId=String(data.get("categoria_id")||"");
  const categoriaRegistro=categoriesCache.find(c=>c.ativo&&String(c.id)===categoriaId);
  const categoriaProduto=categoriaRegistro?.nome||"";
 const price=Number(String(data.get("preco")||"").replace(",","."));
 const photoInput=form.querySelector(".product-edit-photo-input"),photoFile=photoInput?.files?.[0]||null;
 const button=form.querySelector('button[type="submit"]'),status=form.querySelector(".message");
 if(!name||!categoriaRegistro||!Number.isFinite(price)||price<=0){status.textContent="Informe nome, escolha uma categoria ativa e informe um preço físico válido.";status.style.color="#b42318";return;}
  if(photoFile&&photoFile.size>5*1024*1024){status.textContent="A foto deve ter no máximo 5 MB.";status.style.color="#b42318";return;}
 if(photoFile&&!["image/jpeg","image/png","image/webp"].includes(photoFile.type)){status.textContent="Use uma foto JPG, PNG ou WEBP.";status.style.color="#b42318";return;}
 button.disabled=true;button.textContent="Salvando…";status.textContent=photoFile?"Enviando foto e salvando alterações…":"Salvando alterações…";status.style.color="#116b3b";
 let uploadedImagePath=null;
 try{
  const promoActive=data.get("promocao_ativa")==="on";const promoType=String(data.get("promocao_tipo")||"percentual");const promoValue=Number(String(data.get("promocao_valor")||"").replace(",", "."));const promoStart=String(data.get("promocao_inicio")||"");const promoEnd=String(data.get("promocao_fim")||"");const promoLimit=String(data.get("promocao_limite_unidades")||"");if(promoActive&&(!Number.isFinite(promoValue)||promoValue<=0||(promoType==="percentual"&&promoValue>=100)||(promoType==="valor_fixo"&&promoValue>=price)))throw new Error("Informe um desconto válido e menor que o preço físico.");if(promoActive&&promoType!=="percentual"&&promoType!=="valor_fixo")throw new Error("Tipo de desconto inválido.");if(promoStart&&promoEnd&&new Date(promoEnd)<=new Date(promoStart))throw new Error("O fim da promoção precisa ser posterior ao início.");if(promoLimit&&(!Number.isInteger(Number(promoLimit))||Number(promoLimit)<1))throw new Error("O limite deve ser um número inteiro maior que zero.");const changes={nome:name,categoria:categoriaProduto,categoria_id:categoriaRegistro.id,descricao:String(data.get("descricao")||"").trim(),preco:price,promocao_ativa:promoActive,promocao_tipo:promoActive?promoType:null,promocao_valor:promoActive?promoValue:null,promocao_inicio:promoStart?new Date(promoStart).toISOString():null,promocao_fim:promoEnd?new Date(promoEnd).toISOString():null,promocao_limite_unidades:promoLimit?Number(promoLimit):null};
  if(photoFile){
   const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[photoFile.type];
   uploadedImagePath=restaurantId+"/"+crypto.randomUUID()+"."+ext;
   const upload=await db.storage.from("ligfood-produtos-parceiros").upload(uploadedImagePath,photoFile,{contentType:photoFile.type,upsert:false});
   if(upload.error)throw upload.error;
   changes.imagem_url=db.storage.from("ligfood-produtos-parceiros").getPublicUrl(uploadedImagePath).data.publicUrl;
  }
  const {data:updated,error}=await db.from("produtos").update(changes).eq("id",productId).eq("restaurante_id",restaurantId).select("id").maybeSingle();
  if(error)throw error;
  if(!updated)throw new Error("Produto não foi alterado. Verifique o acesso da loja.");
  uploadedImagePath=null;
  await loadProducts();
  msg("productMessage","Produto atualizado com sucesso! Os dados e a foto foram salvos.");
 }catch(error){
  if(uploadedImagePath)await db.storage.from("ligfood-produtos-parceiros").remove([uploadedImagePath]);
  status.textContent="Não foi possível salvar: "+(error.message||"erro inesperado");status.style.color="#b42318";
 }
 finally{button.disabled=false;button.textContent="Salvar alterações";}
});
productsList.addEventListener("input",event=>{const form=event.target.closest("[data-product-edit-form]");if(form&&event.target.closest(".product-promotion-editor, [name='preco']"))updatePromotionPreview(form);});
productsList.addEventListener("change",event=>{const form=event.target.closest("[data-product-edit-form]");if(form&&event.target.closest(".product-promotion-editor, [name='preco']"))updatePromotionPreview(form);});
productsList.addEventListener("change",event=>{
 const category=event.target.closest(".product-edit-category");
  if(category)return;
  const input=event.target.closest(".product-edit-photo-input");
 if(!input)return;
 const form=input.closest("[data-product-edit-form]"),preview=form?.querySelector(".product-edit-photo-preview"),empty=form?.querySelector(".product-edit-photo-empty");
 const file=input.files?.[0];
 if(!file)return;
 if(file.size>5*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type)){
  alert(file.size>5*1024*1024?"A foto deve ter no máximo 5 MB.":"Use uma foto JPG, PNG ou WEBP.");
  input.value="";
  return;
 }
 if(preview){if(preview.dataset.previewUrl)URL.revokeObjectURL(preview.dataset.previewUrl);const url=URL.createObjectURL(file);preview.dataset.previewUrl=url;preview.src=url;preview.hidden=false;}
 if(empty)empty.hidden=true;
});
async function updateOrder(id,status,expectedStatus){
 const transitions={received:"pending",preparing:"received",ready:"preparing"};
 const cancellable=["pending","received","preparing","ready"];
 if(status==="cancelled"){
  if(!cancellable.includes(expectedStatus))return;
 }else if(transitions[status]!==expectedStatus)return;
 const {data,error}=await db.from("pedidos").update({status})
  .eq("id",id).eq("restaurante_id",restaurantId).eq("status",expectedStatus)
  .select("id,status").maybeSingle();
 if(error){alert("Não foi possível atualizar o pedido: "+error.message);return;}
 if(!data){alert("Este pedido mudou de situação enquanto a tela estava aberta. Atualizaremos a lista para mostrar o estado correto.");await loadOrders();return;}
 await Promise.all([loadOrders(),loadPerformance()]);
}
document.querySelector(".orders-filter-bar")?.addEventListener("click",e=>{const button=e.target.closest("[data-orders-filter]");if(!button)return;activeOrdersFilter=button.dataset.ordersFilter;document.querySelectorAll("[data-orders-filter]").forEach(item=>{const selected=item===button;item.classList.toggle("active",selected);item.setAttribute("aria-pressed",selected?"true":"false");});document.querySelectorAll(".orders-group").forEach((group,index)=>{const map={"new":0,"preparing":1,"ready":2,"delivery":3};group.classList.toggle("orders-group-filtered",activeOrdersFilter!=="all"&&map[activeOrdersFilter]!==index);});});
$("ordersList").addEventListener("click",e=>{
 const action=e.target.closest("[data-order]");if(!action)return;
 if(action.classList.contains("order-action"))updateOrder(action.dataset.order,action.dataset.status,action.dataset.currentStatus);
 if(action.classList.contains("order-cancel")&&confirm("Deseja realmente cancelar este pedido?"))updateOrder(action.dataset.order,"cancelled",action.dataset.currentStatus);
});
const productForm=$("productForm");
const productCreateDetails=productForm?.closest(".product-create-details");
const productImageInput=productForm?.querySelector('[name="imagem"]');
const productImagePreview=$("productImagePreview");
const productImagePreviewImg=$("productImagePreviewImg");
const productImageRemove=$("productImageRemove");
let productImageObjectUrl=null;
function clearProductImagePreview(){
 if(productImageObjectUrl){URL.revokeObjectURL(productImageObjectUrl);productImageObjectUrl=null;}
 if(productImagePreviewImg)productImagePreviewImg.removeAttribute("src");
 productImagePreview?.classList.add("hidden");
}
productImageInput?.addEventListener("change",()=>{
 clearProductImagePreview();
 const file=productImageInput.files?.[0];
 if(!file)return;
 if(file.size>5*1024*1024){msg("productMessage","A foto deve ter no máximo 5 MB.",true);productImageInput.value="";return;}
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)){msg("productMessage","Use uma foto JPG, PNG ou WEBP.",true);productImageInput.value="";return;}
 productImageObjectUrl=URL.createObjectURL(file);
 if(productImagePreviewImg)productImagePreviewImg.src=productImageObjectUrl;
 productImagePreview?.classList.remove("hidden");
 msg("productMessage","");
});
productImageRemove?.addEventListener("click",()=>{
 if(productImageInput)productImageInput.value="";
 clearProductImagePreview();
 msg("productMessage","Foto removida. Você pode escolher outra ou cadastrar sem foto.");
});
productForm?.addEventListener("reset",()=>setTimeout(clearProductImagePreview,0));
const productPriceInput=productForm?.querySelector('[name="preco"]');
const productPricePreview=$("productPricePreview");
function updateProductPricePreview(){
 if(!productPriceInput||!productPricePreview)return;
 const physicalPrice=Number(String(productPriceInput.value||"").replace(",","."));
 if(!Number.isFinite(physicalPrice)||physicalPrice<=0){
  productPricePreview.textContent="Digite o preço físico para ver o valor que aparecerá no aplicativo.";
  return;
 }
 const appPrice=Math.round((physicalPrice*1.3+Number.EPSILON)*100)/100;
 const format=value=>value.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
 productPricePreview.textContent="No aplicativo: "+format(appPrice)+" · Valor da loja: "+format(physicalPrice);
}
productPriceInput?.addEventListener("input",updateProductPricePreview);
productForm?.addEventListener("reset",()=>setTimeout(updateProductPricePreview,0));
if(productForm) productForm.addEventListener("submit",async e=>{
 e.preventDefault();
 const form=e.currentTarget, f=new FormData(form), button=form.querySelector('button[type="submit"]');
 const name=String(f.get("nome")||"").trim(), categoryId=String(f.get("categoria")||"").trim(), categoryRecord=categoriesCache.find(c=>String(c.id)===categoryId&&c.ativo), category=categoryRecord?.nome||"";
 const price=Number(String(f.get("preco")||"").replace(",","."));
 const file=f.get("imagem");
 if(!name||!category||!Number.isFinite(price)||price<=0){msg("productMessage","Informe nome, categoria e um preço válido.",true);return;}
 if(file&&file.size>5*1024*1024){msg("productMessage","A foto deve ter no máximo 5 MB.",true);return;}
 if(file&&file.size&&!["image/jpeg","image/png","image/webp"].includes(file.type)){msg("productMessage","Use uma foto JPG, PNG ou WEBP.",true);return;}
 button.disabled=true;button.textContent="Cadastrando…";msg("productMessage","Preparando o cadastro…");
 let imageUrl=null, imagePath=null;
 try{
  if(!categoryRecord)throw new Error("Selecione uma categoria ativa cadastrada para esta loja.");
  const categoriaRegistro=categoryRecord;
  if(file&&file.size){
   const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[file.type];
   imagePath=restaurantId+"/"+crypto.randomUUID()+"."+ext;
   const upload=await db.storage.from("ligfood-produtos-parceiros").upload(imagePath,file,{contentType:file.type,upsert:false});
   if(upload.error)throw upload.error;
   imageUrl=db.storage.from("ligfood-produtos-parceiros").getPublicUrl(imagePath).data.publicUrl;
  }
  const {error}=await db.from("produtos").insert({restaurante_id:restaurantId,nome:name,categoria:category,categoria_id:categoriaRegistro.id,descricao:String(f.get("descricao")||"").trim(),preco:price,imagem_url:imageUrl,ativo:true});
  if(error)throw error;
  form.reset();msg("productMessage","Produto cadastrado! O preço do aplicativo foi calculado automaticamente.");
  await loadProducts();
  if(productCreateDetails)productCreateDetails.open=false;
 }catch(error){
  if(imagePath)await db.storage.from("ligfood-produtos-parceiros").remove([imagePath]);
  msg("productMessage","Não foi possível cadastrar: "+(error.message||"erro inesperado"),true);
 }finally{button.disabled=false;button.textContent="Cadastrar produto";}
});

let orderAudioContext=null,orderAlarmTimer=null,orderSoundEnabled=false,pendingOrderAlarm=false;
const ORDER_SOUND_PREFERENCE="ligfood_partner_order_sound_enabled";
function setOrderSoundButton(label){const button=$("enableOrderSound");if(button)button.textContent=label;}
async function restoreSavedOrderSound(){
 if(!orderSoundEnabled)return false;
 try{
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(!AudioContextClass)return false;
  if(!orderAudioContext)orderAudioContext=new AudioContextClass();
  if(orderAudioContext.state!=="running")await orderAudioContext.resume();
  if(orderAudioContext.state==="running"){
   setOrderSoundButton("Som ativado");
   if(pendingOrderAlarm)startOrderAlarm();
   return true;
  }
 }catch(_){}
 return false;
}
function tryRestoreOrderSound(){
 if(!orderSoundEnabled||orderAudioContext?.state==="running")return;
 restoreSavedOrderSound();
}
try{orderSoundEnabled=localStorage.getItem(ORDER_SOUND_PREFERENCE)==="true";}catch(_){}
if(orderSoundEnabled)setOrderSoundButton("Som salvo · toque na tela");
["pointerdown","touchstart","keydown"].forEach(eventName=>document.addEventListener(eventName,tryRestoreOrderSound,{passive:true}));
function playOrderAlarmTone(){
 if(!orderAudioContext)return;
 const now=orderAudioContext.currentTime;
 [[650,0],[1050,.3],[650,.6],[1050,.9],[650,1.2],[1050,1.5]].forEach(([frequency,delay])=>{
  const oscillator=orderAudioContext.createOscillator(),gain=orderAudioContext.createGain();
  oscillator.type="square";oscillator.frequency.setValueAtTime(frequency,now+delay);
  gain.gain.setValueAtTime(.0001,now+delay);gain.gain.exponentialRampToValueAtTime(.15,now+delay+.025);gain.gain.exponentialRampToValueAtTime(.0001,now+delay+.23);
  oscillator.connect(gain);gain.connect(orderAudioContext.destination);oscillator.start(now+delay);oscillator.stop(now+delay+.24);
 });
}
function stopOrderAlarmAfterAcceptance(){
 if(orderAlarmTimer){clearInterval(orderAlarmTimer);orderAlarmTimer=null;}
 pendingOrderAlarm=false;
 const stopButton=$("stopOrderAlarm");
 if(stopButton){stopButton.classList.add("hidden");stopButton.textContent="Ver pedido pendente";}
}
function syncOrderAlarmWithOrders(orders){
 // "pending" é o único estado anterior ao aceite do restaurante.
 const hasUnacceptedOrder=(orders||[]).some(order=>String(order.status||"").toLowerCase()==="pending");
 if(hasUnacceptedOrder)startOrderAlarm();
 else stopOrderAlarmAfterAcceptance();
}
function startOrderAlarm(){
 pendingOrderAlarm=true;
 const enableButton=$("enableOrderSound"),stopButton=$("stopOrderAlarm");
 if(!orderSoundEnabled||!orderAudioContext){if(enableButton)enableButton.textContent="Novo pedido! Ativar som";return;}
 pendingOrderAlarm=false;
 if(orderAlarmTimer)return;
 if(enableButton)enableButton.textContent="Som ativado";
 if(stopButton)stopButton.classList.remove("hidden");
 playOrderAlarmTone();
 orderAlarmTimer=setInterval(playOrderAlarmTone,1800);
}
$("enableOrderSound").addEventListener("click",async()=>{
 try{
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(!AudioContextClass)throw new Error("Áudio não disponível neste navegador.");
  if(!orderAudioContext)orderAudioContext=new AudioContextClass();
  await orderAudioContext.resume();
  if(orderAudioContext.state!=="running")throw new Error("O navegador não liberou o áudio. Verifique o volume e tente novamente.");
  orderSoundEnabled=true;
  try{localStorage.setItem(ORDER_SOUND_PREFERENCE,"true");}catch(_){}
  $("enableOrderSound").textContent="Som ativado";
  playOrderAlarmTone();
  if(pendingOrderAlarm)startOrderAlarm();
 }catch(error){$("enableOrderSound").textContent="Som indisponível";alert(error.message||"Não foi possível ativar o som.");}
});
$("stopOrderAlarm").addEventListener("click",()=>{
 const pending=$("ordersList")?.querySelector(".order-action-new");
 if(pending){pending.scrollIntoView({behavior:"smooth",block:"center"});pending.focus();}
});
function subscribeOrders(){
 if(realtimeChannel){db.removeChannel(realtimeChannel);realtimeChannel=null;}
 realtimeChannel=db.channel("restaurante-pwa-pedidos-"+restaurantId)
  .on("postgres_changes",{event:"*",schema:"public",table:"pedidos",filter:"restaurante_id=eq."+restaurantId},payload=>{
   if(payload.eventType==="INSERT"){
    if(payload.new?.id!==undefined&&knownOrderIds)knownOrderIds.add(String(payload.new.id));
    startOrderAlarm();
   }
   loadOrders();
   loadHistory();
   loadPerformance();
  }).subscribe((status,error)=>{
   if(status==="SUBSCRIBED"){
    ordersRealtimeState="connected";
    const time=ordersLastUpdatedAt? " · Última atualização às "+ordersLastUpdatedAt.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}):"";
    updateOrdersSyncStatus("Tempo real conectado"+time);
   }else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED"){
    ordersRealtimeState="fallback";
    updateOrdersSyncStatus("Tempo real temporariamente indisponível. Verificação automática ativa.");
    console.warn("Realtime do Portal do Parceiro indisponível; a atualização automática continuará pela verificação periódica.",error||status);
   }
  });
 // Realtime entrega a atualização imediatamente; esta verificação protege contra
 // quedas temporárias da conexão em redes móveis.
 if(ordersSyncTimer)clearInterval(ordersSyncTimer);
 ordersSyncTimer=setInterval(()=>{
  if(restaurantId)loadOrders();
 },5000);
}
document.addEventListener("visibilitychange",()=>{if(restaurantId&&document.visibilityState==="visible")loadOrders();});
window.addEventListener("online",()=>{if(restaurantId)loadOrders();});
function clearAuthFields(){
 ["loginForm","signupForm"].forEach(id=>{
  const form=$(id);if(!form)return;
  form.reset();
  form.querySelectorAll('input[type="password"],input[type="text"]').forEach(input=>{
   if(input.closest(".password-field"))input.type="password";
  });
  form.querySelectorAll(".password-toggle").forEach(toggle=>{
   toggle.setAttribute("aria-label","Mostrar senha");
   toggle.title="Mostrar senha";
   toggle.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  });
 });
 const message=$("authMessage");if(message){message.textContent="";message.style.color="";}
}
async function performLogout(){
 if(ordersSyncTimer){clearInterval(ordersSyncTimer);ordersSyncTimer=null;}
 if(realtimeChannel){await db.removeChannel(realtimeChannel);realtimeChannel=null;}
 ordersRealtimeState="connecting";ordersLastUpdatedAt=null;ordersLoadQueued=false;knownOrderIds=null;
 await db.auth.signOut();
 currentUser=null;restaurantId=null;
 clearAuthFields();
 window.ligfoodTrocarAba("login");
 showView("authView");
}
function requestLogout(){
 const modal=$("logoutConfirmModal");
 if(modal){modal.classList.remove("hidden");$("cancelLogoutConfirm").focus();}
}
$("cancelLogoutConfirm").addEventListener("click",()=>{$("logoutConfirmModal").classList.add("hidden");});
$("acceptLogoutConfirm").addEventListener("click",async()=>{
 $("logoutConfirmModal").classList.add("hidden");
 await performLogout();
});
["logoutApplication","logoutPending","logoutSessionRecovery","logoutDashboard"].forEach(id=>$(id).addEventListener("click",requestLogout));
$("refreshStatus").addEventListener("click",async()=>{try{const {data,error}=await db.auth.getSession();if(error)throw error;if(!data?.session?.user){currentUser=null;showView("authView");return;}currentUser=data.session.user;await routeUser();}catch(error){console.error("Erro ao atualizar o acesso do parceiro:",error);showSessionRecovery("Não foi possível verificar seu acesso agora. Sua sessão continua preservada. Tente novamente.");}});$("retrySessionRecovery").addEventListener("click",async()=>{const button=$("retrySessionRecovery");button.disabled=true;button.textContent="Verificando…";try{const {data,error}=await db.auth.getSession();if(error)throw error;if(!data?.session?.user){currentUser=null;showView("authView");return;}finishInitialSession(data.session);}catch(error){console.error("Erro ao recuperar a sessão do parceiro:",error);showSessionRecovery("Ainda não foi possível recuperar seu acesso. Verifique a conexão e tente novamente.");}finally{button.disabled=false;button.textContent="Tentar novamente";}});$("refreshOrders").addEventListener("click",()=>{loadOrders();loadHistory();loadPerformance();});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("installBtn").classList.remove("hidden");});
$("installBtn").addEventListener("click",async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("installBtn").classList.add("hidden");});
db.auth.onAuthStateChange((event,session)=>{if(event==="INITIAL_SESSION")setTimeout(()=>finishInitialSession(session),0);});

// Atualização assistida do PWA: o parceiro escolhe quando recarregar a nova versão.
function showPartnerUpdateNotice(registration){
 if(document.getElementById("ligfoodPartnerUpdateNotice"))return;
 const notice=document.createElement("section");
 notice.id="ligfoodPartnerUpdateNotice";
 notice.setAttribute("role","status");
 notice.setAttribute("aria-live","polite");
 notice.innerHTML='<div><strong>Nova versão disponível</strong><span>Atualize o aplicativo para usar as melhorias mais recentes.</span></div><button type="button">Atualizar agora</button>';
 const style=document.createElement("style");
 style.textContent="#ligfoodPartnerUpdateNotice{position:fixed;z-index:10000;left:14px;right:14px;bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:15px 16px;background:#fff;border:1px solid #d7e5dc;border-left:5px solid #168a45;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.2);color:#173b28;font:14px/1.4 system-ui,sans-serif}#ligfoodPartnerUpdateNotice div{display:grid;gap:4px}#ligfoodPartnerUpdateNotice strong{font-size:15px}#ligfoodPartnerUpdateNotice span{color:#52645a}#ligfoodPartnerUpdateNotice button{flex-shrink:0;border:0;border-radius:9px;padding:11px 13px;background:#168a45;color:#fff;font-weight:700;font-size:14px}#ligfoodPartnerUpdateNotice button:disabled{opacity:.65}@media(max-width:420px){#ligfoodPartnerUpdateNotice{align-items:stretch;flex-direction:column}#ligfoodPartnerUpdateNotice button{width:100%}}";
 document.head.appendChild(style);
 const button=notice.querySelector("button");
 button.addEventListener("click",()=>{
  const waiting=registration.waiting;
  if(!waiting){button.textContent="Verificando atualização…";button.disabled=true;registration.update().catch(()=>{}).finally(()=>{if(registration.waiting)registration.waiting.postMessage({type:"LIGFOOD_SKIP_WAITING"});else{button.textContent="Abra novamente em instantes";}});return;}
  button.disabled=true;button.textContent="Atualizando…";
  window.__ligfoodPartnerUpdateApproved=true;
  waiting.postMessage({type:"LIGFOOD_SKIP_WAITING"});
 });
 document.body.appendChild(notice);
}
if("serviceWorker" in navigator){
 navigator.serviceWorker.addEventListener("controllerchange",()=>{
  if(window.__ligfoodPartnerUpdateApproved&&!window.__ligfoodPartnerReloading){
   window.__ligfoodPartnerReloading=true;
   window.location.reload();
  }
 });
 window.addEventListener("load",()=>{
  navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(registration=>{
   if(registration.waiting&&navigator.serviceWorker.controller)showPartnerUpdateNotice(registration);
   registration.addEventListener("updatefound",()=>{
    const installing=registration.installing;
    if(!installing)return;
    installing.addEventListener("statechange",()=>{
     if(installing.state==="installed"&&navigator.serviceWorker.controller)showPartnerUpdateNotice(registration);
    });
   });
   const checkForPartnerUpdate=()=>{
    if(document.visibilityState==="visible")registration.update().catch(()=>{});
   };
   window.setTimeout(checkForPartnerUpdate,3000);
   document.addEventListener("visibilitychange",checkForPartnerUpdate);
  }).catch(console.error);
 });
}
start();
})();