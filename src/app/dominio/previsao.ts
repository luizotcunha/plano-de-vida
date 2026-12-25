import { comprasDaFatura, faturaPaga, faturaSugerida, vencimentoDaFatura } from './cartao';
import { mesDaData, somarMeses, dataNoMes } from './datas';
import { mesDaDespesa } from './despesas';
import { ValoresOrcamento } from './planejamento';
import { dataDaOcorrencia, idOcorrencia, valeNoMes } from './recorrencias';
import { ativo, Categoria, Centavos, Conta, DataISO, Lancamento, MesISO, PagamentoFatura, Recorrencia } from './tipos';

export type TipoEvento = 'entrada' | 'saida' | 'fatura' | 'orcamento' | 'orcamentoEntrada';

/** Movimento futuro que muda o total das contas (não cartões). */
export interface EventoPrevisto {
  data: DataISO;
  /** Com sinal: positivo entra, negativo sai. */
  valor: Centavos;
  tipo: TipoEvento;
  descricao: string;
}

export interface MesPrevisto {
  mes: MesISO;
  entradas: Centavos;
  saidas: Centavos;
  saldoFim: Centavos;
}

export interface Previsao {
  meses: MesPrevisto[];
  eventos: EventoPrevisto[];
  /** Quanto dá para gastar até a próxima entrada sem faltar para os compromissos. */
  seguroParaGastar: { valor: Centavos; ate: DataISO; temEntrada: boolean };
}

export interface ParametrosPrevisao {
  hoje: DataISO;
  /** Quantos meses (incluindo o atual). */
  meses: number;
  /** Saldo somado das contas hoje. */
  saldoAtual: Centavos;
  contas: readonly Conta[];
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
  recorrencias: readonly Recorrencia[];
  categorias: readonly Categoria[];
  /** Orçamento do ano, para estimar os gastos variáveis ainda não lançados. */
  orcamento?: (ano: number) => ValoresOrcamento | undefined;
}

/**
 * Previsão do saldo das contas mês a mês:
 * - lançamentos futuros já registrados (entradas, saídas, aportes, ajustes);
 * - contas fixas/assinaturas ainda não geradas;
 * - faturas de cartão em aberto, pagas no vencimento (com as parcelas e
 *   assinaturas no cartão);
 * - opcional: o que falta gastar (ou receber) do orçamento de cada mês.
 */
export function preverSaldo(p: ParametrosPrevisao): Previsao {
  const mesAtual = mesDaData(p.hoje);
  const ultimoMes = somarMeses(mesAtual, p.meses - 1);
  const contas = new Map(p.contas.filter(ativo).map((c) => [c.id, c]));
  const eventos: EventoPrevisto[] = [];
  const amanha = proximoDia(p.hoje);

  // 1) Lançamentos futuros em contas (cartão entra pela fatura).
  const futurosEmCartao: Lancamento[] = [];
  for (const l of p.lancamentos) {
    if (!ativo(l) || l.data <= p.hoje) continue;
    const conta = contas.get(l.contaId);
    if (!conta) continue;
    if (conta.tipo === 'cartao') continue;
    const v = valorNaConta(l);
    if (v !== 0) eventos.push({ data: l.data, valor: v, tipo: v > 0 ? 'entrada' : 'saida', descricao: l.descricao || rotulo(l) });
  }

  // 2) Recorrências ainda não geradas (virtuais).
  const existentes = new Set(p.lancamentos.map((l) => l.id));
  const virtuaisCartao: Lancamento[] = [];
  for (const r of p.recorrencias) {
    for (let m = mesAtual; m <= ultimoMes; m = somarMeses(m, 1)) {
      if (!valeNoMes(r, m) || existentes.has(idOcorrencia(r, m))) continue;
      const data = dataDaOcorrencia(r, m);
      if (data <= p.hoje) continue;
      const conta = contas.get(r.contaId);
      if (!conta) continue;
      const l: Lancamento = {
        id: idOcorrencia(r, m),
        tipo: r.tipo,
        data,
        valor: r.valor,
        contaId: r.contaId,
        categoriaId: r.categoriaId ?? null,
        descricao: r.descricao,
        recorrenciaId: r.id,
      };
      if (conta.tipo === 'cartao') {
        l.fatura = faturaSugerida(conta, data, p.pagamentos);
        virtuaisCartao.push(l);
      } else {
        const v = valorNaConta(l);
        eventos.push({ data, valor: v, tipo: v > 0 ? 'entrada' : 'saida', descricao: r.descricao });
      }
    }
  }
  futurosEmCartao.push(...virtuaisCartao);

  // 3) Faturas em aberto (inclui parcelas e assinaturas no cartão), pagas no vencimento.
  for (const c of contas.values()) {
    if (c.tipo !== 'cartao') continue;
    const todas = [...p.lancamentos.filter((l) => ativo(l) && l.contaId === c.id), ...futurosEmCartao.filter((l) => l.contaId === c.id)];
    const faturas = new Set<MesISO>();
    for (const l of todas) if (l.tipo === 'saida' && l.fatura) faturas.add(l.fatura);
    if (c.faturaInicialMes && c.faturaInicial) faturas.add(c.faturaInicialMes);
    for (const f of faturas) {
      if (faturaPaga(c.id, f, p.pagamentos)) continue;
      const vencimento = vencimentoDaFatura(f, c.diaVencimento);
      if (mesDaData(vencimento) > ultimoMes) continue;
      const total =
        comprasDaFatura(c.id, f, todas).reduce((s, l) => s + l.valor, 0) +
        (c.faturaInicialMes === f ? c.faturaInicial : 0);
      if (total <= 0) continue;
      eventos.push({ data: vencimento <= p.hoje ? amanha : vencimento, valor: -total, tipo: 'fatura', descricao: `Fatura ${c.nome}` });
    }
  }

  // 4) Orçamento: o que ainda falta gastar/receber em cada mês.
  if (p.orcamento) {
    const mapaContas = new Map(p.contas.map((c) => [c.id, c]));
    const todos = [...p.lancamentos.filter(ativo), ...futurosEmCartao, ...recorrenciasVirtuaisEmContas(p, mesAtual, ultimoMes, existentes)];
    for (let m = mesAtual; m <= ultimoMes; m = somarMeses(m, 1)) {
      const valores = p.orcamento(Number(m.slice(0, 4)));
      if (!valores) continue;
      const indice = Number(m.slice(5, 7)) - 1;
      const realizado = new Map<string, Centavos>();
      for (const l of todos) {
        if (!l.categoriaId) continue;
        const mes = l.tipo === 'entrada' ? mesDaData(l.data) : mesDaDespesa(l, mapaContas, p.pagamentos);
        if (mes === m) realizado.set(l.categoriaId, (realizado.get(l.categoriaId) ?? 0) + l.valor);
      }
      const fimDoMes = dataNoMes(m, 31);
      for (const cat of p.categorias) {
        if (!ativo(cat) || !cat.ativa) continue;
        const previsto = valores[cat.id]?.[indice] ?? 0;
        const falta = previsto - (realizado.get(cat.id) ?? 0);
        if (falta <= 0) continue;
        const data = fimDoMes <= p.hoje ? amanha : fimDoMes;
        eventos.push(
          cat.tipo === 'saida'
            ? { data, valor: -falta, tipo: 'orcamento', descricao: `${cat.nome} (orçamento)` }
            : { data, valor: falta, tipo: 'orcamentoEntrada', descricao: `${cat.nome} (orçamento)` },
        );
      }
    }
  }

  eventos.sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor);

  // Meses
  const meses: MesPrevisto[] = [];
  let saldo = p.saldoAtual;
  for (let m = mesAtual; m <= ultimoMes; m = somarMeses(m, 1)) {
    let entradas = 0;
    let saidas = 0;
    for (const e of eventos) {
      if (mesDaData(e.data) !== m) continue;
      if (e.valor > 0) entradas += e.valor;
      else saidas -= e.valor;
    }
    saldo += entradas - saidas;
    meses.push({ mes: m, entradas, saidas, saldoFim: saldo });
  }

  // Seguro para gastar: até a próxima entrada conhecida (sem contar o orçamento).
  const proximaEntrada = eventos.find((e) => e.tipo === 'entrada');
  const ate = proximaEntrada ? proximaEntrada.data : dataNoMes(mesAtual, 31);
  const compromissos = eventos
    .filter((e) => (e.tipo === 'saida' || e.tipo === 'fatura') && (proximaEntrada ? e.data < ate : e.data <= ate))
    .reduce((s, e) => s - e.valor, 0);
  return {
    meses,
    eventos,
    seguroParaGastar: { valor: p.saldoAtual - compromissos, ate, temEntrada: !!proximaEntrada },
  };
}

function recorrenciasVirtuaisEmContas(p: ParametrosPrevisao, de: MesISO, ate: MesISO, existentes: Set<string>): Lancamento[] {
  const lista: Lancamento[] = [];
  for (const r of p.recorrencias) {
    for (let m = de; m <= ate; m = somarMeses(m, 1)) {
      if (!valeNoMes(r, m) || existentes.has(idOcorrencia(r, m))) continue;
      const data = dataDaOcorrencia(r, m);
      if (data <= p.hoje) continue;
      const conta = p.contas.find((c) => c.id === r.contaId);
      if (!conta || conta.tipo === 'cartao') continue;
      lista.push({ id: idOcorrencia(r, m), tipo: r.tipo, data, valor: r.valor, contaId: r.contaId, categoriaId: r.categoriaId ?? null });
    }
  }
  return lista;
}

/** Efeito de um lançamento no total das contas (transferência entre contas = 0). */
function valorNaConta(l: Lancamento): Centavos {
  switch (l.tipo) {
    case 'entrada':
      return l.valor;
    case 'saida':
    case 'aporte':
      return -l.valor;
    case 'ajuste':
      return l.valor;
    case 'transferencia':
      return 0;
  }
}

function rotulo(l: Lancamento): string {
  return { entrada: 'Entrada', saida: 'Saída', aporte: 'Aporte', transferencia: 'Transferência', ajuste: 'Ajuste' }[l.tipo];
}

function proximoDia(data: DataISO): DataISO {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

