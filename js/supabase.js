// LIGFOOD — conexão exclusiva do ambiente de teste Google Maps
const SUPABASE_URL = "https://ndvdrfvtbawlycnjtfrm.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdmRyZnZ0YmF3bHljbmp0ZnJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5MTIyNDksImV4cCI6MjExMzQ4ODI0OX0.5apaxWup2TUdDr1MLqh8YXsWLeTREB-_1mLQ8Pc4L9I";
window.bancoLigfood = null;
function iniciarSupabase() {
  try {
    if (!window.supabase || !SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
    if (!window.bancoLigfood) {
      window.bancoLigfood = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          storageKey: "ligfood-google-maps-test-auth",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      });
    }
    console.log("LIGFOOD: conexão do ambiente de TESTE inicializada.");
    return true;
  } catch (erro) {
    console.error("LIGFOOD: erro ao iniciar conexão:", erro);
    window.bancoLigfood = null;
    return false;
  }
}
iniciarSupabase();
