import { html, type Html } from '../../../html.ts';
import { availableSeats, soldOutMessage } from '../occupancy.ts';
import type { PublicContext } from './context.ts';

/** Compra na página pública do evento: vagas e, para participante, o formulário do cartão. */
export async function render({ event, user, pool, message }: PublicContext): Promise<Html | null> {
  const available = await availableSeats(pool, event.id);
  if (available === 0) {
    // A página já mostra a mensagem da ação no topo.
    return message === soldOutMessage ? null : html`<p><strong>${soldOutMessage}</strong></p>`;
  }
  return html`<p>Vagas disponíveis: ${available}</p>
${!user && html`<p><a href="/entrar">Entre para comprar</a></p>`}
${user?.role === 'participant' && html`<form method="post" action="/eventos/${event.id}/comprar">
<label>Número do cartão (16 dígitos) <input name="cardNumber" inputmode="numeric" pattern="[0-9]{16}" autocomplete="off" required></label>
<button type="submit">Comprar ingresso</button>
</form>`}`;
}
