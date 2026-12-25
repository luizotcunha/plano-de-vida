const DIA_MS = 86_400_000;
export const DIAS_NA_LIXEIRA = 30;

interface Excluivel {
  excluidoEm?: string | null;
}

/** Dias desde a exclusão (fração). */
export function diasDesdeExclusao(doc: Excluivel, agoraMs: number): number {
  if (doc.excluidoEm == null) return 0;
  return (agoraMs - Date.parse(doc.excluidoEm)) / DIA_MS;
}

/** Está na lixeira e ainda pode ser restaurado (até 30 dias). */
export function naLixeira(doc: Excluivel, agoraMs: number): boolean {
  return doc.excluidoEm != null && diasDesdeExclusao(doc, agoraMs) <= DIAS_NA_LIXEIRA;
}

/** Passou de 30 dias na lixeira: deve ser apagado de vez. */
export function vencidoNaLixeira(doc: Excluivel, agoraMs: number): boolean {
  return doc.excluidoEm != null && diasDesdeExclusao(doc, agoraMs) > DIAS_NA_LIXEIRA;
}

/** Dias que faltam para apagar de vez (arredondado para cima, mínimo 0). */
export function diasRestantes(doc: Excluivel, agoraMs: number): number {
  return Math.max(0, Math.ceil(DIAS_NA_LIXEIRA - diasDesdeExclusao(doc, agoraMs)));
}
