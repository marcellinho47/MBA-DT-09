import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FeaturePlugin } from '../../app.ts';
import { requireRole } from '../../auth.ts';
import {
  createEvent,
  eventIdParam,
  findEvent,
  listOrganizerEvents,
  listPublishedEvents,
  loadOwnedEvent,
  publishEvent,
  updateEvent,
  type ChangeResult,
} from './events.ts';
import { sendEventPage, sendManagePage, sendNewEventPage, sendOrganizerPage, sendShowcase } from './pages.ts';
import { readEventFields, validateEvent, type EventFields } from './validation.ts';

export const events: FeaturePlugin = async (app, { pool }) => {
  const organizerOnly = { onRequest: requireRole('organizer') };

  app.get('/', async (request, reply) => sendShowcase(request, reply, pool, await listPublishedEvents(pool)));

  app.get('/eventos/:id', async (request, reply) =>
    sendEventPage(request, reply, pool, await findEvent(pool, eventIdParam(request))),
  );

  app.get('/organizador', organizerOnly, async (request, reply) =>
    sendOrganizerPage(request, reply, await listOrganizerEvents(pool, request.user!.id)),
  );

  app.get('/organizador/eventos/novo', organizerOnly, async (request, reply) => sendNewEventPage(request, reply));

  app.post('/organizador/eventos/novo', organizerOnly, async (request, reply) => {
    const fields = readEventFields(request.body);
    const { input, errors } = validateEvent(fields);
    if (errors) return sendNewEventPage(request, reply, fields, errors);
    return reply.redirect(`/organizador/eventos/${await createEvent(pool, request.user!.id, input)}`, 303);
  });

  app.get('/organizador/eventos/:id', organizerOnly, async (request, reply) =>
    sendManagePage(request, reply, pool, await loadOwnedEvent(pool, request)),
  );

  // Endereços de envio abertos direto (histórico, link copiado) levam à página correspondente.
  for (const action of ['editar', 'publicar', 'cancelar', 'check-in']) {
    app.get(`/organizador/eventos/:id/${action}`, organizerOnly, async (request, reply) =>
      reply.redirect(`/organizador/eventos/${encodeURIComponent(eventIdParam(request))}`),
    );
  }
  app.get('/eventos/:id/comprar', async (request, reply) =>
    reply.redirect(`/eventos/${encodeURIComponent(eventIdParam(request))}`),
  );

  /** Falha reexibe a gestão com o problema; sucesso volta para ela. */
  function answerChange(
    request: FastifyRequest,
    reply: FastifyReply,
    { event, failure }: ChangeResult,
    fields?: EventFields,
  ): Promise<FastifyReply> | FastifyReply {
    if (failure) return sendManagePage(request, reply, pool, event, { ...failure, fields });
    return reply.redirect(`/organizador/eventos/${event.id}`, 303);
  }

  app.post('/organizador/eventos/:id/editar', organizerOnly, async (request, reply) => {
    const { id } = await loadOwnedEvent(pool, request);
    const fields = readEventFields(request.body);
    return answerChange(request, reply, await updateEvent(pool, id, validateEvent(fields)), fields);
  });

  app.post('/organizador/eventos/:id/publicar', organizerOnly, async (request, reply) => {
    const { id } = await loadOwnedEvent(pool, request);
    return answerChange(request, reply, await publishEvent(pool, id));
  });
};
