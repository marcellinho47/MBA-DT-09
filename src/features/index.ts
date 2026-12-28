import type { FeaturePlugin } from '../app.ts';
import { accounts } from './accounts/routes.ts';
import { home } from './home/routes.ts';

/** Cada feature acrescenta aqui o próprio plugin. */
export const features: FeaturePlugin[] = [
  accounts,
  home,
];
