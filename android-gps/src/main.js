import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import "./style.css";

const NativeGps = registerPlugin("NativeGps");
const $ = (id) => document.getElementById(id);
let timer = null;
let running = false;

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

async function atualizar() {
  try {
    const data = await NativeGps.getLatest();
    if (data.latitude && data.longitude && Number(data.time) > 0) {
      $("latitude").textContent = formatar(data.latitude);
      $("longitude").textContent = formatar(data.longitude);
      $("precisao").textContent = Number(data.accuracy) >= 0 ? formatar(data.accuracy, 1) + " m" : "—";
      $("horario").textContent = new Date(Number(data.time)).toLocaleTimeString("pt-BR");
    }
    if (data.status) estado(data.status, !data.running && running);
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
      $("iniciar").disabled = false;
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
  if (!Capacitor.isNativePlatform()) {
    estado("Este teste precisa ser executado no APK Android.", true);
    registrar("Plataforma não nativa: " + Capacitor.getPlatform());
    return;
  }
  if (running) return;
  $("iniciar").disabled = true;
  estado("Solicitando permissões do Android…");
  registrar("Solicitando permissão de notificação e iniciando serviço GPS nativo.");
  try {
    let notificacoes = await LocalNotifications.checkPermissions();
    if (notificacoes.display !== "granted") {
      notificacoes = await LocalNotifications.requestPermissions();
    }
    if (notificacoes.display !== "granted") {
      throw new Error("Permissão de notificações negada. Libere para visualizar a notificação persistente do teste.");
    }
    await NativeGps.start();
    running = true;
    $("parar").disabled = false;
    estado("Serviço GPS nativo iniciado; aguardando posição…");
    registrar("Serviço nativo iniciado. O Android fará a captura GPS; a tela apenas consulta os resultados.");
    await atualizar();
    timer = setInterval(atualizar, 1000);
  } catch (error) {
    running = false;
    estado("Não foi possível iniciar: " + (error.message || String(error)), true);
    registrar("Falha ao iniciar: " + (error.stack || error.message || String(error)));
    $("iniciar").disabled = false;
    $("parar").disabled = true;
  }
}

async function parar() {
  if (!running) return;
  $("parar").disabled = true;
  try {
    await NativeGps.stop();
    running = false;
    limparConsulta();
    estado("Rastreamento interrompido");
    registrar("Serviço GPS nativo encerrado pelo botão PARAR.");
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
  // Não encerra o serviço nativo: o teste deve continuar com a tela bloqueada.
});
if (!Capacitor.isNativePlatform()) {
  estado("Prévia de desenvolvimento. Instale o APK para testar o GPS nativo.");
  $("iniciar").disabled = false;
}
