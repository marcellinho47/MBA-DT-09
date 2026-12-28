# F03: Plano

1. Migração `003_tickets.sql`, tipos e rótulos.
2. `countOccupied` e `availableSeats`, ligados à edição de lotação da F02.
3. `purchaseTicket` com trava do evento.
4. Regras do gateway simulado e worker, iniciado e encerrado com a aplicação.
5. Seção de compra, rota de compra e "Meus ingressos".
6. Testes de regra: resultados e prazos do gateway, código, preço, vaga liberada.
7. Testes de concorrência em rodadas: compra contra compra e compra contra redução de lotação.
8. Teste de recuperação de pagamento pendente por um worker novo.
9. Gates.
