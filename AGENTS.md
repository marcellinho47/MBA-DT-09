# AGENTS.md

Porta de entrada dos agentes que trabalham na Catraca, um MVP de venda de ingressos.

## Comandos

| Ação | Comando |
|---|---|
| Subir (com migrações e seed) | `./scripts/up.sh` |
| Derrubar | `./scripts/down.sh` |
| Gates (tipos e testes) | `./scripts/gates.sh` |

Só Docker e Git são necessários. Nada roda com Node instalado na máquina.

Para usar mais de um ambiente ao mesmo tempo (worktrees), defina valores próprios:
`COMPOSE_PROJECT_NAME=catraca-f04 WEB_PORT=3104 ./scripts/up.sh`. Os três scripts respeitam essas variáveis.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD | `docs/PRD.md` |
| Spec, plano e contrato | `docs/features/<ID>/spec.md`, `plan.md`, `contract.md` |
| Relatórios de avaliação | `docs/features/<ID>/reports/NN.md` |
| Estado do projeto | `docs/state.json` |

## Stack

Node 24 executando TypeScript direto (type stripping, sem build), Fastify 5, `pg` com SQL puro, PostgreSQL 17, HTML renderizado no servidor, `node:test`.

## Regras de código

- Só sintaxe TypeScript apagável: sem `enum`, `namespace` ou parameter properties. Imports relativos com extensão `.ts`.
- Cada feature vive em `src/features/<nome>/` e registra as próprias rotas como plugin. Não altere outra feature além do que a sua spec permite.
- Migrações em `migrations/NNN_nome.sql`, só adicionadas, nunca editadas depois do merge.
- Todo valor inserido em HTML passa pelo escape do helper `html`.
- Dinheiro é inteiro em centavos. Datas no banco são `timestamptz`; a interface usa `America/Sao_Paulo`.
- Textos fixados pelo PRD (mensagens, rótulos, códigos de erro) são literais.

## Invariantes de concorrência

- Toda operação que muda vagas, lotação ou estado do evento abre transação e trava **primeiro a linha do evento** (`SELECT ... FOR UPDATE`), depois os ingressos.
- A resposta do gateway só altera ingresso que ainda está `pending`.
- Transação usa um único client do pool, liberado em `finally`.

## Regras de processo

- Quem implementa não avalia. O avaliador é um agente novo, que recebe o contrato e o commit, e não corrige código.
- Relatório commitado nunca é alterado. Nova avaliação gera novo arquivo.
- Testes nunca são removidos nem afrouxados para passar.
- Scripts de shell são POSIX `sh`, com fim de linha LF e permissão de execução no Git.
- Não use `docker system prune` nem mexa em containers de outros projetos.
