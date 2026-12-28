import type { FeaturePlugin } from '../../app.ts';
import { requireRole } from '../../auth.ts';
import { loadOwnedEvent } from '../events/events.ts';
import { sendManagePage } from '../events/pages.ts';
import { cancelEvent } from './cancellation.ts';

export const cancellation: FeaturePlugin = async (app, { pool }) => {
  app.post('/organizador/eventos/:id/cancelar', { onRequest: requireRole('organizer') }, async (request, reply) => {
    const { id } = await loadOwnedEvent(pool, request);
    const { event, failure } = await cancelEvent(pool, id);
    return sendManagePage(request, reply, pool, event, failure ?? {
      message: 'O evento foi cancelado e os ingressos foram atualizados.',
    });
  });
};
