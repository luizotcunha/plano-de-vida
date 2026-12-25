/** localStorage com proteção: pode falhar em janela anônima ou com dados bloqueados. */
export function lerLocal<T>(chave: string): T | null {
  try {
    const texto = localStorage.getItem(chave);
    return texto == null ? null : (JSON.parse(texto) as T);
  } catch {
    return null;
  }
}

export function gravarLocal(chave: string, valor: unknown): void {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // sem armazenamento local: o app continua funcionando, só sem lembrar.
  }
}
