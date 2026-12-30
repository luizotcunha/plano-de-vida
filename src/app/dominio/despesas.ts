import { comprasDaFatura, pagamentoDaFatura, resumoDasFaturas, SituacaoFatura, vencimentoDaFatura } from './cartao';
import { diferencaMeses, mesDaData, somarMeses } from './datas';
import { ativo, Cartao, Centavos, Conta, DataISO, Lancamento, MesISO, PagamentoFatura } from './tipos';

/**
 * Mês em que uma saída conta como despesa.
 * - Compra de cartão com fatura paga: mês da data do pagamento.
 * - Compra de cartão com fatura em aberto: mês do vencimento (previsão).
 * - Saída de conta: mês da data.
 * Retorna null para lançamentos que não são despesa.
 */
export function mesDaDespesa(
  lancamento: Lancamento,
  contas: ReadonlyMap<string, Conta>,
  pagamentos: readonly PagamentoFatura[],
): MesISO | null {
  if (!ativo(lancamento) || lancamento.tipo !== 'saida') return null;
  const conta = contas.get(lancamento.contaId);
  if (conta?.tipo === 'cartao') {
    if (!lancamento.fatura) return null;
    const pagamento = pagamentoDaFatura(conta.id, lancamento.fatura, pagamentos);
    return pagamento ? mesDaData(pagamento.data) : lancamento.fatura;
  }
  return mesDaData(lancamento.data);
}

export interface ParcelaDoMes {
  l: Lancamento;
  paga: boolean;
  /** Data do pagamento da fatura ou, em aberto, do vencimento. */
  data: DataISO;
}

/**
 * Parcelas de compras no cartão que saem do bolso no mês: fatura em aberto
 * que vence nele ou fatura paga nele (mesma regra de mesDaDespesa).
 */
export function parcelasDoMes(
  mes: MesISO,
  contas: readonly Conta[],
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
): ParcelaDoMes[] {
  const mapaContas = new Map(contas.map((c) => [c.id, c]));
  const lista: ParcelaDoMes[] = [];
  for (const l of lancamentos) {
    const cartao = mapaContas.get(l.contaId);
    if (cartao?.tipo !== 'cartao' || !l.fatura || (l.totalParcelas ?? 0) < 2) continue;
    if (mesDaDespesa(l, mapaContas, pagamentos) !== mes) continue;
    const pagamento = pagamentoDaFatura(cartao.id, l.fatura, pagamentos);
    lista.push({ l, paga: !!pagamento, data: pagamento?.data ?? vencimentoDaFatura(l.fatura, cartao.diaVencimento) });
  }
  return lista.sort((a, b) => a.data.localeCompare(b.data) || b.l.valor - a.l.valor);
}

export interface FaturaDoMes {
  cartao: Cartao;
  fatura: MesISO;
  situacao: SituacaoFatura;
  /** Data do pagamento ou, em aberto, do vencimento. */
  data: DataISO;
  valor: Centavos;
  /** Parte do valor que não é de compras feitas neste mesmo mês. */
  deOutrosMeses: Centavos;
}

/** Faturas dos cartões que saem do bolso no mês: em aberto que vencem nele ou pagas nele. */
export function faturasDoMes(
  mes: MesISO,
  contas: readonly Conta[],
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
  hoje: DataISO,
): FaturaDoMes[] {
  return contas
    .filter((c): c is Cartao => c.tipo === 'cartao' && ativo(c))
    .flatMap((cartao) =>
      resumoDasFaturas(cartao, lancamentos, pagamentos, hoje)
        .filter((f) => f.mesDaDespesa === mes)
        .map((f) => {
          const valor = f.pagamento ? f.pagamento.valor + f.parcial : f.total;
          const doMes = comprasDaFatura(cartao.id, f.fatura, lancamentos)
            .filter((l) => mesDaData(l.data) === mes)
            .reduce((s, l) => s + l.valor, 0);
          return { cartao, fatura: f.fatura, situacao: f.situacao, data: f.pagamento?.data ?? f.vencimento, valor, deOutrosMeses: valor - doMes };
        }),
    )
    .filter((f) => f.valor !== 0)
    .sort((a, b) => a.data.localeCompare(b.data));
}

/** Mês em que a fatura inicial de um cartão conta como despesa. */
function mesDaFaturaInicial(cartao: Cartao, pagamentos: readonly PagamentoFatura[]): MesISO | null {
  if (!cartao.faturaInicialMes || cartao.faturaInicial === 0) return null;
  const pagamento = pagamentoDaFatura(cartao.id, cartao.faturaInicialMes, pagamentos);
  return pagamento ? mesDaData(pagamento.data) : cartao.faturaInicialMes;
}

/**
 * Despesas por mês (saídas, pelo mês em que contam). Não inclui aportes,
 * transferências nem pagamento de fatura. Inclui estornos (negativos) e
 * fatura inicial dos cartões.
 */
export function despesasPorMes(
  contas: readonly Conta[],
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
): Map<MesISO, Centavos> {
  const mapaContas = new Map(contas.map((c) => [c.id, c]));
  const porMes = new Map<MesISO, Centavos>();
  const somar = (mes: MesISO | null, valor: Centavos) => {
    if (mes) porMes.set(mes, (porMes.get(mes) ?? 0) + valor);
  };
  for (const l of lancamentos) somar(mesDaDespesa(l, mapaContas, pagamentos), l.valor);
  for (const c of contas) {
    if (c.tipo === 'cartao' && ativo(c)) somar(mesDaFaturaInicial(c, pagamentos), c.faturaInicial);
  }
  return porMes;
}

export interface GastoMedio {
  valor: Centavos;
  origem: 'historico' | 'manual';
  /** Meses completos usados no cálculo (0 quando manual). */
  meses: number;
}

const MESES_MEDIA = 6;
const MINIMO_MESES = 3;

/**
 * Gasto médio mensal: média das despesas dos últimos 6 meses completos.
 * Com menos de 3 meses completos de uso, vale o valor manual.
 * Um mês é completo se terminou antes de hoje e começou depois do início
 * de uso (o mês do início de uso só conta se ele começou no dia 1).
 */
export function gastoMedioMensal(params: {
  hoje: DataISO;
  inicioUso: DataISO;
  gastoMedioManual: Centavos;
  despesasPorMes: ReadonlyMap<MesISO, Centavos>;
}): GastoMedio {
  const mesAtual = mesDaData(params.hoje);
  const primeiroMesCompleto = params.inicioUso.endsWith('-01')
    ? mesDaData(params.inicioUso)
    : somarMeses(mesDaData(params.inicioUso), 1);
  const disponiveis = Math.max(0, diferencaMeses(primeiroMesCompleto, mesAtual));
  if (disponiveis < MINIMO_MESES) {
    return { valor: params.gastoMedioManual, origem: 'manual', meses: 0 };
  }
  const meses = Math.min(MESES_MEDIA, disponiveis);
  let soma = 0;
  for (let i = 1; i <= meses; i++) soma += params.despesasPorMes.get(somarMeses(mesAtual, -i)) ?? 0;
  return { valor: soma / meses, origem: 'historico', meses };
}
