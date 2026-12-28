/** Lê um campo de formulário como texto. Ausente ou de outro tipo vira ''. */
export function formField(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | null | undefined)?.[name];
  // O PostgreSQL não aceita o caractere nulo em texto.
  return typeof value === 'string' ? value.replaceAll('\0', '') : '';
}
