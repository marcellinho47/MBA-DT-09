# F06: Cancelamento e painel (spec)

Plugin em `src/features/cancellation/` e seções `cancel.ts` e `dashboard.ts` em `src/features/events/sections/`.

## Cancelamento

`POST /organizador/eventos/:id/cancelar`, exige o dono. Em uma única transação:

1. Trava a linha do evento.
2. Só `published` pode ser cancelado; rascunho e já cancelado respondem 409, sem alteração.
3. Evento passa a `cancelled`; ingressos `confirmed` a `refunded` e `pending` a `cancelled`.

A transição é imediata, bem dentro dos 10 s. Compra e edição usam a mesma trava, então nenhuma se conclui depois do cancelamento. O worker só altera ingresso `pending`, então a resposta tardia não tem efeito. Se o worker estiver com um ingresso travado, o cancelamento espera e relê o status.

O botão aparece só em evento publicado, com aviso de que é irreversível.

## Painel

| Rótulo | Cálculo |
|---|---|
| Confirmados | ingressos `confirmed` |
| Pendentes | ingressos `pending` |
| Check-ins | `confirmed` com `checked_in_at` |
| Vagas disponíveis | lotação menos pendentes e confirmados; zero em evento cancelado |
| Receita | soma de `price_cents` dos `confirmed`, no formato `R$ 350,00` |
| Estornados | ingressos `refunded` |

Uma única consulta agregada, para os números serem coerentes entre si. Sem filtro por canal.
