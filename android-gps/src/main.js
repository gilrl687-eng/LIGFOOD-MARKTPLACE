import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import "./style.css";

const BackgroundGeolocation = registerPlugin("BackgroundGeolocation");
const $ = (id) => document.getElementById(id);
let watcherId = null;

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

async function iniciar() {
  if (!Capacitor.isNativePlatform()) {
    estado("Este teste precisa ser executado no APK Android.", true);
    registrar("Plataforma não nativa: " + Capacitor.getPlatform());
    return;
  }
  if (watcherId) return;
  $("iniciar").disabled = true;
  estado("Solicitando permissões do Android…");
  registrar("Verificando permissão de notificação necessária ao serviço em segundo plano.");
  try {
    let notificacoes = await LocalNotifications.checkPermissions();
    if (notificacoes.display !== "granted") {
      notificacoes = await LocalNotifications.requestPermissions();
    }
    if (notificacoes.display !== "granted") {
      throw new Error("Permissão de notificações negada. O Android precisa mostrar a notificação persistente do rastreamento.");
    }
    estado("Permissões de notificação liberadas. Iniciando GPS…");
    registrar("Permissão de notificação concedida.");
    watcherId = await BackgroundGeolocation.addWatcher({
      backgroundMessage: "O LIGFOOD está atualizando sua localização durante o teste.",
      backgroundTitle: "LIGFOOD — GPS em teste",
      requestPermissions: true,
      stale: false,
      distanceFilter: 10
    }, (location, error) => {
      if (error) {
        estado("Falha no GPS: " + (error.message || error.code || "erro desconhecido"), true);
        registrar("Erro recebido do serviço de localização: " + JSON.stringify(error));
        return;
      }
      if (!location) return;
      $("latitude").textContent = formatar(location.latitude);
      $("longitude").textContent = formatar(location.longitude);
      $("precisao").textContent = formatar(location.accuracy, 1) + " m";
      $("horario").textContent = new Date(location.time).toLocaleTimeString("pt-BR");
      estado("GPS nativo recebendo posições");
      registrar("Posição recebida; precisão aproximada de " + formatar(location.accuracy, 1) + " m.");
    });
    $("parar").disabled = false;
    estado("Rastreamento iniciado; aguardando primeira posição…");
    registrar("Rastreamento iniciado. Deixe o app em segundo plano para o teste de tela bloqueada.");
  } catch (error) {
    watcherId = null;
    estado("Não foi possível iniciar: " + (error.message || String(error)), true);
    registrar("Falha ao iniciar: " + (error.stack || error.message || String(error)));
  } finally {
    $("iniciar").disabled = !!watcherId;
  }
}

async function parar() {
  if (!watcherId) return;
  const id = watcherId;
  watcherId = null;
  $("parar").disabled = true;
  try {
    await BackgroundGeolocation.removeWatcher({ id });
    estado("Rastreamento interrompido");
    registrar("Rastreamento nativo encerrado pelo botão PARAR.");
  } catch (error) {
    estado("Erro ao parar: " + (error.message || String(error)), true);
    registrar("Falha ao parar: " + (error.message || String(error)));
  } finally {
    $("iniciar").disabled = false;
  }
}

$("iniciar").addEventListener("click", iniciar);
$("parar").addEventListener("click", parar);
window.addEventListener("pagehide", () => {
  // Não remove o watcher ao esconder a tela: o teste precisa continuar bloqueado.
});
if (!Capacitor.isNativePlatform()) {
  estado("Prévia de desenvolvimento. Instale o APK para testar o GPS nativo.");
  $("iniciar").disabled = false;
}
