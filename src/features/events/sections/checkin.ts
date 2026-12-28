import { html } from '../../../html.ts';
import type { ManageContext, SectionContent } from './context.ts';

/** Campo de check-in na página de gestão. Rascunho não vende, então não o mostra. */
export function render({ event }: ManageContext): SectionContent {
  if (event.status === 'draft') return null;
  return html`<h2>Check-in</h2>
<form method="post" action="/organizador/eventos/${event.id}/check-in">
<label>Código do ingresso <input name="code" autocomplete="off" required></label>
<button type="submit">Validar código</button>
</form>`;
}
