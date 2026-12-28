import { formField } from '../../forms.ts';
import { parseDateTimeInput } from './format.ts';

/** Campos como o usuário digitou, para reexibir no formulário. */
export type EventFields = { name: string; startsAt: string; venue: string; capacity: string; price: string };
export type EventInput = { name: string; startsAt: Date; venue: string; capacity: number; priceCents: number };
export type ValidatedEvent = { input: EventInput; errors?: never } | { input?: never; errors: string[] };

const maxInteger = 2_147_483_647;
const maxText = 200;

export function readEventFields(body: unknown): EventFields {
  const read = (name: string) => formField(body, name).trim();
  return {
    name: read('name'),
    startsAt: read('startsAt'),
    venue: read('venue'),
    capacity: read('capacity'),
    price: read('price'),
  };
}

function parsePositiveInteger(digits: string): number | null {
  const value = Number(digits);
  return value >= 1 && value <= maxInteger ? value : null;
}

/** Preço em reais ('100', '100,00', '150.00') para centavos, só com dígitos. Inválido devolve null. */
export function parsePrice(value: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value);
  return match ? parsePositiveInteger(`${match[1]}${(match[2] ?? '').padEnd(2, '0')}`) : null;
}

export function parseCapacity(value: string): number | null {
  return /^\d+$/.test(value) ? parsePositiveInteger(value) : null;
}

/** Devolve os dados convertidos ou a lista de problemas. */
export function validateEvent(
  fields: EventFields,
  now = new Date(),
): ValidatedEvent {
  const errors: string[] = [];
  const startsAt = parseDateTimeInput(fields.startsAt);
  const capacity = parseCapacity(fields.capacity);
  const priceCents = parsePrice(fields.price);

  if (fields.name === '') errors.push('Informe o nome.');
  if (fields.name.length > maxText) errors.push(`O nome deve ter no máximo ${maxText} caracteres.`);
  if (startsAt === null) errors.push('Informe uma data e hora de início válidas.');
  else if (startsAt <= now) errors.push('O início precisa estar no futuro.');
  if (fields.venue === '') errors.push('Informe o local.');
  if (fields.venue.length > maxText) errors.push(`O local deve ter no máximo ${maxText} caracteres.`);
  if (capacity === null) errors.push(`A lotação deve ser um número inteiro de 1 a ${maxInteger}.`);
  if (priceCents === null) {
    errors.push('O preço deve ser maior que zero, em reais, com até duas casas decimais (máximo 21474836,47).');
  }

  if (errors.length > 0 || startsAt === null || capacity === null || priceCents === null) return { errors };
  return { input: { name: fields.name, startsAt, venue: fields.venue, capacity, priceCents } };
}
