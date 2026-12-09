// ============================================
// LIGFOOD — CONEXÃO COM SUPABASE
// ARQUIVO: js/supabase.js
// ============================================

// INÍCIO: DADOS DO BANCO DE DADOS
const SUPABASE_URL = "https://qhqueokgdvcsasnkasma.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_uGmrlDRP7Ls6fuhobe0NZQ_os7NWSE2";
// FIM: DADOS DO BANCO DE DADOS

// INÍCIO: VARIÁVEL DE CONEXÃO
window.bancoLigfood = null;

// INÍCIO: INICIALIZAR SUPABASE
function iniciarSupabase() {
    try {
        if (!window.supabase) {
            console.error("LIGFOOD: biblioteca Supabase não carregou.");
            return false;
        }

        if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
            console.error("LIGFOOD: dados de conexão não preenchidos.");
            return false;
        }

        if (!window.bancoLigfood) {
            window.bancoLigfood = window.supabase.createClient(
                SUPABASE_URL,
                SUPABASE_ANON_KEY,
                {
                    auth: {
                        storageKey: "ligfood-master-auth",
                        persistSession: true,
                        autoRefreshToken: true,
                        detectSessionInUrl: false
                    }
                }
            );
        }

        console.log("LIGFOOD: conexão inicializada.");
        return true;

    } catch (erro) {
        console.error("LIGFOOD: erro ao iniciar conexão:", erro);
        window.bancoLigfood = null;
        return false;
    }
}
// FIM: INICIALIZAR SUPABASE

// INÍCIO: EXECUTAR CONEXÃO
iniciarSupabase();
// FIM: EXECUTAR CONEXÃO

// ============================================
// FIM DO ARQUIVO SUPABASE.JS
// ============================================
