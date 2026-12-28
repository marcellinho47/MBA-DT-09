const offsetFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', timeZoneName: 'longOffset' });

/** ISO 8601 em horário de São Paulo, com deslocamento: 2030-01-31T20:00:00-03:00. */
export function toSaoPauloIso(date: Date): string {
  const name = offsetFormat.formatToParts(date).find(({ type }) => type === 'timeZoneName')!.value;
  const offset = name.replace('GMT', '');
  const [hours = 0, minutes = 0] = offset.slice(1).split(':').map(Number);
  const shift = (hours * 60 + minutes) * 60_000 * (offset.startsWith('-') ? -1 : 1);
  return `${new Date(date.getTime() + shift).toISOString().slice(0, 19)}${offset}`;
}
