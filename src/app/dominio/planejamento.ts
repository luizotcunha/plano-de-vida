import { mesDaDespesa, despesasPorMes } from './despesas';
import { faturaDaCompra } from './cartao';
import { mesDaData } from './datas';
import { patrimonioLiquido } from './patrimonio';
import { saldoDaConta } from './saldo';
import {
  ativo,
  Cartao,
  Categoria,
  Centavos,
  Conta,
  ContaCorrente,
  DataISO,
  ItemPatrimonio,
  Lancamento,
  MesISO,
  PagamentoFatura,
} from './tipos';

/** Valores do orçamento de um ano: categoriaId -> 12 valores (jan..dez). */
export type ValoresOrcamento = Record<string, Centavos[]>;

export interface ResumoMes {
  mes: MesISO;
  entradas: Centavos;
  /** Saídas pelo mês em que contam (cartão: pagamento ou vencimento). */
  saidas: Centavos;
  aportes: Centavos;
  /** Sobra = entradas - saídas. */
  sobra: Centavos;
}

/**
 * Resumo do mês: entradas pela data, saídas pelo mês em que a despesa
 * conta (inclui fatura inicial do cartão), aportes pela data.
 */
export function resumoDoMes(
  mes: MesISO,
  contas: readonly Conta[],
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
): ResumoMes {
  let entradas = 0;
  let aportes = 0;
  for (const l of lancamentos) {
    if (!ativo(l) || mesDaData(l.data) !== mes) continue;
    if (l.tipo === 'entrada') entradas += l.valor;
    else if (l.tipo === 'aporte') aportes += l.valor;
  }
  const saidas = despesasPorMes(contas, lancamentos, pagamentos).get(mes) ?? 0;
  return { mes, entradas, saidas, aportes, sobra: entradas - saidas };
}

export interface LinhaPrevistoRealizado {
  categoriaId: string | null;
  nome: string;
  tipo: 'entrada' | 'saida';
  previsto: Centavos;
  realizado: Centavos;
  /** realizado / previsto (0 quando não há previsto). */
  proporcao: number;
}

/**
 * Previsto x realizado por categoria no mês. Saídas pelo mês em que a
 * despesa conta; entradas pela data. Saídas sem categoria (ex.: fatura
 * inicial do cartão) aparecem como "Sem categoria".
 */
export function previstoRealizado(
  mes: MesISO,
  categorias: readonly Categoria[],
  orcamento: ValoresOrcamento | undefined,
  contas: readonly Conta[],
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
): LinhaPrevistoRealizado[] {
  const indiceMes = Number(mes.slice(5, 7)) - 1;
  const mapaContas = new Map(contas.map((c) => [c.id, c]));
  const realizado = new Map<string, Centavos>();
  const somar = (id: string, v: Centavos) => realizado.set(id, (realizado.get(id) ?? 0) + v);
  for (const l of lancamentos) {
    if (!ativo(l)) continue;
    if (l.tipo === 'entrada' && mesDaData(l.data) === mes) somar(l.categoriaId ?? '', l.valor);
    if (l.tipo === 'saida' && mesDaDespesa(l, mapaContas, pagamentos) === mes) somar(l.categoriaId ?? '', l.valor);
  }
  // Fatura inicial dos cartões (sem categoria)
  const semCategoria = despesasPorMes(contas, [], pagamentos).get(mes) ?? 0;
  if (semCategoria) somar('', semCategoria);

  const linhas: LinhaPrevistoRealizado[] = categorias
    .filter((c) => ativo(c) && (c.ativa || realizado.has(c.id)))
    .map((c) => {
      const previsto = orcamento?.[c.id]?.[indiceMes] ?? 0;
      const r = realizado.get(c.id) ?? 0;
      return { categoriaId: c.id, nome: c.nome, tipo: c.tipo, previsto, realizado: r, proporcao: previsto ? r / previsto : 0 };
    })
    .filter((l) => l.previsto !== 0 || l.realizado !== 0);
  linhas.sort((a, b) => (a.tipo === b.tipo ? b.previsto - a.previsto || b.realizado - a.realizado : a.tipo === 'entrada' ? -1 : 1));
  // "Sem categoria" sempre por último.
  const conhecidas = new Set(categorias.map((c) => c.id));
  let orfas = 0;
  for (const [id, v] of realizado) if (!conhecidas.has(id)) orfas += v;
  if (orfas) linhas.push({ categoriaId: null, nome: 'Sem categoria', tipo: 'saida', previsto: 0, realizado: orfas, proporcao: 0 });
  return linhas;
}

/** Saldo de todas as contas (não cartões) ativas. */
export function saldosDasContas(
  contas: readonly Conta[],
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
  hoje: DataISO,
): { conta: ContaCorrente; saldo: Centavos }[] {
  return contas
    .filter((c): c is ContaCorrente => c.tipo === 'conta' && ativo(c) && c.ativa)
    .map((conta) => ({ conta, saldo: saldoDaConta(conta, lancamentos, pagamentos, hoje) }));
}

/**
 * Patrimônio líquido de hoje: itens do patrimônio (reserva e
 * investimentos já com os aportes) + saldo das contas - faturas em aberto
 * já lançadas.
 */
export function patrimonioLiquidoHoje(params: {
  itens: readonly ItemPatrimonio[];
  reservaAtual: Centavos;
  investimentosAtuais: Centavos;
  saldosContas: Centavos;
  faturasEmAberto: Centavos;
}): Centavos {
  const outros = params.itens.filter((i) => i.tipo === 'bem' || i.tipo === 'divida');
  return patrimonioLiquido(outros) + params.reservaAtual + params.investimentosAtuais + params.saldosContas - params.faturasEmAberto;
}

/** Fatura atual em aberto de um cartão (para o painel). */
export function faturaAtual(cartao: Cartao, hoje: DataISO): MesISO {
  return faturaDaCompra(hoje, cartao.diaFechamento, cartao.diaVencimento);
}

/** Copia o valor de um mês para os 12 meses do ano. */
export function repetirNosDozeMeses(valor: Centavos): Centavos[] {
  return Array<Centavos>(12).fill(valor);
}
