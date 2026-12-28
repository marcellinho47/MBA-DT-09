import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyPluginAsync,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import type { Pool } from 'pg';
import { installAuth } from './auth.ts';
import type { Config } from './config.ts';
import { features } from './features/index.ts';
import { html } from './html.ts';
import { sendPage } from './layout.ts';

export type AppDeps = { pool: Pool; config: Config; logger?: boolean };

/** Plugin de feature: registra as próprias rotas e recebe as dependências da aplicação. */
export type FeaturePlugin = FastifyPluginAsync<AppDeps>;

function isForeignOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (origin === undefined) return false;
  return !URL.canParse(origin) || new URL(origin).host !== host;
}

/** Monta a aplicação sem escutar. Quem chama é dono do pool e o encerra. */
export function buildApp(deps: AppDeps): FastifyInstance {
  // Id longo demais é id inexistente: chega à rota e recebe o 404 dela, não o 414 do roteador.
  const app = Fastify({ logger: deps.logger ?? false, routerOptions: { maxParamLength: 5000 } });

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(String(body))));
  });

  installAuth(app, deps.pool);

  app.addHook('onRequest', async (request, reply) => {
    if (request.method !== 'POST' || request.url.startsWith('/api/')) return;
    if (isForeignOrigin(request.headers.origin, request.headers.host)) {
      return sendPage(request, reply, 'Requisição recusada', html`<p>Origem não permitida.</p>`, 403);
    }
  });

  const sendNotFound = (request: FastifyRequest, reply: FastifyReply) =>
    sendPage(request, reply, 'Página não encontrada', html`<p>O endereço não existe.</p>`, 404);

  app.setNotFoundHandler(sendNotFound);

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status === 404) return sendNotFound(request, reply);
    if (status >= 400 && status < 500) {
      return sendPage(request, reply, 'Requisição inválida', html`<p>Não foi possível entender a requisição.</p>`, status);
    }
    request.log.error(error);
    return sendPage(request, reply, 'Erro interno', html`<p>Algo deu errado. Tente novamente.</p>`, 500);
  });

  app.get('/health', async () => {
    await deps.pool.query('SELECT 1');
    return { status: 'ok' };
  });

  for (const feature of features) app.register(feature, deps);

  return app;
}
