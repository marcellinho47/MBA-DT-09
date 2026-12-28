import type { FeaturePlugin } from '../../app.ts';
import { requireRole } from '../../auth.ts';
import { loadOwnedEvent } from '../events/events.ts';
import { sendManagePage } from '../events/pages.ts';
import { checkIn, checkInMessages } from './checkin.ts';

/** Sem `formField`: remover o caractere nulo poderia transformar um código inválido em válido. */
function readCode(body: unknown): string {
  const code = (body as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'string' ? code : '';
}

export const checkin: FeaturePlugin = async (app, { pool }) => {
  app.post('/organizador/eventos/:id/check-in', { onRequest: requireRole('organizer') }, async (request, reply) => {
    const { id } = await loadOwnedEvent(pool, request);
    const { event, result } = await checkIn(pool, id, readCode(request.body));
    return sendManagePage(request, reply, pool, event, { message: checkInMessages[result] });
  });
};
