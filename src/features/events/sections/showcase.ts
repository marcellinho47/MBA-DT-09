import { html, type Html } from '../../../html.ts';
import { availableSeatsByEvent, soldOutMessage } from '../occupancy.ts';
import type { ShowcaseContext } from './context.ts';

/** Aviso por evento na vitrine, por id do evento. É chamado uma vez por página. */
export async function render({ events, pool }: ShowcaseContext): Promise<Map<string, Html>> {
  const notices = new Map<string, Html>();
  for (const [eventId, available] of await availableSeatsByEvent(pool, events.map((event) => event.id))) {
    if (available === 0) notices.set(eventId, html`<br><strong>${soldOutMessage}</strong>`);
  }
  return notices;
}
