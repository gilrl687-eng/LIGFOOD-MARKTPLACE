
// ============================================
// LIGFOOD — CONEXÃO COM SUPABASE
// ARQUIVO: js/supabase.js
// ============================================

// INÍCIO: DADOS DE CONEXÃO
const SUPABASE_URL = "https://qhqueokgdvcsasnkasma.supabase.co/rest/v1/";

const SUPABASE_ANON_KEY = "sb_publishable_uGmrlDRP7Ls6fuhobe0NZQ_os7NWSE2"
// FIM: DADOS DE CONEXÃO

// INÍCIO: VERIFICAÇÃO DA BIBLIOTECA
let bancoLigfood = null;

function iniciarSupabase() {

  if (!window.supabase) {
    console.error("Biblioteca Supabase não carregada.");
    return false;
  }

  if (
    SUPABASE_URL.includes("COLOQUE_AQUI") ||
    SUPABASE_ANON_KEY.includes("COLOQUE_AQUI")
  ) {
    console.warn("Configure a URL e a chave pública do Supabase.");
    return false;
  }

  bancoLigfood = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
  );

  console.log("Conexão com Supabase preparada!");

  return true;
}
// FIM: VERIFICAÇÃO DA BIBLIOTECA

// INÍCIO: DISPONIBILIZAR CONEXÃO
window.bancoLigfood = bancoLigfood;
window.iniciarSupabaseLigfood = iniciarSupabase;
// FIM: DISPONIBILIZAR CONEXÃO
