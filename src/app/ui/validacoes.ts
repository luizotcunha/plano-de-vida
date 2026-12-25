import { PathKind, SchemaPath, SchemaPathRules, validate } from '@angular/forms/signals';

/** Número válido (campos de dinheiro e percentual viram NaN quando o texto é inválido). */
export function numeroValido<K extends PathKind = PathKind.Root>(
  caminho: SchemaPath<number, SchemaPathRules.Supported, K>,
  message = 'Valor inválido. Use o formato 1.234,56',
): void {
  validate(caminho, ({ value }) => (Number.isNaN(value()) ? { kind: 'numero', message } : undefined));
}
