import { ativo, Centavos, ContaCorrente, DataISO, Lancamento, PagamentoFatura } from './tipos';

/**
 * Saldo de uma conta (calculado, nunca gravado):
 *   saldo inicial + entradas - saídas - aportes - transferências enviadas
 *   + transferências recebidas - faturas pagas + ajustes (com sinal)
 * Considera só movimentos de dataSaldo (inclusive) até hoje (inclusive).
 * O saldo inicial é o saldo no começo do dia dataSaldo.
 */
export function saldoDaConta(
  conta: ContaCorrente,
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
  hoje: DataISO,
): Centavos {
  const noPeriodo = (data: DataISO) => data >= conta.dataSaldo && data <= hoje;
  let saldo = conta.saldoInicial;
  for (const l of lancamentos) {
    if (!ativo(l) || !noPeriodo(l.data)) continue;
    switch (l.tipo) {
      case 'entrada':
        if (l.contaId === conta.id) saldo += l.valor;
        break;
      case 'saida':
      case 'aporte':
        if (l.contaId === conta.id) saldo -= l.valor;
        break;
      case 'ajuste':
        if (l.contaId === conta.id) saldo += l.valor; // com sinal
        break;
      case 'transferencia':
        if (l.contaId === conta.id) saldo -= l.valor;
        if (l.contaDestinoId === conta.id) saldo += l.valor;
        break;
    }
  }
  for (const p of pagamentos) {
    if (ativo(p) && p.contaId === conta.id && noPeriodo(p.data)) saldo -= p.valor;
  }
  return saldo;
}
