# F03: Compra, gateway e meus ingressos (spec)

## Banco (`003_tickets.sql`)

- `tickets`: `id` (prefixo `tkt_`), `code` (único, 8 caracteres maiúsculos sem ambíguos, gerado com aleatoriedade criptográfica), `event_id`, `user_id` (nulo para vendas da API), `buyer_email`, `channel` (`web`, `partner`), `price_cents`, `status` (`pending`, `confirmed`, `declined`, `cancelled`, `refunded`), `checked_in_at`, `created_at`.
- `payments`: `ticket_id` (chave), `outcome` (`approved`, `declined`), `due_at`, `processed_at`. É a fila do gateway simulado. **O número do cartão não é gravado nem registrado em log.**
- Índices por `(event_id, status)` e por `due_at` dos não processados.

## Compra: `purchaseTicket(deps, input)`

Entrada: evento, comprador, canal e cartão. Resultado discriminado: `ok` com o ingresso, `invalid_card`, `event_not_available` ou `sold_out`.

1. Valida o cartão (exatamente 16 dígitos) antes de qualquer gravação.
2. Abre transação e trava a linha do evento.
3. Confere se está publicado.
4. Conta pendentes e confirmados; sem vaga, `sold_out`.
5. Insere ingresso, com o preço lido sob a trava, e o pagamento na mesma transação.

Evento publicado cujo início já passou continua à venda: a R02 só exclui rascunho e cancelado.

A trava serializa as compras de um mesmo evento, então as ocupadas nunca passam da lotação. Edição de lotação e cancelamento usam a mesma trava.

## Gateway simulado

| Final | Resultado | Prazo |
|---|---|---|
| 0001 | aprovado | 2 a 5 s |
| 0002 | recusado | 2 a 5 s |
| 0003 | aprovado | 30 a 40 s |
| 0004 | recusado | 30 a 40 s |
| outros | recusado | 2 a 5 s |

O critério exige confirmação em até 5 s **incluindo o processamento**. Por isso o prazo rápido é sorteado entre 2,2 e 3,2 s, e o lento entre 31,5 e 37 s. A folga nas pontas absorve o processamento e pequenos ajustes de relógio da máquina virtual do Docker. O worker consulta a fila a cada 250 ms.

O prazo é multiplicado por `GATEWAY_DELAY_SCALE`.

## Worker

- Pega pagamentos vencidos com `FOR UPDATE SKIP LOCKED`, em lotes, e marca `processed_at`.
- Atualiza o ingresso com `WHERE status = 'pending'`; se não estiver mais pendente, só marca o pagamento.
- Não precisa travar o evento: aprovar não muda as ocupadas e recusar só libera vaga.
- Erro em um ciclo é registrado e não derruba o worker. No encerramento, termina o ciclo atual.
- O estado está no banco, então o reinício não perde pagamento.

## Rotas

| Rota | Comportamento |
|---|---|
| Seção de compra em `/eventos/:id` | Vagas e formulário do cartão; sem vaga, `Ingressos esgotados`; visitante vê link para entrar |
| `POST /eventos/:id/comprar` | Só participante; sucesso redireciona para `/meus-ingressos`; esgotado responde 409 com a mensagem |
| `GET /meus-ingressos` | Evento, status (rótulo) e código, só do próprio participante |

A vitrine também mostra `Ingressos esgotados` nos eventos sem vaga.

## O que esta feature provê

`purchaseTicket`, `countOccupied` real (substitui a provisória da F02), `availableSeats`, tipo `Ticket`, rótulos de status, e `checked_in_at`, que a F05 grava e a F06 lê.
