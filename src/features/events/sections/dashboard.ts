import { html, type Html } from '../../../html.ts';
import { formatPrice } from '../format.ts';
import type { ManageContext } from './context.ts';

/** Colunas de count() e sum(), que o pg devolve como texto por serem de 64 bits. */
type Totals = Record<'confirmed' | 'pending' | 'checkedIn' | 'available' | 'revenueCents' | 'refunded', string>;

/** Painel de números do evento, somando todos os canais. Uma só consulta mantém os números coerentes entre si. */
export async function render({ event, pool }: ManageContext): Promise<Html> {
  const { rows } = await pool.query<Totals>(
    `SELECT count(*) FILTER (WHERE t.status = 'confirmed') AS confirmed,
            count(*) FILTER (WHERE t.status = 'pending') AS pending,
            count(*) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL) AS "checkedIn",
            CASE WHEN e.status = 'cancelled' THEN 0
                 ELSE e.capacity - count(*) FILTER (WHERE t.status IN ('pending', 'confirmed')) END AS available,
            coalesce(sum(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0) AS "revenueCents",
            count(*) FILTER (WHERE t.status = 'refunded') AS refunded
     FROM events e LEFT JOIN tickets t ON t.event_id = e.id
     WHERE e.id = $1
     GROUP BY e.id`,
    [event.id],
  );
  const totals = rows[0]!;
  return html`<h2>Painel</h2>
<ul>
<li>Confirmados: ${totals.confirmed}</li>
<li>Pendentes: ${totals.pending}</li>
<li>Check-ins: ${totals.checkedIn}</li>
<li>Vagas disponíveis: ${totals.available}</li>
<li>Receita: ${formatPrice(Number(totals.revenueCents))}</li>
<li>Estornados: ${totals.refunded}</li>
</ul>`;
}
