import type { Html } from '../../../html.ts';
import type { ShowcaseContext } from './context.ts';

/**
 * Aviso por evento na vitrine, por id do evento. É chamado uma vez por página.
 * Vazio até a F03, que o usa para os eventos sem vaga.
 */
export async function render(_ctx: ShowcaseContext): Promise<Map<string, Html>> {
  return new Map();
}
