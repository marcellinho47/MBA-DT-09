import type { FeaturePlugin } from '../../app.ts';
import { requireRole } from '../../auth.ts';
import { html } from '../../html.ts';
import { sendPage } from '../../layout.ts';

/** Páginas provisórias: a F02 as substitui pela vitrine e pela lista de eventos. */
export const home: FeaturePlugin = async (app) => {
  app.get('/', async (request, reply) =>
    sendPage(request, reply, 'Eventos', html`<p>Nenhum evento à venda.</p>`),
  );

  app.get('/organizador', { onRequest: requireRole('organizer') }, async (request, reply) =>
    sendPage(request, reply, 'Área do organizador', html`<p>Nenhum evento criado.</p>`),
  );
};
