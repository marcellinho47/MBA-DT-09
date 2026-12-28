# Catraca

MVP de venda de ingressos para eventos pequenos, construído em modo agente: vitrine, área do organizador, check-in, painel e API de parceiros.

## Como rodar

**Pré-requisitos:** Docker com Compose v2 e Git. Nada além disso: Node e Postgres rodam em container. A porta 3000 precisa estar livre.

| Ação | Comando |
|---|---|
| Subir, com migrações e seed | `./scripts/up.sh` |
| Derrubar | `./scripts/down.sh` |
| Gates (typecheck e testes) | `./scripts/gates.sh` |

- Não há `.env` a criar nem chave de pagamento: o gateway é simulado por padrão.
- Derrubar mantém os dados, que voltam na próxima subida. Para começar do zero, rode `docker compose down --volumes`.
- Para usar outra porta: `WEB_PORT=3100 ./scripts/up.sh`.

## Endereços

| Nome | Endereço |
|---|---|
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000, com rotas em `/api/partner` |

```sh
export WEB=http://localhost:3000 API=http://localhost:3000 KEY=catraca-partner-key
curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"
```

## Credenciais

Criadas pela seed, só para uso local.

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `orga@catraca.test` | `catraca-a` |
| Organizador B | `orgb@catraca.test` | `catraca-b` |
| Participante | `ana@catraca.test` | `catraca-p` |

Chave de parceiro (`X-Api-Key`): `catraca-partner-key`

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD | [docs/PRD.md](docs/PRD.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| Guia dos agentes | [AGENTS.md](AGENTS.md) |

Cada pasta de feature tem `spec.md`, `plan.md`, `contract.md` e os relatórios em `reports/`.

| Feature | Pasta | Wave | PR |
|---|---|---|---|
| F01 Base, contas e acesso | [docs/features/F01](docs/features/F01) | 1 | [#1](https://github.com/marcellinho47/MBA-DT-09/pull/1) |
| F02 Eventos e vitrine | [docs/features/F02](docs/features/F02) | 2 | [#2](https://github.com/marcellinho47/MBA-DT-09/pull/2) |
| F03 Compra, gateway e meus ingressos | [docs/features/F03](docs/features/F03) | 3 | [#3](https://github.com/marcellinho47/MBA-DT-09/pull/3) |
| F04 API de parceiros | [docs/features/F04](docs/features/F04) | **4, paralela** | [#6](https://github.com/marcellinho47/MBA-DT-09/pull/6) |
| F05 Check-in | [docs/features/F05](docs/features/F05) | **4, paralela** | [#4](https://github.com/marcellinho47/MBA-DT-09/pull/4) |
| F06 Cancelamento e painel | [docs/features/F06](docs/features/F06) | **4, paralela** | [#5](https://github.com/marcellinho47/MBA-DT-09/pull/5) |

**Wave paralela:** F04, F05 e F06 foram implementadas ao mesmo tempo, cada uma em seu worktree e branch, a partir do mesmo commit da `main`.

## Decisões

### Stack

TypeScript no Node 24, Fastify, PostgreSQL 17 e HTML renderizado no servidor.

- **PostgreSQL** dá transação e trava de linha, que sustentam a regra de lotação.
- **TypeScript** denuncia incompatibilidades entre features escritas por agentes diferentes. O Node executa os arquivos direto, sem etapa de build.
- **HTML no servidor** basta: design não é avaliado e recarregar a página é suficiente para ver o status novo.
- **SQL puro com `pg`** deixa as travas explícitas no código.

### Lotação sob compras simultâneas (R07)

Toda compra abre uma transação e trava a linha do evento com `SELECT ... FOR UPDATE`. Só depois, em um comando separado, conta os ingressos pendentes e confirmados, e então insere o novo. As compras de um mesmo evento passam uma por vez; as de eventos diferentes não se bloqueiam.

Vitrine e API usam a mesma função (`purchaseTicket`). Edição de lotação, check-in e cancelamento usam a mesma trava, na mesma ordem: evento primeiro, ingressos depois.

A regra é provada por testes automatizados de rajada em rodadas repetidas (30 compras para 5 vagas), por disputas entre vitrine e API e entre compra e redução de lotação, e pelos relatórios de avaliação.

### Resposta assíncrona do gateway

A compra grava, na mesma transação, o ingresso pendente e um registro na tabela `payments`, com o resultado e a hora em que o gateway vai responder. A requisição termina aí.

Um worker no próprio processo consulta os vencidos a cada 250 ms, com `FOR UPDATE SKIP LOCKED`, e atualiza o ingresso **somente se ele ainda estiver pendente**. Por isso, uma resposta que chega depois do cancelamento não muda nada. Como a fila está no banco, reiniciar a aplicação não perde pagamento. O número do cartão não é gravado.

### Avaliação isolada do implementador

- Cada feature foi implementada por um subagente e avaliada por outro, novo e de contexto vazio, que recebeu o commit, o contrato e a instrução de tentar reprovar, sem o relato de quem implementou.
- O avaliador trabalhou em um clone limpo, com ambiente Docker próprio, e não corrigiu código.
- Cada avaliação gerou um relatório novo, nunca alterado depois do commit.
- F04, F05 e F06 foram avaliadas duas vezes: na própria branch e, depois dos merges, na `main`, para cobrir os critérios em que as features se encontram.
