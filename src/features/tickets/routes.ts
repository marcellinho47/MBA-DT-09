import type { FeaturePlugin } from '../../app.ts';
import { requireRole } from '../../auth.ts';
import { formField } from '../../forms.ts';
import { html } from '../../html.ts';
import { sendPage } from '../../layout.ts';
import { eventIdParam, eventNotFound, findEvent } from '../events/events.ts';
import { formatDateTime } from '../events/format.ts';
import { soldOutMessage } from '../events/occupancy.ts';
import { sendEventPage } from '../events/pages.ts';
import { startGatewayWorker } from './gateway.ts';
import { listUserTickets, purchaseTicket, ticketStatusLabels } from './tickets.ts';

export const tickets: FeaturePlugin = async (app, { pool, config }) => {
  const participantOnly = { onRequest: requireRole('participant') };

  // Só com o servidor escutando: `inject`, nos testes, não dispara o worker.
  let stopWorker: (() => Promise<void>) | undefined;
  app.addHook('onListen', async () => {
    stopWorker = startGatewayWorker(pool, (error) => app.log.error(error, 'Falha no ciclo do gateway'));
  });
  app.addHook('onClose', async () => stopWorker?.());

  app.post('/eventos/:id/comprar', participantOnly, async (request, reply) => {
    const eventId = eventIdParam(request);
    const user = request.user!;
    const { result } = await purchaseTicket({ pool, config }, {
      eventId,
      buyer: { userId: user.id, email: user.email },
      channel: 'web',
      cardNumber: formField(request.body, 'cardNumber'),
    });
    if (result === 'ok') return reply.redirect('/meus-ingressos', 303);
    if (result === 'event_not_available') throw eventNotFound();
    const failure = result === 'sold_out'
      ? { status: 409, message: soldOutMessage }
      : { status: 422, message: 'O número do cartão deve ter exatamente 16 dígitos.' };
    return sendEventPage(request, reply, pool, await findEvent(pool, eventId), failure);
  });

  app.get('/meus-ingressos', participantOnly, async (request, reply) => {
    const owned = await listUserTickets(pool, request.user!.id);
    return sendPage(request, reply, 'Meus ingressos', owned.length === 0
      ? html`<p>Nenhum ingresso comprado.</p>`
      : html`<ul>${owned.map((ticket) => html`<li>
${ticket.eventName} - ${formatDateTime(ticket.startsAt)}<br>
Status: ${ticketStatusLabels[ticket.status]}<br>
Código: <code>${ticket.code}</code>
</li>`)}</ul>`);
  });
};
