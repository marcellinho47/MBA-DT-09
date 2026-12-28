# F01: Base, contas e acesso (spec)

## Ambiente

- `compose.yml` com `db` (postgres:17-alpine, volume nomeado, healthcheck, sem porta no host) e `app` (imagem própria sobre node:24-alpine, porta `${WEB_PORT:-3000}:3000`, healthcheck em `/health`). Nome padrão do projeto: `catraca`.
- `scripts/up.sh`: `docker compose up -d --build --wait`. O `app` aplica migrações e seed antes de escutar.
- `scripts/down.sh`: `docker compose down --remove-orphans`. O volume é mantido.
- `scripts/gates.sh`: usa `compose.test.yml` com projeto próprio (`${COMPOSE_PROJECT_NAME:-catraca}-gates`), banco em `tmpfs`, sem portas no host. Roda typecheck e testes em paralelo, devolve código diferente de zero se qualquer um falhar e sempre limpa o próprio ambiente.
- Os scripts funcionam chamados de qualquer diretório.
- `.gitattributes` força LF. Dependências fixadas por `package-lock.json`, instaladas com `npm ci`.

## Configuração

| Variável | Padrão no compose |
|---|---|
| `DATABASE_URL` | banco do compose |
| `PARTNER_API_KEY` | `catraca-partner-key` |
| `GATEWAY_MODE` | `simulated` |
| `GATEWAY_DELAY_SCALE` | `1` (menor que 1 só em testes) |

Sem arquivo `.env` obrigatório.

## Banco

- `users`: `id` (texto, prefixo `usr_`), `name`, `email` (único, normalizado em minúsculas), `password_hash` (scrypt com sal), `role` (`organizer` ou `participant`), `created_at`.
- `sessions`: `token_hash` (SHA-256 do token), `user_id`, `expires_at`.
- Executor de migrações com tabela `schema_migrations` e advisory lock.
- Seed idempotente (`ON CONFLICT`): organizadores A e B e um participante.

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `orga@catraca.test` | `catraca-a` |
| Organizador B | `orgb@catraca.test` | `catraca-b` |
| Participante | `ana@catraca.test` | `catraca-p` |

## Rotas

| Rota | Comportamento |
|---|---|
| `GET /health` | 200 após banco pronto |
| `GET /` | Página inicial provisória; a F02 a substitui pela vitrine |
| `GET/POST /cadastro` | Cria sempre participante e já entra; ignora `role` enviado |
| `GET/POST /entrar` | Login; credencial errada responde 401 com mensagem genérica |
| `POST /sair` | Encerra a sessão no servidor |
| `GET /organizador` | Provisória; a F02 a substitui pela lista de eventos |

Validação de formulário responde 422, mantém os campos (menos a senha) e mostra o erro. Senha: mínimo 8 caracteres.

## O que esta feature provê

- `buildApp(deps)`: monta o Fastify sem escutar, para uso em testes com `inject`.
- `withTransaction(pool, fn)`.
- `newId(prefix)`.
- `html` (template com escape) e `layout`.
- `request.user` e `requireRole(role)`. Visitante em área restrita: redireciona para `/entrar`. Papel errado: 403 sem dados.
- Apoio de testes: banco limpo por arquivo de teste e login por helper, permitindo arquivos em paralelo.

## Segurança

Cookie de sessão `HttpOnly`, `SameSite=Lax`, `Path=/`. POST com cabeçalho `Origin` de outro host responde 403, exceto em `/api/`. Erro 500 não expõe detalhes.
