# F02: Eventos e vitrine (spec)

## Banco (`002_events.sql`)

`events`: `id` (prefixo `evt_`), `organizer_id`, `name`, `starts_at` (timestamptz), `venue`, `capacity` (inteiro, CHECK >= 1), `price_cents` (inteiro, CHECK > 0), `status` (`draft`, `published`, `cancelled`), `created_at`.

A transição para `cancelled` é da F06. A F02 já respeita esse estado.

## Rotas

| Rota | Comportamento |
|---|---|
| `GET /` | Vitrine: só `published`, com nome, data, local, preço e link |
| `GET /eventos/:id` | Página pública do evento; 404 se não publicado |
| `GET /organizador` | Só os eventos do organizador logado |
| `GET/POST /organizador/eventos/novo` | Criação, sempre como rascunho |
| `GET /organizador/eventos/:id` | Página de gestão |
| `POST /organizador/eventos/:id/editar` | Edição |
| `POST /organizador/eventos/:id/publicar` | Rascunho para publicado |

## Decisões

- Evento inexistente e evento de outro organizador respondem o mesmo 404, sem dados.
- Preço digitado em reais (`100`, `100,00`, `150.00`), convertido para centavos sem ponto flutuante; mais de duas casas é inválido. Lotação é inteiro dentro do limite do Postgres.
- Data em `datetime-local`, interpretada em `America/Sao_Paulo`. Início precisa ser posterior ao agora do servidor. Datas impossíveis são inválidas.
- Erro de validação responde 422, mantém os campos e identifica o problema.
- Publicar exige início no futuro. Publicar de novo um evento publicado não muda nada; cancelado é rejeitado com 409.
- Edição trava a linha do evento, reconfere estado e lotação dentro da transação. Cancelado responde 409 e a página não mostra o formulário.
- A checagem "lotação não menor que as ocupadas" usa a função `countOccupied(client, eventId)`, que nesta feature devolve 0 e a F03 implementa.

## O que esta feature provê

- `loadOwnedEvent(request)`: devolve o evento do organizador logado ou encerra em 404.
- `lockEvent(client, eventId)`: `SELECT ... FOR UPDATE`.
- Tipo `Event` e formatadores de preço e data.
- Pontos de extensão, com **um arquivo por seção**, para F03, F05 e F06 não editarem as mesmas linhas:
  - gestão: `src/features/events/sections/{dashboard,checkin,cancel}.ts`, cada um exportando `render(ctx)`, vazio por padrão;
  - página pública: `src/features/events/sections/purchase.ts`, vazio por padrão.
