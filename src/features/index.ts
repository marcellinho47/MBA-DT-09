import type { FeaturePlugin } from '../app.ts';
import { accounts } from './accounts/routes.ts';
import { cancellation } from './cancellation/routes.ts';
import { events } from './events/routes.ts';
import { tickets } from './tickets/routes.ts';

/** Cada feature acrescenta aqui o próprio plugin. */
export const features: FeaturePlugin[] = [
  accounts,
  events,
  tickets,
  cancellation,
];
