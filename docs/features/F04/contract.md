# F04: Contrato

## Pré-requisitos

Produto no ar pelo `./scripts/up.sh`; `$KEY` é a chave de parceiro. Na branch, cancelamento e check-in são preparados por SQL. Itens marcados com **[main]** rodam só após os merges da wave 4 e são cobrados na avaliação de integração.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| C01 | As três rotas sem chave e com chave errada, inclusive POST com corpo inválido | 401 `{"error":"unauthorized"}` |
| C02 | Listagem com rascunho, publicado e cancelado | Só o publicado, com exatamente os cinco campos e tipos do contrato |
| C03 | Compra válida | 202 com `ticketId`, `code` e `status: "pending"`, em menos de 1 s |
| C04 | Consultar o ingresso do C03 até 5 s | Cinco campos do contrato; `confirmed`; `checkedIn: false` |
| C05 | Campo faltando, e-mail malformado, cartão `123`, cartão numérico, JSON malformado, sem corpo | 422 `invalid_request` |
| C06 | Corpo inválido em evento inexistente; corpo válido em inexistente, rascunho e cancelado | 422; depois 404 `event_not_available` |
| C07 | Evento esgotado; evento esgotado e cancelado | 409 `sold_out`; 404 |
| C08 | Consultar ingresso inexistente | 404 `ticket_not_found` |
| C09 | Comprar pela vitrine e consultar pela API | Status acompanha o gateway; vaga descontada na listagem |
| C10 | 30 compras simultâneas com lotação 5, em 5 eventos novos | Sempre 5 respostas 202 e 25 respostas 409 |
| C11 | Compras simultâneas pela vitrine e pela API com lotação 5 | Exatamente 5 aceitas no total |
| C12 | Mudar o preço e a lotação na gestão e listar | `priceCents` e `availableSeats` novos |
| C13 | Marcar `checked_in_at` por SQL e consultar | `checkedIn: true` |
| C14 | `./scripts/gates.sh` | Código 0 |
| C15 **[main]** | Vender pela API, fazer check-in e cancelar o evento pela gestão | Conta no painel, entra, e termina `refunded` |
| C16 **[main]** | Cancelar o evento pela gestão | Sai da listagem; compra responde 404 `event_not_available` |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| F04-AC1 | C01 |
| F04-AC2 | C02, C12 |
| F04-AC3 | C03 |
| F04-AC4 | C05, C06, C07 |
| F04-AC5 | C04, C08, C09, C13 |
| X06 | C01, C03 |
| X07 | C02, C06, C12 |
| X08 | C10, C11 |
| X09 | C09 |
| X15 | C15 |
| X17 | C16 |
