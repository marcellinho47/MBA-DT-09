# F05: Check-in (spec)

Plugin em `src/features/checkin/` e seção `src/features/events/sections/checkin.ts`.

## Rota

`POST /organizador/eventos/:id/check-in`, com `code`. Exige o dono do evento (`loadOwnedEvent`). Reexibe a página de gestão com a mensagem.

## Regra

A primeira situação verdadeira define a mensagem:

1. Código inexistente ou de outro evento: `Ingresso inválido para este evento`
2. Evento cancelado: `Evento cancelado`
3. Status diferente de confirmado: `Ingresso não confirmado`
4. Já passou pelo check-in: `Ingresso já utilizado`
5. Caso contrário: `Entrada liberada`

## Decisões

- O código é normalizado: sem espaços nas pontas e em maiúsculas.
- Transação trava o evento e depois o ingresso, relê o estado sob a trava e só então grava `checked_in_at`. Assim, check-in simultâneo a outro check-in ou ao cancelamento não libera entrada indevida.
- O campo continua visível em evento cancelado, e a lista acima se aplica.
- Em rascunho, o campo não aparece; o POST segue a mesma lista.
- A resposta mostra uma única mensagem de resultado.
