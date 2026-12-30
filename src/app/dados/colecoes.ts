/** Versão do formato dos dados (seção 5). Aumentar ao mudar o contrato. */
// 2 = v1.1: lançamento "ajuste", recorrências, regras de categoria e importação.
export const VERSAO_DADOS = 2;

/** Coleções em usuarios/{uid}/... */
export const COLECOES = [
  'config',
  'contas',
  'categorias',
  'lancamentos',
  'pagamentosFatura',
  'metas',
  'patrimonio',
  'historicoPatrimonio',
  'regras',
  'recorrencias',
] as const;

export type NomeColecao = (typeof COLECOES)[number];

/** Como cada coleção aparece em "Buscando …", na ordem em que é mostrada. */
export const ROTULOS_COLECOES: Record<NomeColecao, string> = {
  config: 'perfil',
  contas: 'contas e cartões',
  categorias: 'categorias',
  lancamentos: 'lançamentos',
  pagamentosFatura: 'faturas pagas',
  recorrencias: 'recorrentes',
  metas: 'metas',
  patrimonio: 'patrimônio',
  historicoPatrimonio: 'histórico do patrimônio',
  regras: 'regras de categoria',
};

/** Dias na lixeira antes de apagar de vez. */
export const DIAS_LIXEIRA = 30;

/** Dias entre cargas completas (limpa do cache o que foi apagado de vez). */
export const DIAS_CARGA_COMPLETA = 30;

/** Máximo de operações por lote do Firestore. */
export const MAXIMO_POR_LOTE = 500;
