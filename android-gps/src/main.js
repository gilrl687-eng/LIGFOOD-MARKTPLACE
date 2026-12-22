import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { createClient } from "@supabase/supabase-js";
import "./style.css";

const SUPABASE_URL = "https://ndvdrfvtbawlycnjtfrm.supabase.co";
const SUPABASE_KEY = "sb_publishable_w8ht-KFe2BZA6KaRBCAFAg_PhBNdQXO";
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storageKey: "ligfood-gps-teste-auth",
    persistSession: true,
    autoRefreshToken: false,
    detectSessionInUrl: false
  }
});
const NativeGps = registerPlugin("NativeGps");
// Ponte compartilhada com a tela oficial carregada dentro do APK experimental.
window.LigfoodNativeGps = NativeGps;
window.LigfoodCapacitor = Capacitor;
const $ = (id) => document.getElementById(id);
let timer = null;
let running = false;
let entregador = null;
let mapaTrajeto = null;
let linhaTrajeto = null;
let timerTrajeto = null;

function distanciaMetros(a,b) {
  const rad = v => v * Math.PI / 180;
  const R = 6371000;
  const dLat = rad(b.latitude-a.latitude), dLon = rad(b.longitude-a.longitude);
  const x = Math.sin(dLat/2)**2 + Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dLon/2)**2;
  return 2*R*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
}
function iniciarMapaTrajeto() {
  if (mapaTrajeto || !window.L || !$("mapa-trajeto")) return;
  mapaTrajeto = L.map("mapa-trajeto").setView([-23.45,-46.53],13);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(mapaTrajeto);
  linhaTrajeto = L.polyline([],{color:"#168a45",weight:5}).addTo(mapaTrajeto);
}
async function atualizarTrajeto() {
  if (!entregador || !mapaTrajeto) return;
  try {
    const {data:last,error:lastError}=await supabase.from("historico_localizacoes_entregadores")
      .select("sessao_id").eq("entregador_id",entregador.id).order("registrado_em",{ascending:false}).limit(1).maybeSingle();
    if(lastError) throw lastError;
    if(!last) return;
    const {data:rows,error}=await supabase.from("historico_localizacoes_entregadores")
      .select("latitude,longitude,registrado_em").eq("entregador_id",entregador.id).eq("sessao_id",last.sessao_id).order("registrado_em",{ascending:true}).limit(10000);
    if(error) throw error;
    const points=(rows||[]).filter(p=>Number.isFinite(Number(p.latitude))&&Number.isFinite(Number(p.longitude)));
    const coords=points.map(p=>[Number(p.latitude),Number(p.longitude)]);
    linhaTrajeto.setLatLngs(coords);
    let total=0;
    for(let i=1;i<points.length;i++) total+=distanciaMetros(points[i-1],points[i]);
    $("distancia-trajeto").textContent=total>=1000?(total/1000).toFixed(2)+" km":Math.round(total)+" m";
    $("pontos-trajeto").textContent=String(points.length);
    if(coords.length) mapaTrajeto.fitBounds(linhaTrajeto.getBounds().pad(.15),{maxZoom:17});
  } catch(error) { registrar("Não foi possível carregar o trajeto: "+error.message); }
}

function registrar(mensagem) {
  const linha = "[" + new Date().toLocaleTimeString("pt-BR") + "] " + mensagem;
  $("log").textContent = (linha + "\n" + $("log").textContent).slice(0, 5000);
}
function estado(mensagem, erro = false) {
  $("estado").textContent = mensagem;
  $("estado").classList.toggle("erro", erro);
}
function formatar(valor, casas = 6) {
  return Number.isFinite(Number(valor)) ? Number(valor).toFixed(casas) : "—";
}
async function sincronizarEstadoNativo() {
  if (!Capacitor.isNativePlatform() || !entregador) return;
  try {
    const data = await NativeGps.getLatest();
    running = data.running === true;
    $("iniciar").disabled = running;
    $("parar").disabled = !running;
    if (data.status) estado(data.status);
    if (running) {
      registrar("Serviço GPS nativo já estava ativo; controles sincronizados.");
      if (!timer) timer = setInterval(atualizar, 1000);
      await atualizar();
    } else {
      limparConsulta();
    }
  } catch (error) {
    registrar("Não foi possível consultar o estado nativo: " + (error.message || String(error)));
  }
}
function mostrarConta(nome, id) {
  entregador = { id, nome };
  $("login").hidden = true;
  $("conta").hidden = false;
  $("identidade").textContent = "Entregador validado: " + nome + " · cadastro #" + id;
  $("iniciar").disabled = false;
  $("parar").disabled = true;
  estado("Entregador autenticado e cadastro ativo.");
  iniciarMapaTrajeto();
  setTimeout(()=>mapaTrajeto?.invalidateSize(),150);
  atualizarTrajeto();
  if(timerTrajeto) clearInterval(timerTrajeto);
  timerTrajeto=setInterval(atualizarTrajeto,5000);
}
async function salvarSessaoNativa(session, courierId) {
  if (!Capacitor.isNativePlatform() || !session) return;
  const accessToken = session.access_token;
  const refreshToken = session.refresh_token;
  const expiresIn = Number(session.expires_in);
  const expiresAt = Number(session.expires_at) > 0
    ? Math.floor(Number(session.expires_at))
    : (expiresIn > 0 ? Math.floor(Date.now() / 1000 + expiresIn) : 0);
  const entregadorId = Number(courierId);
  const faltando = [];
  if (typeof accessToken !== "string" || !accessToken) faltando.push("token de acesso");
  if (typeof refreshToken !== "string" || !refreshToken) faltando.push("token de renovação");
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0) faltando.push("validade da sessão");
  if (!Number.isSafeInteger(entregadorId) || entregadorId <= 0) faltando.push("ID do entregador");
  if (faltando.length) throw new Error("Sessão incompleta: falta " + faltando.join(", ") + ".");
  await NativeGps.setSession({ accessToken, refreshToken, expiresAt, entregadorId });
}
async function recuperarSessaoNativa() {
  if (!Capacitor.isNativePlatform()) return false;
  const native = await NativeGps.getSession();
  if (!native?.available) return false;
  // Não reintroduz um refresh token antigo no cliente JS.
  // O serviço nativo é o único responsável pela rotação durante o rastreamento.
  if (Number(native.expiresAt) * 1000 <= Date.now() + 60000) {
    await supabase.auth.signOut({ scope: "local" });
    registrar("Sessão nativa expirada ou próxima do vencimento; entre novamente.");
    return false;
  }
  const { error } = await supabase.auth.setSession({
    access_token: native.accessToken,
    refresh_token: native.refreshToken
  });
  if (error) throw error;
  return true;
}
async function validarSessao() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session?.user) return;
  const { data, error: cadastroError } = await supabase
    .from("entregadores")
    .select("id,nome,ativo")
    .eq("auth_user_id", session.user.id)
    .maybeSingle();
  if (cadastroError) throw cadastroError;
  if (!data || data.ativo !== true) {
    await supabase.auth.signOut();
    throw new Error("Este usuário não possui cadastro de entregador ativo.");
  }
  await salvarSessaoNativa(session, data.id);
  mostrarConta(data.nome, data.id);
  await sincronizarEstadoNativo();
}
async function entrar() {
  $("entrar").disabled = true;
  estado("Autenticando no Supabase…");
  try {
    const email = $("email").value.trim();
    const password = $("senha").value;
    if (!email || !password) throw new Error("Informe e-mail e senha.");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await validarSessao();
    $("senha").value = "";
    registrar("Login validado e cadastro ativo confirmado pelo Supabase.");
  } catch (error) {
    estado("Não foi possível entrar: " + (error.message || String(error)), true);
    registrar("Falha de autenticação: " + (error.message || String(error)));
  } finally {
    $("entrar").disabled = false;
  }
}
async function sair() {
  if (running) await parar();
  const { error } = await supabase.auth.signOut();
  if (error) {
    estado("Falha ao sair: " + error.message, true);
    return;
  }
  if (Capacitor.isNativePlatform()) {
    try { await NativeGps.clearSession(); } catch (clearError) { registrar("Aviso ao limpar sessão nativa: " + clearError.message); }
  }
  entregador = null;
  $("login").hidden = false;
  $("conta").hidden = true;
  $("iniciar").disabled = true;
  estado("Sessão encerrada.");
  registrar("Sessão do entregador encerrada.");
}
async function atualizar() {
  try {
    const data = await NativeGps.getLatest();
    if (data.latitude !== "" && data.longitude !== "" && Number(data.time) > 0) {
      $("latitude").textContent = formatar(data.latitude);
      $("longitude").textContent = formatar(data.longitude);
      $("precisao").textContent = Number(data.accuracy) >= 0 ? formatar(data.accuracy, 1) + " m" : "—";
      $("horario").textContent = new Date(Number(data.time)).toLocaleTimeString("pt-BR");
    }
    if (data.status) estado(data.status, !data.running && running);
    if (data.uploadStatus) {
      $("estado").title = data.uploadStatus;
      if (data.lastUpload) $("horario").title = "Último envio ao Supabase: " + new Date(data.lastUpload).toLocaleTimeString("pt-BR");
    }
    if (data.count !== undefined) {
      const atual = Number(data.count);
      if (atual > (atualizar.ultimoContador || 0)) {
        registrar("Nova posição GPS recebida. Total nesta execução: " + atual + ".");
        atualizar.ultimoContador = atual;
      }
    }
    if (!data.running && running) {
      running = false;
      limparConsulta();
      $("iniciar").disabled = !entregador;
      $("parar").disabled = true;
      registrar("O serviço nativo informou que o rastreamento foi encerrado.");
    }
  } catch (error) {
    estado("Falha ao consultar serviço GPS: " + (error.message || String(error)), true);
  }
}
function limparConsulta() {
  if (timer) clearInterval(timer);
  timer = null;
}
async function iniciar() {
  if (!entregador) {
    estado("Entre com a conta de entregador primeiro.", true);
    return;
  }
  if (!Capacitor.isNativePlatform()) {
    estado("Este teste precisa ser executado no APK Android.", true);
    return;
  }
  if (running) return;
  $("iniciar").disabled = true;
  estado("Solicitando permissões do Android…");
  registrar("Solicitando permissão e iniciando serviço GPS nativo.");
  try {
    let notificacoes = await LocalNotifications.checkPermissions();
    if (notificacoes.display !== "granted") notificacoes = await LocalNotifications.requestPermissions();
    if (notificacoes.display !== "granted") throw new Error("Permissão de notificações negada.");
    await supabase.auth.stopAutoRefresh();
    await NativeGps.start();
    running = true;
    $("parar").disabled = false;
    estado("Serviço GPS nativo iniciado; aguardando posição…");
    registrar("Serviço nativo iniciado. As posições serão sincronizadas com o Supabase a cada 4 segundos, quando houver conexão.");
    await atualizar();
    timer = setInterval(atualizar, 1000);
  } catch (error) {
    running = false;
    estado("Não foi possível iniciar: " + (error.message || String(error)), true);
    registrar("Falha ao iniciar: " + (error.message || String(error)));
    $("iniciar").disabled = false;
    $("parar").disabled = true;
  }
}
async function parar() {
  if (!Capacitor.isNativePlatform()) return;
  $("parar").disabled = true;
  estado("Solicitando encerramento do serviço GPS…");
  try {
    const atual = await NativeGps.getLatest();
    if (atual.running === true) {
      await NativeGps.stop();
      registrar("Comando de parada enviado ao serviço nativo.");
    } else {
      registrar("O serviço já aparecia parado; conferindo o estado real no Android.");
    }
    let nativoParado = false;
    for (let tentativa = 0; tentativa < 20; tentativa++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const verificacao = await NativeGps.getLatest();
      if (verificacao.running !== true) {
        nativoParado = true;
        break;
      }
    }
    running = !nativoParado;
    if (!nativoParado) throw new Error("O Android ainda informa que o serviço está ativo.");
    limparConsulta();
    await recuperarSessaoNativa();
    await supabase.auth.startAutoRefresh();
    let confirmadoNoBanco = false;
    for (let tentativa = 0; tentativa < 20; tentativa++) {
      const { data, error } = await supabase.from("localizacoes_entregadores")
        .select("online").eq("entregador_id", entregador?.id).maybeSingle();
      if (!error && data?.online === false) {
        confirmadoNoBanco = true;
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    estado(confirmadoNoBanco
      ? "Rastreamento interrompido e entregador confirmado offline."
      : "GPS parado no aparelho; ainda não foi possível confirmar o status offline no Supabase.",
      !confirmadoNoBanco);
    registrar(confirmadoNoBanco
      ? "Serviço encerrado e status offline confirmado no Supabase."
      : "Serviço encerrado no Android, mas o status offline ainda não foi confirmado no Supabase.");
  } catch (error) {
    estado("Não foi possível confirmar a parada: " + (error.message || String(error)), true);
    registrar("Falha ao parar: " + (error.message || String(error)));
    await sincronizarEstadoNativo();
  } finally {
    $("iniciar").disabled = !entregador || running;
    $("parar").disabled = !running;
  }
}
$("acessar-aplicativo")?.addEventListener("click", () => {
  const mapa = $("mapa-trajeto");
  const aviso = document.querySelector("#aplicativo .aviso");
  if (mapa && aviso) aviso.insertAdjacentElement("afterend", mapa);
  setTimeout(() => mapaTrajeto?.invalidateSize(), 180);
});
iniciarMapaTrajeto();
$("abrir-painel")?.addEventListener("click", () => {
  window.location.href = "/entregador.html";
});
$("entrar").addEventListener("click", entrar);
$("sair").addEventListener("click", sair);
$("iniciar").addEventListener("click", iniciar);
$("parar").addEventListener("click", parar);
window.addEventListener("pagehide", () => {
  // O serviço Android continua independente da tela.
});
supabase.auth.onAuthStateChange((event, session) => {
  if (session && entregador && Capacitor.isNativePlatform() && event === "SIGNED_IN") {
    Promise.resolve().then(() => salvarSessaoNativa(session, entregador.id))
      .catch(error => registrar("Falha ao atualizar sessão nativa: " + error.message));
  }
  if (!session && event === "SIGNED_OUT") {
    entregador = null;
    $("login").hidden = false;
    $("conta").hidden = true;
    $("iniciar").disabled = true;
  }
});
(async () => {
  try {
    await recuperarSessaoNativa();
    await validarSessao();
  } catch (error) {
    estado(error.message || String(error), true);
  }
})();
if (!Capacitor.isNativePlatform()) {
  estado("Prévia de desenvolvimento. Instale o APK Android para testar o GPS.");
}
