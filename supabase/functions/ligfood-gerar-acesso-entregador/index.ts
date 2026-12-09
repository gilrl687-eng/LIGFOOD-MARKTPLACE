// =====================================================
// LIGFOOD — GERAR LINK SEGURO PARA ENTREGADOR JÁ CADASTRADO
// Apenas Master autenticado pode gerar link de recuperação.
// O link é exibido no painel Master para copiar e enviar.
// =====================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const adminClient = createClient(URL, SERVICE_ROLE, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...HEADERS, "Content-Type": "application/json" },
  });
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: HEADERS });
  if (req.method !== "POST") return json({ ok: false, erro: "Método não permitido." }, 405);
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "").trim();
    if (!token) return json({ ok: false, erro: "Sessão do Master não informada." }, 401);
    const { data: authData, error: authError } = await adminClient.auth.getUser(token);
    if (authError || !authData.user) return json({ ok: false, erro: "Sessão inválida ou expirada." }, 401);

    const { data: master, error: masterError } = await adminClient
      .from("admin_users").select("user_id").eq("user_id", authData.user.id).maybeSingle();
    if (masterError) {
      console.error("Falha ao verificar Master:", masterError.message);
      return json({ ok: false, erro: "Não foi possível validar a autorização do Master." }, 500);
    }
    if (!master) return json({ ok: false, erro: "Apenas o Master pode gerar links de acesso." }, 403);

    const body = await req.json();
    const email = String(body?.email || "").trim().toLowerCase();
    if (email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
      return json({ ok: false, erro: "Informe um e-mail válido." }, 400);
    }

    const { data: driver, error: driverError } = await adminClient
      .from("entregadores").select("id, nome, email, ativo").eq("email", email).maybeSingle();
    if (driverError) {
      console.error("Falha ao consultar entregador:", driverError.message);
      return json({ ok: false, erro: "Não foi possível consultar o cadastro." }, 500);
    }
    if (!driver) return json({ ok: false, erro: "Não existe entregador cadastrado com esse e-mail." }, 404);
    if (!driver.ativo) return json({ ok: false, erro: "Este entregador está inativo. Ative o cadastro antes de gerar acesso." }, 403);

    // Link de recuperação redefine a senha da conta já existente; não cria usuário nem duplica registro.
    const { data: generated, error: generateError } = await adminClient.auth.admin.generateLink({
      type: "recovery",
      email,
      options: {
        redirectTo: "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/entregador.html",
      },
    });
    if (generateError || !generated?.properties?.action_link) {
      console.error("Falha ao gerar link:", generateError?.message);
      return json({ ok: false, erro: "Não foi possível gerar o link. Tente novamente mais tarde." }, 500);
    }

    return json({
      ok: true,
      mensagem: "Link de acesso gerado. Copie e envie ao entregador por um canal privado.",
      nome: driver.nome,
      email: driver.email,
      link: generated.properties.action_link,
    });
  } catch (error) {
    console.error("Erro ao gerar link do entregador:", error);
    return json({ ok: false, erro: "Erro interno ao gerar o link de acesso." }, 500);
  }
});
