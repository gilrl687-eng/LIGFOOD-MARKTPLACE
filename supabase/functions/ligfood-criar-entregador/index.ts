// =====================================================
// LIGFOOD — CADASTRO SEGURO DE ENTREGADORES
// Supabase Edge Function: ligfood-criar-entregador
//
// Segurança:
// - Exige sessão autenticada.
// - Confere o usuário em public.admin_users.
// - Usa Service Role somente no servidor.
// - Não recebe nem armazena senha.
// - É idempotente: não duplica entregadores já cadastrados.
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

// Verifica o Auth no servidor. Percorre todas as páginas para não deixar
// passar uma conta existente que esteja fora da primeira página.
async function emailJaExisteNoAuth(email: string): Promise<boolean> {
  const porPagina = 1000;
  let pagina = 1;

  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page: pagina,
      perPage: porPagina,
    });

    if (error) {
      console.error("Erro ao verificar e-mail no Auth:", error.message);
      throw new Error("Não foi possível verificar se o e-mail já possui uma conta.");
    }

    const usuarios = data?.users || [];
    if (usuarios.some((usuario) => (usuario.email || "").trim().toLowerCase() === email)) {
      return true;
    }

    if (usuarios.length < porPagina) {
      return false;
    }

    pagina += 1;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return resposta({ ok: false, erro: "Método não permitido." }, 405);
  }

  try {
    // 1. Validar a sessão do Master.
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

    // 2. Confirmar autorização do Master.
    const { data: admin, error: erroAdmin } = await supabaseAdmin
      .from("admin_users")
      .select("user_id")
      .eq("user_id", usuarioAuth.user.id)
      .maybeSingle();

    if (erroAdmin) {
      console.error("Erro ao verificar autorização Master:", erroAdmin.message);
      return resposta({ ok: false, erro: "Não foi possível validar a autorização do Master." }, 500);
    }

    if (!admin) {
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

    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return resposta({ ok: false, erro: "Informe um e-mail válido." }, 400);
    }

    // 4. Se o registro já existe, confirmar sucesso sem criar outra conta.
    const { data: existente, error: erroBusca } = await supabaseAdmin
      .from("entregadores")
      .select("id, nome, telefone, email, ativo, disponivel, criado_em")
      .eq("email", email)
      .maybeSingle();

    if (erroBusca) {
      console.error("Erro ao consultar entregador existente:", erroBusca.message);
      return resposta({ ok: false, erro: "Não foi possível verificar o cadastro existente." }, 500);
    }

    if (existente) {
      return resposta({
        ok: true,
        jaCadastrado: true,
        mensagem: "Este entregador já está cadastrado. Nenhuma conta ou registro duplicado foi criado.",
        entregador: existente,
      });
    }

    // 5. Bloquear qualquer e-mail que já exista no Supabase Auth,
    // mesmo que ainda não exista uma linha em public.entregadores.
    let emailExisteNoAuth = false;
    try {
      emailExisteNoAuth = await emailJaExisteNoAuth(email);
    } catch {
      return resposta({
        ok: false,
        erro: "Não foi possível verificar este e-mail no sistema. Nenhuma conta foi criada; tente novamente.",
      }, 500);
    }

    if (emailExisteNoAuth) {
      return resposta({
        ok: false,
        jaExisteNoAuth: true,
        erro: "Este e-mail já possui uma conta no LIGFOOD. O cadastro foi bloqueado para evitar duplicidade. Procure o Master para regularizar o acesso existente.",
      }, 409);
    }

    // 6. Criar a conta e enviar o convite por e-mail.
    const { data: convite, error: erroConvite } =
      await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
        redirectTo: "https://gilrl687-eng.github.io/LIGFOOD-MARKTPLACE/entregador.html",
        data: { nome, telefone, perfil: "entregador" },
      });

    if (erroConvite || !convite.user) {
      console.error("Falha ao convidar entregador:", erroConvite?.message);
      return resposta({
        ok: false,
        erro: "Não foi possível enviar o convite. Confira se o e-mail já possui uma conta e tente novamente.",
      }, 400);
    }

    // 7. Registrar o entregador.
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
      // Verificar se o banco gravou o registro apesar de retornar um erro.
      const { data: registroConfirmado, error: erroConfirmacao } = await supabaseAdmin
        .from("entregadores")
        .select("id, nome, telefone, email, ativo, disponivel, criado_em")
        .eq("email", email)
        .maybeSingle();

      if (!erroConfirmacao && registroConfirmado) {
        console.warn("Cadastro confirmado por consulta após retorno de erro no INSERT.");
        return resposta({
          ok: true,
          jaCadastrado: true,
          mensagem: "Entregador cadastrado e confirmado. O convite foi enviado por e-mail.",
          entregador: registroConfirmado,
        });
      }

      console.error("Falha ao registrar entregador:", erroCadastro?.message);
      if (erroConfirmacao) {
        console.error("Falha ao confirmar registro:", erroConfirmacao.message);
      }

      const { error: erroExclusao } =
        await supabaseAdmin.auth.admin.deleteUser(convite.user.id);

      if (erroExclusao) {
        console.error("Não foi possível remover conta sem cadastro:", erroExclusao.message);
      }

      return resposta({
        ok: false,
        erro: "O convite foi iniciado, mas não foi possível confirmar o cadastro no banco.",
      }, 500);
    }

    // 8. Responder sucesso somente após confirmar o registro.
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
