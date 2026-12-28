# F01: Contrato

## Pré-requisitos

Docker e Git, clone limpo do commit avaliado e porta livre. `$WEB` é o endereço informado pela subida. Use `COMPOSE_PROJECT_NAME` e `WEB_PORT` próprios.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| C01 | `./scripts/up.sh` em clone limpo, sem `.env` | Código 0; `GET $WEB/health` responde 200 |
| C02 | Login em `$WEB/entrar` com as três contas da seed | As três entram |
| C03 | Subir de novo com o ambiente no ar e consultar `users` | Sem erro; uma linha por conta da seed |
| C04 | `./scripts/down.sh` | Porta não responde; nenhum container do projeto em `docker ps -a` |
| C05 | `./scripts/up.sh` depois do C04 | Sobe sem erro; logins da seed funcionam |
| C06 | `./scripts/gates.sh` | Código 0; a saída mostra typecheck e testes executados; nenhum container sobra |
| C07 | Introduzir erro de tipo e, separadamente, teste falho em cópia descartável | Os gates terminam com código diferente de zero nos dois casos |
| C08 | Cadastrar participante novo, sair e entrar | Funciona; após sair, o cookie antigo não autentica |
| C09 | Cadastrar e-mail existente, variando maiúsculas | Rejeitado; nenhuma conta nova |
| C10 | Entrar com senha errada e com e-mail inexistente | 401 com a mesma mensagem |
| C11 | Cadastrar enviando `role=organizer` | A conta criada é participante |
| C12 | `GET /organizador` sem sessão e como participante | Redireciona para `/entrar`; 403 |
| C13 | Cadastrar nome `<script>alert(1)</script>` e abrir página com o nome | O HTML contém o texto escapado |

## Mapeamento

| Critério do PRD | Itens |
|---|---|
| F01-AC1 | C01, C02, C03, C05 |
| F01-AC2 | C04 |
| F01-AC3 | C06, C07 |
| F01-AC4 | C08, C09, C10, C13 |
| F01-AC5 | C02, C11 |
| F01-AC6 | C12 |
