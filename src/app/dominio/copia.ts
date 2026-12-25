/**
 * Arquivo de cópia dos dados (JSON) - seção 7 do plano.
 * Formato: { app, versaoDados, dataCopia, colecoes: { nome: [docs] } }.
 * Os documentos vão como estão no banco, sem atualizadoEm (horário do
 * servidor, regravado na restauração).
 */

export const APP_COPIA = 'plano-de-vida';

export interface ArquivoCopia {
  app: typeof APP_COPIA;
  versaoDados: number;
  dataCopia: string;
  colecoes: Record<string, Record<string, unknown>[]>;
}

/** Monta o arquivo de cópia a partir de todos os documentos (inclusive lixeira). */
export function montarCopia(
  versaoDados: number,
  dataCopia: string,
  colecoes: Record<string, readonly { id: string }[]>,
): ArquivoCopia {
  const saida: ArquivoCopia['colecoes'] = {};
  for (const [nome, docs] of Object.entries(colecoes)) {
    saida[nome] = docs
      .map((d) => {
        const { atualizadoEm: _a, ...resto } = d as Record<string, unknown>;
        return limparIndefinidos(resto);
      })
      .sort((a, b) => String(a['id']).localeCompare(String(b['id'])));
  }
  return { app: APP_COPIA, versaoDados, dataCopia, colecoes: saida };
}

function limparIndefinidos(obj: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(obj)) as Record<string, unknown>;
}

export type ResultadoLeitura = { ok: true; copia: ArquivoCopia; total: number } | { ok: false; motivo: string };

/** Coleções que existiram em versões antigas (ex.: orçamento, removido na v1.8): ignoradas ao restaurar. */
export const COLECOES_REMOVIDAS: readonly string[] = ['orcamentos'];

/** Lê e confere um arquivo de cópia antes de restaurar. */
export function lerCopia(texto: string, versaoDoApp: number, colecoesConhecidas: readonly string[]): ResultadoLeitura {
  let dados: unknown;
  try {
    dados = JSON.parse(texto);
  } catch {
    return { ok: false, motivo: 'O arquivo não é um JSON válido.' };
  }
  const c = dados as Partial<ArquivoCopia>;
  if (!c || typeof c !== 'object' || c.app !== APP_COPIA || typeof c.colecoes !== 'object' || c.colecoes === null) {
    return { ok: false, motivo: 'Este arquivo não é uma cópia do Plano de Vida.' };
  }
  if (typeof c.versaoDados !== 'number' || c.versaoDados > versaoDoApp) {
    return { ok: false, motivo: 'A cópia foi feita por uma versão mais nova do app. Atualize o app antes de restaurar.' };
  }
  let total = 0;
  for (const [nome, docs] of Object.entries(c.colecoes)) {
    if (COLECOES_REMOVIDAS.includes(nome)) continue;
    if (!colecoesConhecidas.includes(nome)) return { ok: false, motivo: `Coleção desconhecida no arquivo: ${nome}.` };
    if (!Array.isArray(docs) || docs.some((d) => !d || typeof d !== 'object' || typeof (d as { id?: unknown }).id !== 'string')) {
      return { ok: false, motivo: `Documentos inválidos em "${nome}".` };
    }
    total += docs.length;
  }
  const colecoes = Object.fromEntries(Object.entries(c.colecoes).filter(([nome]) => !COLECOES_REMOVIDAS.includes(nome)));
  return { ok: true, copia: { ...(c as ArquivoCopia), colecoes }, total };
}

/** Nome do arquivo: plano-de-vida-copia-AAAA-MM-DD.json */
export function nomeArquivoCopia(data: string): string {
  return `plano-de-vida-copia-${data}.json`;
}
