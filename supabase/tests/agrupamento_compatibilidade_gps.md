# LIGFOOD — Compatibilidade do banco GPS com agrupamento

## Resultado da auditoria (somente leitura)

Projeto examinado: banco GPS de teste `ndvdrfvtbawlycnjtfrm`.

O banco GPS não é uma cópia estrutural do banco principal. Ele possui tabelas reduzidas e não contém o schema `private`. A tentativa de executar a primeira migração de agrupamento em uma transação foi revertida e parou porque o schema `private` não existe.

### Campos necessários ausentes no GPS

| Tabela | Campo ausente |
|---|---|
| `pedidos` | `endereco_id` |
| `pedidos` | `latitude_entrega` |
| `pedidos` | `longitude_entrega` |
| `pedidos` | `localizacao_validada_em` |
| `pedidos` | `adicional_agrupamento_entregador` |
| `restaurantes` | `localizacao_validada_em` |
| `entregas` | `valor_entregador` |
| `entregas` | `valor_entregador_base` |
| `entregas` | `valor_base_entregador` |
| `entregas` | `valor_adicional_agrupamento` |
| `entregas` | `bonus_promocional_entregador` |
| `entregas` | `bonus_sob_demanda_entregador` |

Os campos de remuneração e bônus em `pedidos`, os dados básicos de GPS do restaurante e os campos de taxa do cliente em `entregas` existem. Isso não basta para instalar o fluxo integral.

### Componentes estruturais ausentes

- Schema `private`.
- Tabelas de avaliação, regras e ofertas de agrupamento.
- Tabelas de percurso e vínculos do fluxo completo.
- Funções RPC e triggers de aprovação, oferta, resposta, expiração e retomada.
- Extensões e configuração de agendamento/webhook verificadas separadamente.

## Plano seguro de preparação

1. Não aplicar as 12 migrações de agrupamento diretamente no banco GPS reduzido.
2. Preparar uma base de integração isolada com o mesmo esquema estrutural necessário ao fluxo completo, sem copiar dados pessoais ou pedidos reais.
3. Aplicar primeiro a estrutura-base compatível de pedidos, entregas, entregadores, restaurantes, localização, ofertas e percursos.
4. Aplicar as migrações de agrupamento em ordem, validando cada dependência e permissões/RLS.
5. Configurar URL e segredo exclusivos do ambiente de teste; nunca reutilizar o webhook de produção.
6. Instalar e validar o agendamento de expiração somente após confirmar as extensões disponíveis.
7. Aplicar também a migração financeira `20261223001300` somente no ambiente isolado e executar o pré-check `supabase/tests/agrupamento_preflight.sql`, que agora confere se o total da remuneração corresponde à soma das parcelas e mantém a taxa do cliente separada.
8. Testar aceitação, recusa, expiração, recuperação da distribuição normal, rota compartilhada e cálculo financeiro.
9. Manter `private.ligfood_regras_agrupamento.habilitado = false` até aprovação explícita para os testes funcionais.

## Limites desta auditoria

- Nenhuma migração foi aplicada no banco GPS ou no banco principal.
- Nenhuma tabela, função, trigger, extensão, segredo ou agendamento foi alterado.
- Nenhum dado foi copiado ou apagado.
- Nenhuma publicação foi feita.
- O agrupamento permanece desativado.

Este documento registra o motivo técnico para não tratar o banco GPS atual como ambiente pronto para receber as migrações.
