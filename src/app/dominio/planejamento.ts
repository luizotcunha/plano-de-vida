import { mesDaDespesa, despesasPorMes, parcelasDoMes } from './despesas';
import { ehPagamentoParcial, faturaDaCompra } from './cartao';
import { mesDaData, somarMeses } from './datas';
import { patrimonioLiquido } from './patrimonio';
import { previstasNoMes } from './recorrencias';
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
  Recorrencia,
} from './tipos';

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

export interface TotalPrevisto extends ResumoMes {
  /** Entradas - saídas - aportes. */
  total: Centavos;
  /** O que já aconteceu até hoje. */
  jaEntrou: Centavos;
  jaSaiu: Centavos;
  /** De que são feitas as saídas: emContas + recorrentes + faturas. */
  emContas: Centavos;
  /** Saídas recorrentes em conta ainda não lançadas. */
  recorrentes: Centavos;
  faturas: Centavos;
  /** Parte das faturas que é de compras parceladas. */
  parcelas: Centavos;
}

export interface ParametrosMes {
  mes: MesISO;
  hoje: DataISO;
  contas: readonly Conta[];
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
  recorrencias: readonly Recorrencia[];
  /** IDs já criados, inclusive na lixeira (ocorrência pulada não volta). */
  idsExistentes: ReadonlySet<string>;
}

/** Recorrentes ainda não lançadas que pesam no mês (em conta, ou no cartão pela fatura). */
export function previstasQuePesamNoMes(p: ParametrosMes): Lancamento[] {
  const mesAtual = mesDaData(p.hoje);
  // Assinatura no cartão pode cair na fatura de até 2 meses depois da data dela.
  return [-2, -1, 0]
    .map((n) => somarMeses(p.mes, n))
    .filter((m) => m >= mesAtual)
    .flatMap((mes) => previstasNoMes({ ...p, mes }))
    .filter((l) => (l.fatura ?? mesDaData(l.data)) === p.mes);
}

/**
 * Como o mês deve fechar: o resumo do mês somando as recorrentes ainda não
 * lançadas. O cartão conta pela fatura do mês (com parcelas e assinaturas),
 * não pela data da compra. Transferências e ajustes de saldo não entram.
 */
export function totalPrevistoDoMes(p: ParametrosMes): TotalPrevisto {
  const { mes, hoje, contas, lancamentos, pagamentos } = p;
  const previstas = previstasQuePesamNoMes(p);
  const r = resumoDoMes(mes, contas, [...lancamentos, ...previstas], pagamentos);
  const cartoes = new Set(contas.filter((c) => c.tipo === 'cartao').map((c) => c.id));
  const soma = (lista: readonly { valor: Centavos }[]) => lista.reduce((s, x) => s + x.valor, 0);
  const noMes = lancamentos.filter((l) => ativo(l) && mesDaData(l.data) === mes);
  const saidasEmConta = noMes.filter((l) => l.tipo === 'saida' && !cartoes.has(l.contaId));
  const emContas = soma(saidasEmConta);
  const recorrentes = soma(previstas.filter((l) => l.tipo === 'saida' && !cartoes.has(l.contaId)));
  return {
    ...r,
    total: r.sobra - r.aportes,
    jaEntrou: soma(noMes.filter((l) => l.tipo === 'entrada' && l.data <= hoje)),
    jaSaiu:
      soma(saidasEmConta.filter((l) => l.data <= hoje)) +
      soma(noMes.filter((l) => ehPagamentoParcial(l) && l.data <= hoje)) +
      soma(pagamentos.filter((x) => ativo(x) && mesDaData(x.data) === mes && x.data <= hoje)),
    emContas,
    recorrentes,
    faturas: r.saidas - emContas - recorrentes,
    parcelas: soma(parcelasDoMes(mes, contas, lancamentos, pagamentos).map((x) => x.l)),
  };
}

export interface LinhaCategoria {
  categoriaId: string | null;
  nome: string;
  tipo: 'entrada' | 'saida';
  realizado: Centavos;
}

/**
 * Quanto entrou/saiu por categoria no mês. Saídas pelo mês em que a despesa
 * conta (cartão: pagamento ou vencimento da fatura); entradas pela data.
 * Saídas sem categoria (ex.: fatura inicial do cartão) aparecem como "Sem categoria".
 */
export function realizadoPorCategoria(
  mes: MesISO,
  categorias: readonly Categoria[],
  contas: readonly Conta[],
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
): LinhaCategoria[] {
  const mapaContas = new Map(contas.map((c) => [c.id, c]));
  const realizado = new Map<string, Centavos>();
  const somar = (id: string, v: Centavos) => realizado.set(id, (realizado.get(id) ?? 0) + v);
  const conhecidas = new Set(categorias.map((c) => c.id));
  let entradasOrfas = 0;
  for (const l of lancamentos) {
    if (!ativo(l)) continue;
    if (l.tipo === 'entrada' && mesDaData(l.data) === mes) {
      if (l.categoriaId && conhecidas.has(l.categoriaId)) somar(l.categoriaId, l.valor);
      else entradasOrfas += l.valor;
    }
    if (l.tipo === 'saida' && mesDaDespesa(l, mapaContas, pagamentos) === mes) somar(l.categoriaId ?? '', l.valor);
  }
  // Fatura inicial dos cartões (sem categoria)
  const semCategoria = despesasPorMes(contas, [], pagamentos).get(mes) ?? 0;
  if (semCategoria) somar('', semCategoria);

  const linhas: LinhaCategoria[] = categorias
    .filter((c) => ativo(c) && realizado.has(c.id))
    .map((c) => ({ categoriaId: c.id, nome: c.nome, tipo: c.tipo, realizado: realizado.get(c.id) ?? 0 }))
    .filter((l) => l.realizado !== 0);
  linhas.sort((a, b) => (a.tipo === b.tipo ? b.realizado - a.realizado : a.tipo === 'entrada' ? -1 : 1));
  // "Sem categoria" sempre por último.
  if (entradasOrfas) linhas.push({ categoriaId: null, nome: 'Sem categoria', tipo: 'entrada', realizado: entradasOrfas });
  let orfas = 0;
  for (const [id, v] of realizado) if (!conhecidas.has(id)) orfas += v;
  if (orfas) linhas.push({ categoriaId: null, nome: 'Sem categoria', tipo: 'saida', realizado: orfas });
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
