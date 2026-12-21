# Análise técnica — experimento Android GPS

Data da análise: 2026-12-21
Branch: `experimento-gps-android`

## O que foi confirmado no painel experimental atual

Arquivo analisado: `entregador-teste.html` (286 KB, HTML/CSS/JavaScript concentrados em um arquivo).

- O painel inicializa o Supabase JS v2 pelo CDN e o Leaflet 1.9.4 pelo CDN.
- O cliente Supabase usa a chave pública publishable e a chave de sessão `ligfood-entregador-auth`, com sessão persistida e renovação automática.
- O login autentica o usuário e consulta `entregadores` por `auth_user_id`; o cadastro precisa estar ativo.
- A identificação usada para gravar GPS é `entregadorAtual.id`, obtida desse cadastro.
- A gravação atual usa `localizacoes_entregadores`, `upsert` com conflito em `entregador_id`, e os campos latitude, longitude, precisão, direção, velocidade, online e atualizado_em.
- O rastreamento atual usa `navigator.geolocation.watchPosition()`. O callback de erro zera o identificador do watch, mas não foi localizada uma rotina independente que recrie automaticamente o rastreamento.
- O painel também registra o service worker PWA e implementa push. Esses recursos não devem ser confundidos com um serviço nativo de localização em segundo plano.

## Decisão técnica preliminar

Adotar como base de avaliação Capacitor 8, com `@capacitor-community/background-geolocation` v1.3.2. A documentação do plugin declara que a versão 1 é a linha compatível com Capacitor 3 a 8 e que v1.3.2 adiciona suporte ao Capacitor 8. Não usar v2.0.0 com Capacitor 8: v2 exige Capacitor 9.

A escolha é preliminar até o primeiro build Android e teste no aparelho. O app deverá usar serviço de localização em primeiro plano do Android, com notificação persistente e permissões explícitas. No Android 13+, a notificação exige permissão de notificações. O plugin alerta que chamadas HTTP originadas do WebView podem sofrer limitação depois de cinco minutos em segundo plano; portanto, a publicação ao Supabase precisa ser validada com transporte nativo, não presumida como confiável.

## Integração segura planejada

1. Criar um pacote Android separado em `android-gps/`, sem alterar os arquivos atuais do painel ou do PWA.
2. Empacotar uma cópia de teste do painel, mantendo login normal do entregador pelo Supabase.
3. Iniciar/parar o rastreamento nativo conforme a disponibilidade do entregador e o encerramento de sessão.
4. Reutilizar o contrato existente da tabela `localizacoes_entregadores`; não criar tabela paralela e não duplicar gravações.
5. Enviar somente a sessão autenticada do próprio entregador. Nunca embutir chave service_role no APK, no HTML ou no repositório.
6. Confirmar a política RLS existente antes de escolher o método nativo de envio. Não alterar RLS, RPC, Edge Functions ou regras de distribuição nesta etapa.
7. Construir APK por GitHub Actions, sem exigir computador do usuário.

## Critérios obrigatórios de teste

- Login e disponibilidade continuam funcionando.
- GPS atualiza com tela aberta.
- GPS continua atualizando com tela bloqueada e app em segundo plano, dentro das limitações reais do Android/aparelho.
- O timestamp no Supabase é recente e a linha continua sendo a mesma por entregador.
- Ao ficar indisponível ou sair da conta, o rastreamento é encerrado e a localização não permanece falsamente online.
- Perda e retorno de internet não causam gravações duplicadas nem posição antiga tratada como atual.
- O painel web atual e a branch `main` permanecem intocados.

## Estado

Somente análise e documentação. Nenhum APK foi gerado. Nenhuma alteração foi feita em `entregador-teste.html`, `entregador.html`, PWA, service worker, Supabase ou distribuição automática.

## Verificação somente leitura no Supabase

Em 2026-12-21, foram consultados os metadados de `public.localizacoes_entregadores` no projeto LIGFOOD-DELIVERY:

- A chave primária/índice único é `entregador_id`, confirmando o alvo do conflito já usado pelo painel.
- A role `authenticated` possui privilégios INSERT, SELECT e UPDATE; `anon` não apareceu entre os grants consultados.
- As políticas RLS existentes permitem ao entregador autenticado consultar, inserir e atualizar somente a própria localização, vinculada a `entregadores.auth_user_id = auth.uid()` e cadastro ativo.
- A política de INSERT exige `online = true`; a política de UPDATE verifica o mesmo vínculo e cadastro ativo.

Conclusão: não há motivo identificado para alterar grants, RLS, índice ou tabela para este experimento. O transporte nativo terá de apresentar o JWT válido da sessão daquele entregador e respeitar o mesmo vínculo. O teste precisa confirmar o comportamento real de upsert (inclusive quando a linha já existe) antes de considerar a integração pronta.

## Ambiente de build definido

A base escolhida para o protótipo será Capacitor 8 + plugin comunitário de geolocalização v1.3.2, com versões fixadas no manifesto e lockfile. Capacitor 8 requer Node 22+ e Android SDK; o SDK alvo associado à linha 8 é API 36. A compilação será feita no GitHub Actions, sem exigir Android Studio instalado no telefone do usuário.

## Protótipo visual e primeiro pipeline

Foi criada uma tela Android isolada para mostrar latitude, longitude, precisão e horário da última posição, com botões para iniciar e parar o watcher nativo. Ela não autentica no Supabase e não transmite localização ao servidor: esta primeira etapa serve somente para validar captura nativa e continuidade com a tela bloqueada.

Dependências diretas estão fixadas em Capacitor 8.7.1, plugin comunitário de geolocalização 1.3.2, Local Notifications 8.3.2 e Vite 6.0.7. O plugin comunitário documenta que v1 atende Capacitor 3–8, exige notificação persistente para atualizações em segundo plano e recomenda `android.useLegacyBridge=true`; também alerta sobre limitação de HTTP do WebView após cinco minutos em segundo plano. Por isso, ainda não conectamos a localização ao banco.

Foi adicionado workflow `.github/workflows/android-gps.yml` para construir APK de depuração e publicar artefato temporário. A primeira execução foi iniciada, mas terminou antes de instalar dependências: o cache npm apontava para um package-lock ainda inexistente. O workflow foi corrigido para não exigir esse arquivo inicial; a próxima execução verificará o avanço real da compilação.

### Correção de versão do pacote

A primeira compilação revelou que 1.2.27 aparece no changelog/documentação, mas não está publicada no registro npm. O histórico público do npm mostra a linha v1 publicada até 1.3.2, compatível com Capacitor 3–8; a dependência foi ajustada para 1.3.2. O próximo build confirma se todos os pacotes e o projeto Android resolvem corretamente.
