# F04: API de parceiros (spec)

Plugin em `src/features/partner-api/`, sem tocar em arquivos de outras features além do registro do plugin.

## Autenticação

`X-Api-Key` comparada em tempo constante com `PARTNER_API_KEY`, em hook `onRequest`, antes de ler o corpo. Ausente ou errada: 401 `{"error":"unauthorized"}`, inclusive com corpo inválido.

## Rotas

| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | 200, lista de `id`, `name`, `startsAt`, `priceCents`, `availableSeats` | 401 |
| `POST /api/partner/events/:eventId/purchases` | 202, `ticketId`, `code`, `status` | 401, 422, 404, 409 |
| `GET /api/partner/tickets/:ticketId` | 200, `ticketId`, `code`, `eventId`, `status`, `checkedIn` | 401, 404 |

## Decisões

- `startsAt` em ISO 8601 com deslocamento, em `America/Sao_Paulo`.
- Ordem dos erros da compra: 422 `invalid_request`, 404 `event_not_available`, 409 `sold_out`.
- JSON malformado, corpo ausente, tipo de conteúdo não suportado, campo que não é string, e-mail malformado e cartão sem 16 dígitos: todos 422.
- O corpo é validado sem coerção de tipo: `cardNumber` numérico é inválido.
- A compra usa `purchaseTicket` com canal `partner` e `user_id` nulo. Nenhuma regra de vaga é reimplementada aqui.
- Erros do plugin são sempre JSON.
- A listagem calcula vagas em uma única consulta.

## Formato fixo

`GET /api/partner/events`

```json
[
  {
    "id": "evt_8f2k",
    "name": "Jazz no Porão",
    "startsAt": "2026-12-05T21:00:00-03:00",
    "priceCents": 10000,
    "availableSeats": 2
  }
]
```

`POST /api/partner/events/:eventId/purchases`, com os dois campos obrigatórios. Campos extras são ignorados.

```json
{ "buyerEmail": "ana@example.com", "cardNumber": "4000000000000001" }
```

```json
{ "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "status": "pending" }
```

`GET /api/partner/tickets/:ticketId`

```json
{ "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "eventId": "evt_8f2k", "status": "confirmed", "checkedIn": false }
```
