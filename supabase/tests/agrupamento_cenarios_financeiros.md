# LIGFOOD — Cenários de validação financeira do agrupamento

Este roteiro define o resultado financeiro esperado antes de qualquer teste funcional. Não executa alterações no banco.

## Regras invariáveis

- A primeira entrega conserva a remuneração normal.
- A segunda entrega agrupada recebe o valor individual escolhido pelo Master (R$ 3, R$ 4 ou R$ 5) como remuneração daquela entrega; esse valor substitui a base normal da segunda entrega.
- Bônus promocional e bônus por demanda são parcelas separadas e entram uma única vez no total.
- `entregas.valor_entrega` é o total da remuneração daquela entrega.
- `entregas.valor_taxa_cliente` continua sendo a taxa cobrada do cliente, sem ser recalculada pelo agrupamento.
- O total de um percurso com duas entregas é a soma dos totais individuais, não uma nova taxa cobrada do cliente.

## Matriz de cenários

| Cenário | Base efetiva | Adicional agrupado | Bônus promoção | Bônus demanda | Total da entrega |
|---|---:|---:|---:|---:|---:|
| Primeira entrega normal | R$ 7,00 | R$ 0,00 | R$ 0,00 | R$ 0,00 | R$ 7,00 |
| Segunda agrupada, Master escolhe R$ 5 | R$ 0,00 | R$ 5,00 | R$ 0,00 | R$ 0,00 | R$ 5,00 |
| Segunda agrupada com bônus | R$ 0,00 | R$ 5,00 | R$ 1,00 | R$ 2,00 | R$ 8,00 |
| Segunda não agrupada, distribuição normal | R$ 7,00 | R$ 0,00 | R$ 1,00 | R$ 2,00 | R$ 10,00 |

### Resultado do percurso

Sem bônus: primeira entrega R$ 7,00 + segunda entrega agrupada R$ 5,00 = **R$ 12,00 ao entregador**.

Com bônus na segunda: primeira entrega R$ 7,00 + segunda entrega R$ 8,00 = **R$ 15,00 ao entregador**.

A taxa do cliente deve permanecer exatamente igual ao valor original registrado para cada pedido em todos os cenários.

## Casos que precisam ser exercitados no ambiente isolado

1. Atribuição normal da primeira entrega e confirmação de que a remuneração-base permanece intacta.
2. Sugestão de agrupamento, decisão do Master e aceite do entregador; conferir a separação das quatro parcelas.
3. Recusa do entregador; confirmar que a segunda entrega retorna à distribuição normal e que o adicional agrupado fica zerado.
4. Expiração da oferta especial; confirmar a mesma recuperação da distribuição normal, sem duplicar base ou bônus.
5. Rejeição pelo Master; confirmar que a primeira entrega continua normalmente e a segunda não fica presa.
6. Em rejeição, recusa ou expiração, confirmar que base, bônus promocional, bônus por demanda e janela original do bônus são restaurados no primeiro e nos próximos envios automáticos, mesmo que a janela de bônus tenha terminado durante a análise.
7. Liberação e reatribuição segura antes da retirada; confirmar que o adicional especial anterior não vaza para uma atribuição normal.
8. Conferência dos valores depois de cada transição, inclusive após atualização do registro em `entregas`.
9. Confirmar que a taxa do cliente não muda em nenhum caso.

## Critérios de aprovação

- Em cada entrega, `valor_entrega = valor_base_entregador + valor_adicional_agrupamento + bonus_promocional_entregador + bonus_sob_demanda_entregador`, com tolerância máxima de R$ 0,01.
- A taxa do cliente em `valor_taxa_cliente` permanece igual ao valor anterior à operação.
- A soma da remuneração do percurso é a soma de `valor_entrega` das entregas vinculadas.
- Recusa, expiração e liberação não deixam adicional agrupado pendente nem duplicam bônus.
- A remuneração original do segundo pedido é restaurada após rejeição, recusa ou expiração e permanece estável nas tentativas normais seguintes.
- Nenhuma etapa do teste altera a distribuição normal de pedidos que não são candidatos a agrupamento.

## Situação

Este roteiro é uma especificação de teste. Não representa testes executados nem aprovação do fluxo. O ambiente GPS atual não possui a estrutura completa necessária; os cenários só devem ser executados após preparar um ambiente isolado compatível e validar as migrações nele. O agrupamento deve permanecer desabilitado até autorização explícita.
