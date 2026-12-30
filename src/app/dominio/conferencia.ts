import { ativo, Centavos, DataISO, Lancamento, MesISO } from './tipos';

/** Lançamento de ajuste para o saldo do app ficar igual ao do banco (ou null se já bate). */
export function lancamentoDeAjuste(
  contaId: string,
  saldoApp: Centavos,
  saldoBanco: Centavos,
  hoje: DataISO,
): Omit<Lancamento, 'id'> | null {
  const diferenca = saldoBanco - saldoApp;
  if (diferenca === 0) return null;
  return {
    tipo: 'ajuste',
    data: hoje,
    valor: diferenca,
    contaId,
    contaDestinoId: null,
    categoriaId: null,
    destinoAporte: null,
    metaId: null,
    descricao: 'Ajuste de saldo (conferência com o banco)',
    grupoId: null,
    parcela: null,
    totalParcelas: null,
    fatura: null,
    recorrenciaId: null,
    importadoId: null,
  };
}

export const DESCRICAO_AJUSTE_FATURA = 'Ajuste da fatura';

export type AjusteDaFatura =
  | { tipo: 'criar'; dados: Omit<Lancamento, 'id'> }
  | { tipo: 'atualizar'; id: string; valor: Centavos }
  | { tipo: 'excluir'; id: string };

/**
 * O que gravar para a fatura ficar com o total informado (ou null se já bate).
 * Cada fatura tem um só ajuste: ajustar de novo muda o valor dele, e ele some
 * quando a diferença zera.
 */
export function ajusteDaFatura(
  cartaoId: string,
  fatura: MesISO,
  totalApp: Centavos,
  totalCerto: Centavos,
  lancamentos: readonly Lancamento[],
  hoje: DataISO,
): AjusteDaFatura | null {
  const diferenca = totalCerto - totalApp;
  if (diferenca === 0) return null;
  const existente = lancamentos.find(
    (l) => ativo(l) && l.tipo === 'saida' && l.contaId === cartaoId && l.fatura === fatura && l.descricao === DESCRICAO_AJUSTE_FATURA,
  );
  if (existente) {
    const valor = existente.valor + diferenca;
    return valor === 0 ? { tipo: 'excluir', id: existente.id } : { tipo: 'atualizar', id: existente.id, valor };
  }
  return {
    tipo: 'criar',
    dados: {
      tipo: 'saida',
      data: hoje,
      valor: diferenca,
      contaId: cartaoId,
      contaDestinoId: null,
      categoriaId: null,
      destinoAporte: null,
      metaId: null,
      descricao: DESCRICAO_AJUSTE_FATURA,
      grupoId: null,
      parcela: null,
      totalParcelas: null,
      fatura,
      recorrenciaId: null,
      importadoId: null,
    },
  };
}
