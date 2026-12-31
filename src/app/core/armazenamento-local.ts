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

/** Apaga as chaves que começam com o prefixo. */
export function apagarLocais(prefixo: string): void {
  try {
    for (const chave of Object.keys(localStorage)) if (chave.startsWith(prefixo)) localStorage.removeItem(chave);
  } catch {
    // sem armazenamento local: nada a apagar.
  }
}

/** Apaga as preferências de uma conta (chaves terminadas em ":uid"). */
export function apagarLocaisDe(uid: string): void {
  try {
    for (const chave of Object.keys(localStorage)) if (chave.endsWith(`:${uid}`)) localStorage.removeItem(chave);
  } catch {
    // sem armazenamento local: nada a apagar.
  }
}
