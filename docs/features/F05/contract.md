# F05: Contrato

## Pré-requisitos

Produto no ar pelo `./scripts/up.sh`. Compras pela vitrine. Na branch, cancelamento é preparado por SQL. Itens **[main]** rodam após os merges da wave 4.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| C01 | Código de ingresso confirmado pelo gateway | `Entrada liberada`; `checked_in_at` gravado |
| C02 | O mesmo código de novo | `Ingresso já utilizado` |
| C03 | Códigos de ingresso pendente e de recusado | `Ingresso não confirmado` |
| C04 | `ZZZZZZZZ`, vazio e código de outro evento | `Ingresso inválido para este evento` |
| C05 | Evento cancelado: código próprio e código inexistente | `Evento cancelado`; `Ingresso inválido para este evento` |
| C06 | Código em minúsculas e com espaços nas pontas | Reconhecido |
| C07 | 10 check-ins simultâneos do mesmo código, em 5 rodadas | Uma `Entrada liberada` por rodada; o resto `Ingresso já utilizado` |
| C08 | Organizador B, participante e visitante enviam o POST | 404, 403 e redirecionamento; `checked_in_at` inalterado |
| C09 | `./scripts/gates.sh` | Código 0 |
| C10 **[main]** | Check-in e leitura do painel; depois cancelar e repetir o código | Check-ins 1; depois Check-ins 0 e `Evento cancelado` |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| F05-AC1 | C01, C02, C03, C04, C05, C06 |
| F05-AC2 | C07 |
| X10 | C04, C05, C08 |
| X11 | C01, C03 |
| X16 | C10 |
