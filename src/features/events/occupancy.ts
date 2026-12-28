import type { Db } from '../../db.ts';

/**
 * Vagas ocupadas do evento: ingressos pendentes e confirmados.
 * Provisória: ainda não há ingressos, e a F03 a substitui pela contagem real.
 * Para decidir com o resultado, chame sob a trava do evento (`lockEvent`).
 */
export async function countOccupied(_client: Db, _eventId: string): Promise<number> {
  return 0;
}
