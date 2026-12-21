# LIGFOOD — Experimento Android de GPS

Este diretório/ramificação é exclusivo para preparar uma versão Android experimental do painel do entregador.

## Proteções obrigatórias

- Não alterar `entregador-teste.html` nesta etapa.
- Não alterar `entregador.html`, o PWA atual, o Service Worker atual ou os arquivos de produção.
- Não alterar tabelas, políticas RLS, RPCs, Edge Functions ou critérios de distribuição do Supabase.
- Não enviar duas fontes de localização ao mesmo tempo para o mesmo entregador.
- Não publicar nem instalar esta versão como substituta do painel atual antes dos testes e da aprovação do responsável pelo LIGFOOD.

## Diagnóstico do painel web atual

O painel experimental usa `navigator.geolocation.watchPosition()` para receber posições e a função `publicarGpsEntregadorParaCliente(posicao)` para enviá-las ao servidor. Quando o callback de erro do monitoramento é acionado, o código zera `mapaEntregaAtivaWatchId`; nesta rotina não foi identificada uma recuperação autônoma que recrie o monitoramento.

O Service Worker atual é voltado ao cache de navegação e às notificações Push. Ele não executa rastreamento contínuo de localização e não substitui um serviço Android em primeiro plano.

## Arquitetura experimental a validar

1. Criar um app Capacitor Android separado, sem substituir o site/PWA.
2. Empacotar uma cópia identificada do painel do entregador para o WebView Android; autenticação deverá ser feita novamente nesse ambiente.
3. Integrar um plugin de geolocalização em segundo plano compatível com a versão escolhida do Capacitor.
4. Solicitar permissões em contexto e em etapas claras, incluindo notificação persistente do serviço de localização.
5. Reutilizar o contrato de gravação de localização já existente no Supabase, após confirmar os campos e a autenticação. Não criar um segundo mecanismo concorrente.
6. Se o WebView limitar requisições em segundo plano, validar transporte HTTP nativo autenticado antes de escolher a implementação final.
7. Gerar APK de teste pelo GitHub Actions e testar primeiro em aparelho de desenvolvimento.

## Pesquisa técnica inicial

- A documentação do Capacitor descreve a plataforma Android nativa: https://capacitorjs.com/docs/android
- O plugin comunitário `@capacitor-community/background-geolocation` informa suporte a atualizações em segundo plano, notificação persistente Android e alerta sobre limitação de requisições HTTP iniciadas pelo WebView após alguns minutos em segundo plano: https://github.com/capacitor-community/background-geolocation
- A compatibilidade de versões precisa ser fixada antes da instalação: a documentação do plugin diferencia Capacitor 9 (plugin v2) e Capacitor 3–8 (plugin v1).
- A documentação Android exige tratar permissões e tipo de serviço de localização em primeiro plano de acordo com a versão do Android.

## Critérios mínimos de aprovação

- A localização recebida no servidor tem horário recente e coordenadas válidas.
- Com o app em primeiro plano, a localização continua atualizando.
- Com a tela bloqueada, a notificação do serviço permanece visível e as posições continuam chegando.
- Ao perder e recuperar a internet, o app retoma o envio sem duplicar posições nem deixar o entregador falsamente elegível.
- Ao ficar indisponível ou sair da conta, o rastreamento é encerrado.
- A versão web atual continua funcionando sem alterações.

## Estado

Somente documentação e preparação. Nenhum código de produção, banco de dados ou configuração do app atual foi alterado.
