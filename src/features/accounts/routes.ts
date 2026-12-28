import type { FeaturePlugin } from '../../app.ts';
import { endSession, startSession } from '../../auth.ts';
import { formField } from '../../forms.ts';
import { html, type Html } from '../../html.ts';
import { sendPage } from '../../layout.ts';
import { authenticate, createParticipant, normalizeEmail, validateSignup } from './accounts.ts';

function errorList(errors: string[]): Html | false {
  return errors.length > 0 && html`<ul class="error" role="alert">${errors.map((error) => html`<li>${error}</li>`)}</ul>`;
}

function signupForm(values: { name: string; email: string }, errors: string[] = []): Html {
  return html`${errorList(errors)}
<form method="post" action="/cadastro">
<label>Nome <input name="name" value="${values.name}" autocomplete="name" maxlength="200" required></label>
<label>E-mail <input name="email" type="email" value="${values.email}" autocomplete="email" maxlength="254" required></label>
<label>Senha (mínimo de 8 caracteres) <input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
<button type="submit">Criar conta</button>
</form>`;
}

function loginForm(email: string, errors: string[] = []): Html {
  return html`${errorList(errors)}
<form method="post" action="/entrar">
<label>E-mail <input name="email" type="email" value="${email}" autocomplete="email" required></label>
<label>Senha <input name="password" type="password" autocomplete="current-password" required></label>
<button type="submit">Entrar</button>
</form>`;
}

export const accounts: FeaturePlugin = async (app, { pool }) => {
  app.get('/cadastro', async (request, reply) =>
    sendPage(request, reply, 'Criar conta', signupForm({ name: '', email: '' })),
  );

  app.post('/cadastro', async (request, reply) => {
    const values = {
      name: formField(request.body, 'name').trim(),
      email: normalizeEmail(formField(request.body, 'email')),
      password: formField(request.body, 'password'),
    };
    const errors = validateSignup(values);
    const userId = errors.length === 0 ? await createParticipant(pool, values) : null;
    if (userId === null) {
      if (errors.length === 0) errors.push('E-mail já cadastrado.');
      return sendPage(request, reply, 'Criar conta', signupForm(values, errors), 422);
    }
    await startSession(pool, reply, userId);
    return reply.redirect('/', 303);
  });

  app.get('/entrar', async (request, reply) => sendPage(request, reply, 'Entrar', loginForm('')));

  app.post('/entrar', async (request, reply) => {
    const email = normalizeEmail(formField(request.body, 'email'));
    const user = await authenticate(pool, email, formField(request.body, 'password'));
    if (!user) {
      return sendPage(request, reply, 'Entrar', loginForm(email, ['E-mail ou senha inválidos.']), 401);
    }
    await startSession(pool, reply, user.id);
    return reply.redirect(user.role === 'organizer' ? '/organizador' : '/', 303);
  });

  app.post('/sair', async (request, reply) => {
    await endSession(pool, request, reply);
    return reply.redirect('/', 303);
  });
};
