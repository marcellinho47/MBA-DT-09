import { createHash, timingSafeEqual } from 'node:crypto';
import { isValidCardNumber } from '../tickets/gateway.ts';

export type PurchaseRequest = { buyerEmail: string; cardNumber: string };

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Compara em tempo constante. O hash iguala os tamanhos, que `timingSafeEqual` exige. */
export function isValidApiKey(provided: unknown, expected: string): boolean {
  return typeof provided === 'string' && timingSafeEqual(sha256(provided), sha256(expected));
}

// Caracteres de controle ficam de fora: o PostgreSQL não aceita o nulo em texto.
const emailPattern = /^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u;

function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && emailPattern.test(value);
}

/** Lê o corpo da compra sem converter tipos; campos a mais são ignorados. Inválido devolve null. */
export function parsePurchase(body: unknown): PurchaseRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  return isValidEmail(buyerEmail) && isValidCardNumber(cardNumber) ? { buyerEmail, cardNumber } : null;
}
