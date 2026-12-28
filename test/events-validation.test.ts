import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatDateTime,
  formatPrice,
  parseDateTimeInput,
  toDateTimeInput,
  toPriceInput,
} from '../src/features/events/format.ts';
import { parseCapacity, parsePrice, validateEvent } from '../src/features/events/validation.ts';

test('preço em reais vira centavos exatos', () => {
  const valid: [string, number][] = [
    ['100', 10000],
    ['100,00', 10000],
    ['150.00', 15000],
    ['0,29', 29],
    ['0,01', 1],
    ['1,1', 110],
    ['1.15', 115],
    ['21474836,47', 2147483647],
  ];
  for (const [text, cents] of valid) assert.equal(parsePrice(text), cents, text);

  for (const text of ['', '0', '0,00', '-1', '+1', 'abc', '1,234', '1.000', '1.000,00', '1,', ',5', '1e3', '0x10', '21474836,48', '9'.repeat(400)]) {
    assert.equal(parsePrice(text), null, text);
  }
});

test('lotação é inteiro de 1 ao limite do banco', () => {
  assert.equal(parseCapacity('1'), 1);
  assert.equal(parseCapacity('2147483647'), 2147483647);
  for (const text of ['', '0', '-1', '1.5', '1,5', '1e3', 'abc', '2147483648', '9'.repeat(400)]) {
    assert.equal(parseCapacity(text), null, text);
  }
});

test('data é interpretada e exibida em São Paulo', () => {
  assert.equal(parseDateTimeInput('2030-01-31T22:30')?.toISOString(), '2030-02-01T01:30:00.000Z');
  assert.equal(parseDateTimeInput('2030-01-31T22:30:15')?.toISOString(), '2030-02-01T01:30:15.000Z');
  // Horário de verão que vigorou em janeiro de 2018.
  assert.equal(parseDateTimeInput('2018-01-10T12:00')?.toISOString(), '2018-01-10T14:00:00.000Z');

  const date = new Date('2030-02-01T01:30:00Z');
  assert.equal(toDateTimeInput(date), '2030-01-31T22:30');
  assert.equal(formatDateTime(date), '31/01/2030, 22:30');
  assert.equal(toDateTimeInput(new Date('2030-02-01T03:00:00Z')), '2030-02-01T00:00');
});

test('data impossível ou fora do formato é inválida', () => {
  for (const text of ['', 'amanhã', '2030-02-30T10:00', '2029-02-29T10:00', '2030-13-01T10:00', '2030-01-01T24:00', '2030-01-01T10:60', '2030-01-01', '2030-01-01T10:00Z', '31/01/2030 10:00']) {
    assert.equal(parseDateTimeInput(text), null, text);
  }
  assert.ok(parseDateTimeInput('2028-02-29T10:00'));
});

test('preço é formatado em reais', () => {
  assert.equal(formatPrice(35000), 'R$ 350,00');
  assert.equal(formatPrice(0), 'R$ 0,00');
  assert.equal(formatPrice(29), 'R$ 0,29');
  assert.equal(formatPrice(123456789), 'R$ 1.234.567,89');
  assert.equal(toPriceInput(123456), '1234,56');
  assert.equal(parsePrice(toPriceInput(5)), 5);
});

test('validateEvent identifica cada problema e exige início posterior ao agora', () => {
  const fields = { name: 'Show', startsAt: '2030-01-31T20:00', venue: 'Teatro', capacity: '10', price: '50' };
  const start = new Date('2030-01-31T23:00:00Z');
  assert.deepEqual(validateEvent(fields, new Date(start.getTime() - 1)).input, {
    name: 'Show', startsAt: start, venue: 'Teatro', capacity: 10, priceCents: 5000,
  });
  assert.deepEqual(validateEvent(fields, start).errors, ['O início precisa estar no futuro.']);
  assert.equal(validateEvent({ name: '', startsAt: '', venue: '', capacity: '', price: '' }).errors?.length, 5);
  assert.equal(validateEvent({ ...fields, name: 'x'.repeat(201), venue: 'x'.repeat(201) }).errors?.length, 2);
});
