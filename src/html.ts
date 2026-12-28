/** Trecho de HTML já seguro. Só o helper `html` cria instâncias. */
export class Html {
  readonly #markup: string;

  constructor(markup: string) {
    this.#markup = markup;
  }

  toString(): string {
    return this.#markup;
  }
}

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function render(value: unknown): string {
  if (value instanceof Html) return value.toString();
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return String(value).replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

/**
 * Template com escape: todo valor interpolado é escapado, exceto outro `html`.
 * Listas são concatenadas; null, undefined e false não imprimem nada.
 * Atributos precisam estar entre aspas.
 */
export function html(strings: TemplateStringsArray, ...values: unknown[]): Html {
  return new Html(strings.reduce((markup, part, i) => markup + render(values[i - 1]) + part));
}
