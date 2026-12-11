# Notificações exclusivas do LIGFOOD Entregador

Esta estrutura é separada do push administrativo. Não altera o service worker do Marketplace nem o cadastro de dispositivos Master.

## O que foi preparado no GitHub
- O aplicativo do entregador registra sua própria inscrição push.
- O service worker exclusivo recebe a notificação e abre `entregador.html?pedido=ID`.
- A Edge Function `notificar-entrega-entregador` só aceita evento UPDATE de `pedidos` quando o campo `entregador_id` muda para um novo entregador.
- As inscrições ficam em `push_subscriptions_entregadores`, com RLS limitado ao próprio entregador ativo.
- A função Master `notificar-novo-pedido` permanece sem alterações.

## Etapas necessárias no Supabase (ainda não executadas)
1. No SQL Editor do projeto GFOOD-DELIVERY, executar o arquivo `supabase/sql/push_entregadores.sql`.
2. Publicar a Edge Function `supabase/functions/notificar-entrega-entregador/index.ts` com o nome `notificar-entrega-entregador`.
3. Configurar o secret `LIGFOOD_ENTREGADOR_WEBHOOK_SECRET` com um valor forte e privado. Reutilizar os secrets existentes `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` que já atendem o push Master; não criar outro par VAPID.
4. Criar um Database Webhook separado na tabela `public.pedidos`, evento UPDATE, apontando para a URL da função `notificar-entrega-entregador`, enviando o header `x-ligfood-entregador-secret` com o mesmo valor do secret.
5. Garantir que o payload do webhook UPDATE inclua `record` e `old_record`; a função compara o `entregador_id` novo com o anterior para não avisar em alterações comuns.

## Teste controlado
1. Entregador entra no próprio aplicativo e toca em ATIVAR AVISOS DE ENTREGA.
2. Confirmar a permissão de notificações no Android.
3. Master atribui um pedido de teste a esse entregador.
4. Confirmar que chega uma notificação e que tocar nela abre o pedido correspondente.
5. Repetir com o app em segundo plano e depois fechado.

## Limites do Android/PWA
- O som é o som configurado pelo Android para as notificações do aplicativo/site; o navegador não pode impor um toque personalizado.
- O usuário precisa permitir notificações no Android.
- Localização e economia de bateria são permissões/configurações do sistema; uma página web não pode ativá-las silenciosamente nem garantir GPS contínuo com o app fechado.
- A função de localização em segundo plano contínua exige aplicativo Android nativo e consentimentos específicos. Esta entrega não implementa rastreamento GPS contínuo.
