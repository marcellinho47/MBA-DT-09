import { randomUUID } from 'node:crypto';

/** newId('usr') devolve 'usr_' seguido de 32 caracteres hexadecimais. */
export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll('-', '')}`;
}
