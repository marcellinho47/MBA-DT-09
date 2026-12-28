import type { FastifyReply, FastifyRequest } from 'fastify';
import type { User } from './auth.ts';
import { html, type Html } from './html.ts';

export function layout(title: string, user: User | null, body: Html): Html {
  return html`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} - Catraca</title>
<style>
body { font-family: system-ui, sans-serif; max-width: 52rem; margin: 0 auto; padding: 1rem; line-height: 1.5; }
nav { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; border-bottom: 1px solid #ccc; padding-bottom: 1rem; }
nav form { margin: 0; }
label { display: block; margin: 0.75rem 0; }
input { display: block; padding: 0.4rem; width: 100%; max-width: 24rem; box-sizing: border-box; }
.error { color: #a00; }
</style>
</head>
<body>
<nav>
<a href="/">Catraca</a>
${user?.role === 'organizer' && html`<a href="/organizador">Área do organizador</a>`}
${user?.role === 'participant' && html`<a href="/meus-ingressos">Meus ingressos</a>`}
${user
  ? html`<span>${user.name}</span>
<form method="post" action="/sair"><button type="submit">Sair</button></form>`
  : html`<a href="/entrar">Entrar</a> <a href="/cadastro">Criar conta</a>`}
</nav>
<main>
<h1>${title}</h1>
${body}
</main>
</body>
</html>`;
}

/** Responde uma página completa, com o usuário da requisição no layout. */
export function sendPage(
  request: FastifyRequest,
  reply: FastifyReply,
  title: string,
  body: Html,
  status = 200,
): FastifyReply {
  return reply
    .code(status)
    .header('cache-control', 'no-store')
    .type('text/html; charset=utf-8')
    .send(layout(title, request.user, body).toString());
}
