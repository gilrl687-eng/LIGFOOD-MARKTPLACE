// =====================================================
// LIGFOOD — CADASTRO SEGURO DE ENTREGADORES
// Supabase Edge Function: ligfood-criar-entregador
//
// Segurança:
// - Exige sessão autenticada.
// - Confere o usuário em public.admin_users.
// - Usa Service Role somente no servidor.
// - Envia convite por e-mail; não recebe nem armazena senha.
// =====================================================

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function resposta(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return resposta({ ok: false, erro: "Método não permitido." }, 405);
  }

  try {
    // 1. Validar o token da sessão enviada pelo painel Master.
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return resposta({ ok: false, erro: "Sessão não informada." }, 401);
    }

    const { data: usuarioAuth, error: erroAuth } =
      await supabaseAdmin.auth.getUser(token);

    if (erroAuth || !usuarioAuth.user) {
      return resposta({ ok: false, erro: "Sessão inválida ou expirada." }, 401);
    }

    const userId = usuarioAuth.user.id;

    // 2. Confirmar autorização do Master pela tabela administrativa.
    const { data: admin, error: erroAdmin } = await supabaseAdmin
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (erroAdmin || !admin) {
      return resposta({ ok: false, erro: "Apenas o Master pode cadastrar entregadores." }, 403);
    }

    // 3. Validar os dados recebidos.
    const dados = await req.json();
    const nome = String(dados?.nome || "").trim();
    const telefone = String(dados?.telefone || "").trim();
    const email = String(dados?.email || "").trim().toLowerCase();

    if (nome.length < 3 || nome.length > 120) {
      return resposta({ ok: false, erro: "Informe um nome válido." }, 400);
    }

    if (telefone.length < 8 || telefone.length > 30) {
      return resposta({ ok: false, erro: "Informe um telefone válido." }, 400);
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return resposta({ ok: false, erro: "Informe um e-mail válido." }, 400);
    }

    // 4. Criar a conta e enviar convite por e-mail.
    // O entregador definirá sua própria senha pelo fluxo do Supabase.
    const { data: convite, error: erroConvite } =
      await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
        data: {
          nome,
          telefone,
          perfil: "entregador",
        },
      });

    if (erroConvite || !convite.user) {
      console.error("Falha ao convidar entregador:", erroConvite?.message);
      return resposta({
        ok: false,
        erro: "Não foi possível enviar o convite. Confira se o e-mail já possui uma conta e tente novamente.",
      }, 400);
    }

    // 5. Registrar o entregador como ativo, mas indisponível inicialmente.
    const { data: entregador, error: erroCadastro } = await supabaseAdmin
      .from("entregadores")
      .insert({
        auth_user_id: convite.user.id,
        nome,
        telefone,
        email,
        ativo: true,
        disponivel: false,
      })
      .select("id, nome, telefone, email, ativo, disponivel, criado_em")
      .single();

    if (erroCadastro || !entregador) {
      // Evitar deixar uma conta sem cadastro correspondente.
      const { error: erroExclusao } =
        await supabaseAdmin.auth.admin.deleteUser(convite.user.id);

      if (erroExclusao) {
        console.error("Não foi possível remover conta sem cadastro:", erroExclusao.message);
      }

      console.error("Falha ao registrar entregador:", erroCadastro?.message);
      return resposta({
        ok: false,
        erro: "O convite foi iniciado, mas não foi possível concluir o cadastro. Avise o suporte antes de tentar novamente.",
      }, 500);
    }

    return resposta({
      ok: true,
      mensagem: "Entregador cadastrado. Um convite foi enviado para o e-mail informado.",
      entregador,
    });

  } catch (erro) {
    console.error("Erro no cadastro de entregador:", erro);
    return resposta({ ok: false, erro: "Erro interno ao cadastrar entregador." }, 500);
  }
});
