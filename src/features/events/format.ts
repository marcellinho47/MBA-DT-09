const timeZone = 'America/Sao_Paulo';

const displayDateTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const wallClock = new Intl.DateTimeFormat('en-US', {
  timeZone,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Data e hora de São Paulo no formato ISO, sem fuso: 2030-01-31T20:00:00. */
function toWallClock(date: Date): string {
  const parts = Object.fromEntries(wallClock.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year?.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

/** 123456 vira 'R$ 1.234,56'. */
export function formatPrice(cents: number): string {
  const [reais = '', fraction] = toPriceInput(cents).split(',');
  return `R$ ${reais.replace(/\B(?=(\d{3})+$)/g, '.')},${fraction}`;
}

/** 123456 vira '1234,56', o formato do campo de preço. */
export function toPriceInput(cents: number): string {
  const digits = String(cents).padStart(3, '0');
  return `${digits.slice(0, -2)},${digits.slice(-2)}`;
}

/** Data e hora de São Paulo para exibição: '31/01/2030, 20:00'. */
export function formatDateTime(date: Date): string {
  return displayDateTime.format(date);
}

/** Valor de um campo `datetime-local`, em horário de São Paulo. */
export function toDateTimeInput(date: Date): string {
  return toWallClock(date).slice(0, 16);
}

/** Interpreta um `datetime-local` em São Paulo. Formato errado ou data impossível devolve null. */
export function parseDateTimeInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const wall = value.length === 16 ? `${value}:00` : value;
  const asUtc = new Date(`${wall}Z`);
  // A volta ao texto denuncia datas que o Date "corrige", como 30 de fevereiro.
  if (Number.isNaN(asUtc.getTime()) || asUtc.toISOString().slice(0, 19) !== wall) return null;
  const offset = asUtc.getTime() - new Date(`${toWallClock(asUtc)}Z`).getTime();
  return new Date(asUtc.getTime() + offset);
}
