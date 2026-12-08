# Configuração das notificações push do LIGFOOD

Este recurso envia notificações para celulares que autorizarem o painel Master.

## 1. Criar a tabela no Supabase

1. Abra o projeto Supabase do LIGFOOD.
2. Entre em **SQL Editor**.
3. Abra o arquivo `supabase/sql/notificacoes_push.sql` deste repositório.
4. Copie todo o SQL, cole no editor e clique em **Run**.

## 2. Publicar a Edge Function

A função está em:

`supabase/functions/notificar-novo-pedido/index.ts`

Publique-a no projeto Supabase com o nome exato:

`notificar-novo-pedido`

O arquivo `supabase/config.toml` contém a configuração para desativar a validação JWT padrão da função. A função faz sua própria validação por segredo no cabeçalho HTTP.

## 3. Cadastrar os segredos da função

No Supabase, abra **Edge Functions → Secrets** e cadastre os segredos abaixo. Não coloque a chave privada no GitHub, no HTML ou no JavaScript.

- `VAPID_PUBLIC_KEY`: chave pública VAPID que será fornecida na etapa de configuração.
- `VAPID_PRIVATE_KEY`: chave privada VAPID que será fornecida na etapa de configuração.
- `VAPID_SUBJECT`: `mailto:gilrl218@gmail.com`
- `LIGFOOD_WEBHOOK_SECRET`: segredo aleatório compartilhado com o webhook do banco.

O Supabase já fornece `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no ambiente das Edge Functions. Nunca exponha a Service Role Key no navegador. A função mantém as notificações disponíveis por até 24 horas enquanto o dispositivo estiver temporariamente desconectado.

## 4. Criar o webhook do banco

No Supabase, abra **Database → Webhooks** e crie um webhook:

- Nome: `ligfood-notificar-novo-pedido`
- Tabela: `public.pedidos`
- Evento: somente `INSERT`
- Método: `POST`
- URL: `https://qhqueokgdvcsasnkasma.supabase.co/functions/v1/notificar-novo-pedido`
- Cabeçalho `Content-Type`: `application/json`
- Cabeçalho `x-ligfood-webhook-secret`: o mesmo valor configurado em `LIGFOOD_WEBHOOK_SECRET`

Não configure eventos UPDATE ou DELETE; a notificação deve ser enviada apenas quando um pedido novo for criado.

## 5. Ativar no Android

1. Abra o LIGFOOD pelo Google Chrome.
2. Entre no painel Master.
3. Toque em **Ativar notificações no celular**.
4. Quando o Chrome perguntar, escolha **Permitir**.
5. Faça um pedido de teste com outro acesso e confira a notificação.

Se a permissão tiver sido bloqueada anteriormente, abra as configurações do site no Chrome e permita notificações.

## Observações

- O site precisa estar em HTTPS; o GitHub Pages já oferece HTTPS.
- O primeiro cadastro do dispositivo exige que o usuário autorize as notificações.
- A entrega depende da conexão, das permissões do Android/Chrome e das políticas de economia de bateria.
- O som contínuo atual do painel permanece separado e não é substituído pelas notificações push.
