import { html } from '../../../html.ts';
import type { ManageContext, SectionContent } from './context.ts';

/** Botão de cancelamento na página de gestão, só em evento publicado. */
export function render({ event }: ManageContext): SectionContent {
  if (event.status !== 'published') return null;
  return html`<h2>Cancelar evento</h2>
<p>O cancelamento é irreversível: o evento sai da venda, os ingressos confirmados são estornados e os pendentes são cancelados.</p>
<form method="post" action="/organizador/eventos/${event.id}/cancelar"><button type="submit">Cancelar evento</button></form>`;
}
