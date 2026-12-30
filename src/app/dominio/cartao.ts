import { dataNoMes, diasNoMes, mesDaData, partesData, somarMeses } from './datas';
import { dividirEmPartes } from './dinheiro';
import {
  ativo,
  Cartao,
  Centavos,
  DataISO,
  idPagamentoFatura,
  Lancamento,
  MesISO,
  PagamentoFatura,
} from './tipos';

/**
 * Fatura (AAAA-MM do vencimento) sugerida para uma compra.
 * - Compra no dia do fechamento ou depois vai para a próxima fatura.
 * - Vencimento > fechamento: vence no mesmo mês em que fecha; senão, no seguinte.
 * - Dia maior que o último dia do mês: usar o último dia.
 */
export function faturaDaCompra(
  dataCompra: DataISO,
  diaFechamento: number,
  diaVencimento: number,
): MesISO {
  validarDia(diaFechamento);
  validarDia(diaVencimento);
  const p = partesData(dataCompra);
  const fechamentoNoMes = Math.min(diaFechamento, diasNoMes(p.ano, p.mes));
  const mesCompra = mesDaData(dataCompra);
  const mesFechamento = p.dia >= fechamentoNoMes ? somarMeses(mesCompra, 1) : mesCompra;
  return diaVencimento > diaFechamento ? mesFechamento : somarMeses(mesFechamento, 1);
}

/** Data de vencimento de uma fatura. */
export function vencimentoDaFatura(fatura: MesISO, diaVencimento: number): DataISO {
  return dataNoMes(fatura, diaVencimento);
}

/** Data de fechamento de uma fatura. */
export function fechamentoDaFatura(
  fatura: MesISO,
  diaFechamento: number,
  diaVencimento: number,
): DataISO {
  const mesFechamento = diaVencimento > diaFechamento ? fatura : somarMeses(fatura, -1);
  return dataNoMes(mesFechamento, diaFechamento);
}

function validarDia(dia: number): void {
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    throw new RangeError(`Dia inválido: ${dia}`);
  }
}

/** Pagamento ativo de uma fatura, se houver. */
export function pagamentoDaFatura(
  cartaoId: string,
  fatura: MesISO,
  pagamentos: readonly PagamentoFatura[],
): PagamentoFatura | undefined {
  const id = idPagamentoFatura(cartaoId, fatura);
  return pagamentos.find(
    (p) => ativo(p) && (p.id === id || (p.cartaoId === cartaoId && p.fatura === fatura)),
  );
}

export function faturaPaga(
  cartaoId: string,
  fatura: MesISO,
  pagamentos: readonly PagamentoFatura[],
): boolean {
  return pagamentoDaFatura(cartaoId, fatura, pagamentos) !== undefined;
}

/**
 * Fatura sugerida para uma compra nova: a fatura da data da compra ou,
 * se ela já estiver paga, a próxima em aberto.
 */
export function faturaSugerida(
  cartao: Cartao,
  dataCompra: DataISO,
  pagamentos: readonly PagamentoFatura[],
): MesISO {
  let fatura = faturaDaCompra(dataCompra, cartao.diaFechamento, cartao.diaVencimento);
  while (faturaPaga(cartao.id, fatura, pagamentos)) {
    fatura = somarMeses(fatura, 1);
  }
  return fatura;
}

/** Compras (e estornos) ativas de uma fatura. */
export function comprasDaFatura(
  cartaoId: string,
  fatura: MesISO,
  lancamentos: readonly Lancamento[],
): Lancamento[] {
  return lancamentos.filter(
    (l) => ativo(l) && l.tipo === 'saida' && l.contaId === cartaoId && l.fatura === fatura,
  );
}

/** Total da fatura: compras - estornos + fatura inicial (se for o mês dela). */
export function totalDaFatura(
  cartao: Cartao,
  fatura: MesISO,
  lancamentos: readonly Lancamento[],
): Centavos {
  const compras = comprasDaFatura(cartao.id, fatura, lancamentos).reduce(
    (soma, l) => soma + l.valor,
    0,
  );
  const inicial = cartao.faturaInicialMes === fatura ? cartao.faturaInicial : 0;
  return compras + inicial;
}

/**
 * Pagamentos parciais de uma fatura: transferências da conta para o cartão,
 * com a fatura marcada. Tiram o dinheiro da conta, mas não são despesa nem
 * fecham a fatura; o pagamento do que falta (PagamentoFatura) é que fecha.
 */
export function pagamentosParciais(cartaoId: string, fatura: MesISO, lancamentos: readonly Lancamento[]): Lancamento[] {
  return lancamentos.filter((l) => ativo(l) && ehPagamentoParcial(l) && l.contaDestinoId === cartaoId && l.fatura === fatura);
}

export function ehPagamentoParcial(l: Lancamento): boolean {
  return l.tipo === 'transferencia' && !!l.fatura;
}

/** Quanto já foi pago em partes. */
export function pagoEmPartes(cartaoId: string, fatura: MesISO, lancamentos: readonly Lancamento[]): Centavos {
  return pagamentosParciais(cartaoId, fatura, lancamentos).reduce((s, l) => s + l.valor, 0);
}

/** Lançamento de um pagamento parcial. */
export function lancamentoParcial(p: { cartao: Cartao; fatura: MesISO; contaId: string; data: DataISO; valor: Centavos }): Omit<Lancamento, 'id'> {
  return {
    tipo: 'transferencia',
    data: p.data,
    valor: p.valor,
    contaId: p.contaId,
    contaDestinoId: p.cartao.id,
    categoriaId: null,
    destinoAporte: null,
    metaId: null,
    descricao: `Pagamento parcial da fatura ${p.cartao.nome}`,
    grupoId: null,
    parcela: null,
    totalParcelas: null,
    fatura: p.fatura,
    recorrenciaId: null,
    importadoId: null,
  };
}

/** Faturas (meses) que têm compras ou fatura inicial, em ordem. */
export function faturasDoCartao(cartao: Cartao, lancamentos: readonly Lancamento[]): MesISO[] {
  const meses = new Set<MesISO>();
  for (const l of lancamentos) {
    if (ativo(l) && l.tipo === 'saida' && l.contaId === cartao.id && l.fatura) {
      meses.add(l.fatura);
    }
  }
  if (cartao.faturaInicialMes && cartao.faturaInicial !== 0) meses.add(cartao.faturaInicialMes);
  return [...meses].sort();
}

export type ResultadoValidacao = { ok: true } | { ok: false; motivo: string };

/**
 * O valor pago vai até o que falta da fatura. Menor que isso é pagamento
 * parcial (lancamentoParcial); igual fecha a fatura.
 */
export function validarPagamento(
  cartao: Cartao,
  fatura: MesISO,
  valorPago: Centavos,
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
): ResultadoValidacao {
  if (faturaPaga(cartao.id, fatura, pagamentos)) {
    return { ok: false, motivo: 'Esta fatura já está paga.' };
  }
  const falta = totalDaFatura(cartao, fatura, lancamentos) - pagoEmPartes(cartao.id, fatura, lancamentos);
  if (!Number.isInteger(valorPago) || valorPago <= 0) return { ok: false, motivo: 'Informe um valor maior que zero.' };
  if (valorPago > falta) return { ok: false, motivo: 'O valor é maior do que falta pagar nesta fatura.' };
  return { ok: true };
}

/** Compra pode ser alterada? Compras de fatura paga ficam travadas. */
export function compraTravada(
  lancamento: Lancamento,
  pagamentos: readonly PagamentoFatura[],
): boolean {
  if (!lancamento.fatura) return false;
  if (ehPagamentoParcial(lancamento)) return faturaPaga(lancamento.contaDestinoId ?? '', lancamento.fatura, pagamentos);
  return lancamento.tipo === 'saida' && faturaPaga(lancamento.contaId, lancamento.fatura, pagamentos);
}

export interface DiferencaFatura {
  cartaoId: string;
  fatura: MesISO;
  pago: Centavos;
  total: Centavos;
  diferenca: Centavos;
}

/**
 * Faturas pagas cujo total mudou depois do pagamento (ex.: compras
 * feitas offline em outro aparelho). O usuário deve resolver.
 */
export function diferencasEmFaturasPagas(
  cartoes: readonly Cartao[],
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
): DiferencaFatura[] {
  const resultado: DiferencaFatura[] = [];
  for (const p of pagamentos) {
    if (!ativo(p)) continue;
    const cartao = cartoes.find((c) => c.id === p.cartaoId);
    if (!cartao) continue;
    const total = totalDaFatura(cartao, p.fatura, lancamentos);
    const pago = p.valor + pagoEmPartes(cartao.id, p.fatura, lancamentos);
    if (total !== pago) {
      resultado.push({
        cartaoId: p.cartaoId,
        fatura: p.fatura,
        pago,
        total,
        diferenca: total - pago,
      });
    }
  }
  return resultado;
}

export interface Parcela {
  parcela: number;
  totalParcelas: number;
  valor: Centavos;
  fatura: MesISO;
}

/**
 * Divide uma compra em parcelas, em faturas seguidas a partir da
 * primeira. A diferença de centavos fica na primeira parcela.
 */
export function parcelar(total: Centavos, totalParcelas: number, primeiraFatura: MesISO): Parcela[] {
  return dividirEmPartes(total, totalParcelas).map((valor, i) => ({
    parcela: i + 1,
    totalParcelas,
    valor,
    fatura: somarMeses(primeiraFatura, i),
  }));
}

export type SituacaoFatura = 'aberta' | 'fechada' | 'paga';

export interface ResumoFatura {
  fatura: MesISO;
  fechamento: DataISO;
  vencimento: DataISO;
  total: Centavos;
  /** Pago em partes (sem contar o pagamento que fecha a fatura). */
  parcial: Centavos;
  /** O que falta pagar (0 se a fatura está paga). */
  restante: Centavos;
  situacao: SituacaoFatura;
  pagamento: PagamentoFatura | undefined;
  /** Mês em que as compras desta fatura contam como despesa. */
  mesDaDespesa: MesISO;
}

/**
 * Faturas do cartão com situação: paga, fechada (passou do fechamento e
 * não foi paga) ou aberta. Inclui sempre a fatura atual em aberto.
 */
export function resumoDasFaturas(
  cartao: Cartao,
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
  hoje: DataISO,
): ResumoFatura[] {
  const meses = new Set(faturasDoCartao(cartao, lancamentos));
  meses.add(faturaSugerida(cartao, hoje, pagamentos));
  for (const p of pagamentos) if (ativo(p) && p.cartaoId === cartao.id) meses.add(p.fatura);
  return [...meses].sort().map((fatura) => {
    const pagamento = pagamentoDaFatura(cartao.id, fatura, pagamentos);
    const fechamento = fechamentoDaFatura(fatura, cartao.diaFechamento, cartao.diaVencimento);
    const total = totalDaFatura(cartao, fatura, lancamentos);
    const parcial = pagoEmPartes(cartao.id, fatura, lancamentos);
    return {
      fatura,
      fechamento,
      vencimento: vencimentoDaFatura(fatura, cartao.diaVencimento),
      total,
      parcial,
      restante: pagamento ? 0 : total - parcial,
      situacao: pagamento ? 'paga' : hoje >= fechamento ? 'fechada' : 'aberta',
      pagamento,
      mesDaDespesa: pagamento ? mesDaData(pagamento.data) : fatura,
    };
  });
}

export interface Parcelamento {
  grupoId: string;
  descricao: string;
  categoriaId: string | null;
  totalParcelas: number;
  valorParcela: Centavos;
  /** Parcelas em faturas já pagas. */
  pagas: number;
  restantes: number;
  valorRestante: Centavos;
  proximaFatura: MesISO;
  ultimaFatura: MesISO;
}

/** Compras parceladas do cartão que ainda têm parcelas em faturas não pagas. */
export function parcelamentosEmAndamento(
  cartaoId: string,
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
): Parcelamento[] {
  const grupos = new Map<string, Lancamento[]>();
  for (const l of lancamentos) {
    if (!ativo(l) || l.contaId !== cartaoId || !l.grupoId || !l.totalParcelas || l.totalParcelas < 2 || !l.fatura) continue;
    const g = grupos.get(l.grupoId) ?? [];
    g.push(l);
    grupos.set(l.grupoId, g);
  }
  const lista: Parcelamento[] = [];
  for (const [grupoId, g] of grupos) {
    g.sort((a, b) => (a.parcela ?? 0) - (b.parcela ?? 0));
    const abertas = g.filter((l) => !faturaPaga(cartaoId, l.fatura!, pagamentos));
    if (!abertas.length) continue;
    const primeiraComNumero = g[0].parcela ?? 1;
    lista.push({
      grupoId,
      descricao: g[0].descricao || 'Compra parcelada',
      categoriaId: g[0].categoriaId ?? null,
      totalParcelas: g[0].totalParcelas!,
      valorParcela: abertas[abertas.length - 1].valor,
      // Parcelas anteriores à primeira lançada (compra já em andamento) contam como pagas.
      pagas: primeiraComNumero - 1 + (g.length - abertas.length),
      restantes: abertas.length,
      valorRestante: abertas.reduce((s, l) => s + l.valor, 0),
      proximaFatura: abertas[0].fatura!,
      ultimaFatura: abertas[abertas.length - 1].fatura!,
    });
  }
  return lista.sort((a, b) => a.ultimaFatura.localeCompare(b.ultimaFatura) || b.valorRestante - a.valorRestante);
}

/** Limite disponível: limite menos tudo o que está em faturas não pagas (inclui parcelas futuras). */
export function limiteDisponivel(
  cartao: Cartao,
  lancamentos: readonly Lancamento[],
  pagamentos: readonly PagamentoFatura[],
  hoje: DataISO,
): { limite: Centavos; usado: Centavos; disponivel: Centavos } | null {
  if (!cartao.limite || cartao.limite <= 0) return null;
  const usado = Math.max(
    0,
    resumoDasFaturas(cartao, lancamentos, pagamentos, hoje)
      .filter((f) => f.situacao !== 'paga')
      .reduce((s, f) => s + f.restante, 0),
  );
  return { limite: cartao.limite, usado, disponivel: cartao.limite - usado };
}
