import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { html, type Html } from '../../html.ts';
import { sendPage } from '../../layout.ts';
import { eventNotFound, type Event, type EventStatus } from './events.ts';
import { formatDateTime, formatPrice, toDateTimeInput, toPriceInput } from './format.ts';
import * as cancel from './sections/cancel.ts';
import * as checkin from './sections/checkin.ts';
import * as dashboard from './sections/dashboard.ts';
import * as purchase from './sections/purchase.ts';
import * as showcase from './sections/showcase.ts';
import type { EventFields } from './validation.ts';

export type PageResult = {
  /** Status HTTP; 200 por padrão. */
  status?: number;
  /** Resultado da ação, mostrado uma vez no topo da página. */
  message?: string;
};

const statusLabels: Record<EventStatus, string> = {
  draft: 'rascunho',
  published: 'publicado',
  cancelled: 'cancelado',
};

const emptyFields: EventFields = { name: '', startsAt: '', venue: '', capacity: '', price: '' };

function messageBox(message: string | undefined): Html | undefined {
  return message === undefined ? undefined : html`<p role="status"><strong>${message}</strong></p>`;
}

function errorList(errors: string[]): Html | false {
  return errors.length > 0 && html`<ul class="error" role="alert">${errors.map((error) => html`<li>${error}</li>`)}</ul>`;
}

function eventForm(action: string, submit: string, fields: EventFields): Html {
  return html`<form method="post" action="${action}">
<label>Nome <input name="name" value="${fields.name}" maxlength="200" required></label>
<label>Início (horário de Brasília) <input name="startsAt" type="datetime-local" value="${fields.startsAt}" required></label>
<label>Local <input name="venue" value="${fields.venue}" maxlength="200" required></label>
<label>Lotação <input name="capacity" type="number" min="1" step="1" value="${fields.capacity}" required></label>
<label>Preço em reais <input name="price" inputmode="decimal" placeholder="100,00" value="${fields.price}" required></label>
<button type="submit">${submit}</button>
</form>`;
}

/**
 * Depois de um envio, troca o endereço da ação pelo da página, sem navegar. Assim, recarregar
 * não reenvia o formulário e o endereço copiado abre a página.
 */
function restoreAddress(request: FastifyRequest, url: string): Html | false {
  return request.method === 'POST' && html`<script>history.replaceState(null, "", "${url}")</script>`;
}

/** Vitrine com os eventos publicados. */
export async function sendShowcase(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  events: Event[],
): Promise<FastifyReply> {
  const notices = await showcase.render({ events, pool });
  const body = events.length === 0
    ? html`<p>Nenhum evento à venda.</p>`
    : html`<ul>${events.map((event) => html`<li>
<a href="/eventos/${event.id}">${event.name}</a><br>
${formatDateTime(event.startsAt)} - ${event.venue} - ${formatPrice(event.priceCents)}
${notices.get(event.id)}
</li>`)}</ul>`;
  return sendPage(request, reply, 'Eventos', body);
}

/** Página pública de um evento. Se não estiver publicado, encerra em 404. */
export async function sendEventPage(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  event: Event | null,
  { status = 200, message }: PageResult = {},
): Promise<FastifyReply> {
  if (event?.status !== 'published') throw eventNotFound();
  const section = await purchase.render({ event, user: request.user, pool, message: message ?? null });
  return sendPage(request, reply, event.name, html`${messageBox(message)}
<p>Data: ${formatDateTime(event.startsAt)}<br>
Local: ${event.venue}<br>
Preço: ${formatPrice(event.priceCents)}</p>
${section}
${restoreAddress(request, `/eventos/${event.id}`)}`, status);
}

/** Lista de eventos do organizador. */
export function sendOrganizerPage(request: FastifyRequest, reply: FastifyReply, events: Event[]): FastifyReply {
  return sendPage(request, reply, 'Área do organizador', html`<p><a href="/organizador/eventos/novo">Criar evento</a></p>
${events.length === 0
  ? html`<p>Nenhum evento criado.</p>`
  : html`<ul>${events.map((event) => html`<li>
<a href="/organizador/eventos/${event.id}">${event.name}</a> - ${formatDateTime(event.startsAt)} - ${statusLabels[event.status]}
</li>`)}</ul>`}`);
}

export function sendNewEventPage(
  request: FastifyRequest,
  reply: FastifyReply,
  fields: EventFields = emptyFields,
  errors: string[] = [],
): FastifyReply {
  return sendPage(
    request,
    reply,
    'Criar evento',
    html`${errorList(errors)}${eventForm('/organizador/eventos/novo', 'Criar evento', fields)}`,
    errors.length > 0 ? 422 : 200,
  );
}

/**
 * Página de gestão, com todas as seções. Quem chama já obteve o evento por
 * `loadOwnedEvent` e encerrou a própria transação; passe o estado atualizado.
 * `errors` e `fields` são do formulário de edição.
 */
export async function sendManagePage(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  event: Event,
  { status = 200, message, errors = [], fields }: PageResult & { errors?: string[]; fields?: EventFields } = {},
): Promise<FastifyReply> {
  const { user } = request;
  if (user?.id !== event.organizerId) throw eventNotFound();

  const ctx = { event, user, pool, message: message ?? null };
  const [dashboardSection, checkinSection, cancelSection] = await Promise.all([
    dashboard.render(ctx),
    checkin.render(ctx),
    cancel.render(ctx),
  ]);
  const url = `/organizador/eventos/${event.id}`;
  const current: EventFields = {
    name: event.name,
    startsAt: toDateTimeInput(event.startsAt),
    venue: event.venue,
    capacity: String(event.capacity),
    price: toPriceInput(event.priceCents),
  };

  return sendPage(request, reply, event.name, html`${messageBox(message)}${errorList(errors)}
<p>Situação: ${statusLabels[event.status]}<br>
Data: ${formatDateTime(event.startsAt)}<br>
Local: ${event.venue}<br>
Lotação: ${event.capacity}<br>
Preço: ${formatPrice(event.priceCents)}</p>
${event.status === 'draft' && html`<form method="post" action="${url}/publicar"><button type="submit">Publicar</button></form>`}
${event.status === 'published' && html`<p><a href="/eventos/${event.id}">Ver página pública</a></p>`}
${dashboardSection}
${checkinSection}
${event.status !== 'cancelled' && html`<h2>Editar evento</h2>
${eventForm(`${url}/editar`, 'Salvar', fields ?? current)}`}
${cancelSection}
${restoreAddress(request, url)}`, status);
}
