# F03: Contrato

## Pré-requisitos

Produto no ar pelo `./scripts/up.sh`, com `GATEWAY_DELAY_SCALE` padrão. Eventos novos por item. Compras feitas pela interface ou pelo mesmo POST que ela envia. Cancelamento preparado por SQL.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| C01 | Cadastrar participante e comprar com final 0001 | Resposta em menos de 1 s; "Meus ingressos" mostra evento, `pendente` e código |
| C02 | Recarregar "Meus ingressos" por até 5 s após o C01 | `confirmado`; não antes de 2 s |
| C03 | Comprar com 0002 e com final 9999 | `recusado` entre 2 e 5 s |
| C04 | Comprar com 0003 e com 0004 | `pendente` aos 28 s; confirmado e recusado entre 30 e 40 s |
| C05 | Lotação 1, comprar com 0004 | Vitrine mostra `Ingressos esgotados`; após a recusa, volta a vender |
| C06 | Tentar comprar evento esgotado por POST | 409 com `Ingressos esgotados`; nenhum ingresso novo |
| C07 | Cartões com 15 e 17 dígitos, letras e vazio | Rejeitados; nenhum ingresso novo |
| C08 | 30 compras simultâneas com lotação 5, em 5 eventos novos | Em cada um, exatamente 5 ingressos |
| C09 | Comprar com 0003 e reiniciar o `app` antes da resposta | Confirmado após o prazo |
| C10 | Comparar "Meus ingressos" de dois participantes | Cada um vê só os próprios |
| C11 | POST de compra em rascunho e em evento cancelado | Rejeitado; nenhum ingresso novo |
| C12 | Com 2 ocupadas, editar a lotação para 1, 2 e 3 | 1 rejeitada; 2 e 3 aceitas; com 3, vende mais um |
| C13 | Reduzir a lotação durante rajada de compras, em 5 rodadas | Ocupadas nunca acima da lotação final |
| C14 | Comprar a R$ 100, mudar para R$ 150 e comprar de novo | `price_cents` 10000 e 15000 |
| C15 | Procurar o número do cartão no banco e no log do `app` | Não aparece |
| C16 | `./scripts/gates.sh` | Código 0 |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| F03-AC1 | C01, C05 |
| F03-AC2 | C07 |
| F03-AC3 | C02, C03, C04 |
| F03-AC4 | C05 |
| F03-AC5 | C05, C06 |
| F03-AC6 | C08 |
| F03-AC7 | C01, C10 |
| F03-AC8 | C09 |
| X02 | C01, C10 |
| X03 | C11 |
| X04 | C12, C13 |
| X05 | C14 |
