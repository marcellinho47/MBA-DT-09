import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import type { FeaturePlugin } from '../../app.ts';
import { listPublishedEvents } from '../events/events.ts';
import { availableSeatsByEvent } from '../events/occupancy.ts';
import { findTicket, purchaseTicket } from '../tickets/tickets.ts';
import { toSaoPauloIso } from './format.ts';
import { isValidApiKey, parsePurchase } from './requests.ts';

const errorStatus = {
  unauthorized: 401,
  invalid_request: 422,
  not_found: 404,
  event_not_available: 404,
  ticket_not_found: 404,
  sold_out: 409,
  internal_error: 500,
};

function sendError(reply: FastifyReply, error: keyof typeof errorStatus): FastifyReply {
  return reply.code(errorStatus[error]).send({ error });
}

/** Parâmetro da rota. O caractere nulo, que o PostgreSQL não aceita, vira um que nenhum id contém. */
function idParam(request: FastifyRequest, name: string): string {
  return (request.params as Record<string, string>)[name]!.replaceAll('\0', '\uFFFD');
}

const partnerRoutes: FeaturePlugin = async (api, { pool, config }) => {
  // Só JSON: sem estes parsers, os outros tipos caem no tratador de erro.
  api.removeContentTypeParser(['application/x-www-form-urlencoded', 'text/plain']);

  // Os tratadores globais respondem HTML; aqui tudo é JSON.
  api.setNotFoundHandler((_request, reply) => sendError(reply, 'not_found'));
  api.setErrorHandler<FastifyError>((error, request, reply) => {
    if (request.is404) return sendError(reply, 'not_found');
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) return sendError(reply, 'invalid_request');
    request.log.error(error);
    return sendError(reply, 'internal_error');
  });

  // Antes de ler o corpo; vale também para as rotas inexistentes sob o prefixo.
  api.addHook('onRequest', async (request, reply) => {
    if (!isValidApiKey(request.headers['x-api-key'], config.partnerApiKey)) return sendError(reply, 'unauthorized');
  });

  api.get('/events', async () => {
    const events = await listPublishedEvents(pool);
    const seats = await availableSeatsByEvent(pool, events.map(({ id }) => id));
    return events.map(({ id, name, startsAt, priceCents }) => ({
      id,
      name,
      startsAt: toSaoPauloIso(startsAt),
      priceCents,
      availableSeats: seats.get(id) ?? 0,
    }));
  });

  api.post('/events/:eventId/purchases', async (request, reply) => {
    const purchase = parsePurchase(request.body);
    if (!purchase) return sendError(reply, 'invalid_request');
    const sale = await purchaseTicket({ pool, config }, {
      eventId: idParam(request, 'eventId'),
      buyer: { userId: null, email: purchase.buyerEmail },
      channel: 'partner',
      cardNumber: purchase.cardNumber,
    });
    if (sale.result !== 'ok') {
      return sendError(reply, sale.result === 'invalid_card' ? 'invalid_request' : sale.result);
    }
    const { id, code, status } = sale.ticket;
    return reply.code(202).send({ ticketId: id, code, status });
  });

  api.get('/tickets/:ticketId', async (request, reply) => {
    const ticket = await findTicket(pool, idParam(request, 'ticketId'));
    if (!ticket) return sendError(reply, 'ticket_not_found');
    const { id, code, eventId, status, checkedInAt } = ticket;
    return { ticketId: id, code, eventId, status, checkedIn: checkedInAt !== null };
  });
};

export const partnerApi: FeaturePlugin = async (app, deps) => {
  app.register(partnerRoutes, { ...deps, prefix: '/api/partner' });
};
