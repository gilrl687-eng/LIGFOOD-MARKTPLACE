// ============================================
// LIGFOOD — CONEXÃO COM SUPABASE
// ARQUIVO: js/supabase.js
// ============================================

// INÍCIO: DADOS DO BANCO DE DADOS
const SUPABASE_URL = "https://qhqueokgdvcsasnkasma.supabase.co/rest/v1/";
const SUPABASE_ANON_KEY = "sb_publishable_uGmrlDRP7Ls6fuhobe0NZQ_os7NWSE2";
// FIM: DADOS DO BANCO DE DADOS

// INÍCIO: VARIÁVEL DE CONEXÃO
let bancoLigfood = null;
// FIM: VARIÁVEL DE CONEXÃO

// INÍCIO: INICIALIZAR SUPABASE
function iniciarSupabase() {

  if (!window.supabase) {
    console.error("Biblioteca Supabase não carregada.");
    return false;
  }

  if (
    SUPABASE_URL.includes("https://qhqueokgdvcsasnkasma.supabase.co/rest/v1/") ||
    SUPABASE_ANON_KEY.includes("sb_publishable_uGmrlDRP7Ls6fuhobe0NZQ_os7NWSE2")
  ) {
    console.error("Configure os dados do Supabase.");
    return false;
  }

  bancoLigfood = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
  );

  window.bancoLigfood = bancoLigfood;

  console.log("LIGFOOD conectado ao Supabase!");

  return true;
}
// FIM: INICIALIZAR SUPABASE

// INÍCIO: EXECUTAR CONEXÃO
iniciarSupabase();
// FIM: EXECUTAR CONEXÃO

// ============================================
// FIM DO ARQUIVO SUPABASE.JS
// ============================================
