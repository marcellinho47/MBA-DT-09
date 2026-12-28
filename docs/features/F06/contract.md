# F06: Contrato

## Pré-requisitos

Produto no ar pelo `./scripts/up.sh`, com o gateway no prazo padrão. Compras pela vitrine. Na branch, check-in é preparado por SQL. Itens **[main]** rodam após os merges da wave 4.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| C01 | Evento com um confirmado (0001) e um pendente (0003); cancelar | Em até 10 s, `refunded` e `cancelled` |
| C02 | Esperar 45 s da compra com 0003 | Continua `cancelled`; o confirmado continua `refunded` |
| C03 | Após cancelar, abrir vitrine e página pública e tentar comprar | Fora da vitrine; compra rejeitada |
| C04 | Após cancelar, enviar POST de editar, publicar e cancelar | Rejeitados; banco inalterado; gestão sem formulário de edição |
| C05 | Cancelar rascunho | Rejeitado; continua rascunho |
| C06 | Organizador B, participante e visitante enviam o cancelamento | 404, 403 e redirecionamento; evento continua publicado |
| C07 | Lotação 3: comprar dois a R$ 100, mudar para R$ 150, comprar um, marcar um check-in | Confirmados 3, Pendentes 0, Check-ins 1, Vagas disponíveis 0, Receita R$ 350,00, Estornados 0 |
| C08 | Evento com um pendente e um recusado | Pendentes 1; o recusado não ocupa vaga nem entra na receita |
| C09 | Painel do evento do C01 | Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00, Estornados 1 |
| C10 | Cancelar durante 20 compras simultâneas, em 5 rodadas | Nenhum ingresso `pending` ou `confirmed` ao final, nem 10 s depois |
| C11 | `./scripts/gates.sh` | Código 0 |
| C12 **[main]** | Vender pela API e pela vitrine, fazer check-in e ler o painel; cancelar | Os dois canais somam; Check-ins 1; depois tudo zera e Estornados reflete os confirmados |
| C13 **[main]** | Cancelar pela gestão e usar a API | Evento fora da listagem; compra 404 `event_not_available` |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| F06-AC1 | C04, C05 |
| F06-AC2 | C01 |
| F06-AC3 | C07, C08, C09 |
| X12 | C03, C04, C06 |
| X13 | C02, C10 |
| X14 | C07, C09 |
| X15 | C12 |
| X16 | C12 |
| X17 | C13 |
