import { Centavos, DataISO, Lancamento } from './tipos';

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
