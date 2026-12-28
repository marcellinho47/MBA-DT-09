import type { Pool } from 'pg';
import type { User } from '../../../auth.ts';
import type { Html } from '../../../html.ts';
import type { Event } from '../events.ts';

/** O que uma seção devolve. null não ocupa espaço na página. */
export type SectionContent = Html | null | Promise<Html | null>;

type PageContext = {
  event: Event;
  /** Só para consultas: a página é montada depois de qualquer transação da rota. */
  pool: Pool;
  /** Resultado da ação que reexibiu a página. A página já o mostra uma vez; não o repita na seção. */
  message: string | null;
};

/** Seções da gestão. `user` é sempre o dono do evento, que pode estar em qualquer estado. */
export type ManageContext = PageContext & { user: User };

/** Seção da página pública. `user` é null para visitante, e o evento está sempre publicado. */
export type PublicContext = PageContext & { user: User | null };

/** Vitrine: todos os eventos exibidos, para resolver com uma única consulta. */
export type ShowcaseContext = { events: Event[]; pool: Pool };
