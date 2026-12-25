/** Normaliza texto para comparar: minúsculas, sem acentos e espaços simples. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chave de uma descrição para agrupar (detectar recorrências, sugerir
 * categoria): normalizada, sem números (datas, parcelas, códigos).
 */
export function chaveDescricao(texto: string): string {
  return normalizar(texto)
    .replace(/[0-9]+/g, ' ')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
