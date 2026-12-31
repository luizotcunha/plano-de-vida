import { diasNoMes, mesDaData, partesData, somarMeses } from './datas';
import { gastosPorMes } from './gastos';
import { MesPrevisto } from './previsao';
import { valeNoMes } from './recorrencias';
import { ativo, Categoria, Centavos, Conta, DataISO, Lancamento, MesISO, PagamentoFatura, Recorrencia } from './tipos';

const MESES = 6;
/** Peso do mês atual (quando completo); cada mês anterior pesa metade do seguinte. */
const PESO_ATUAL = 4;
/** Com recorrente que cobre ao menos esta parte da média, vale a recorrente. */
const COBERTURA_RECORRENTE = 0.5;
/** Chave do ajuste das entradas (as demais são IDs de categoria). */
export const AJUSTE_ENTRADAS = '#entradas';

export type OrigemTipico = 'recorrente' | 'historico' | 'pontual';

export interface LinhaTipica {
  /** '' = sem categoria. */
  categoriaId: string;
  nome: string;
  valores: Centavos[];
  origem: OrigemTipico;
  /** Valor calculado pelo app. */
  calculado: Centavos;
  /** Valor usado: o calculado ou o que a pessoa escreveu. */
  valor: Centavos;
  ajustado: boolean;
}

export interface MesTipico {
  meses: MesISO[];
  linhas: LinhaTipica[];
  gasto: Centavos;
  /** Parte do gasto que não é recorrente: a que dá para mudar. */
  diaADia: Centavos;
  entradas: Centavos;
  entradasCalculadas: Centavos;
  origemEntradas: 'recorrente' | 'historico';
  sobra: Centavos;
}

/** Parte do mês que já passou (0 a 1), contando hoje. */
export function parteDoMes(hoje: DataISO): number {
  const { ano, mes, dia } = partesData(hoje);
  return dia / diasNoMes(ano, mes);
}

/**
 * Média que dá mais peso aos meses recentes. O último valor é o do mês atual:
 * pesa conforme o que já passou dele, e o que falta é completado com a média
 * dos anteriores (senão o começo do mês puxaria a média para baixo).
 */
export function mediaPonderada(valores: readonly Centavos[], parte: number): Centavos {
  const anteriores = valores.slice(0, -1);
  const atual = valores[valores.length - 1] ?? 0;
  let soma = 0;
  let pesos = 0;
  anteriores.forEach((v, i) => {
    const peso = PESO_ATUAL / 2 ** (anteriores.length - i);
    soma += v * peso;
    pesos += peso;
  });
  const antes = pesos ? soma / pesos : 0;
  const pesoAtual = PESO_ATUAL * parte;
  return Math.max(0, Math.round((soma + (atual + antes * (1 - parte)) * pesoAtual) / (pesos + pesoAtual || 1)));
}

/**
 * Como é um mês comum daqui para a frente, por categoria:
 * - recorrente cadastrada que cobre a maior parte da categoria: vale ela;
 * - apareceu em um só mês, que já passou, de três ou mais: pontual, fica fora;
 * - o resto: média ponderada dos últimos meses.
 * Null enquanto não houver ao menos um mês anterior com gastos.
 */
export function mesTipico(p: {
  hoje: DataISO;
  inicioUso: DataISO;
  categorias: readonly Categoria[];
  contas: readonly Conta[];
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
  recorrencias: readonly Recorrencia[];
  ajustes: Readonly<Record<string, Centavos>>;
}): MesTipico | null {
  const g = gastosPorMes({ ...p, quantos: MESES });
  const pular = g.meses.filter((m) => m < mesDaData(p.inicioUso)).length;
  const meses = g.meses.slice(pular);
  if (meses.length < 2) return null;
  const parte = parteDoMes(p.hoje);
  // Inclui a que só começa no mês depois do próximo (ex.: parcela já paga adiantada).
  const proximos = [1, 2].map((n) => somarMeses(mesDaData(p.hoje), n));
  const vigentes = p.recorrencias.filter((r) => ativo(r) && proximos.some((m) => valeNoMes(r, m)));
  const recorrentes = new Map<string, Centavos>();
  for (const r of vigentes) if (r.tipo === 'saida') recorrentes.set(r.categoriaId ?? '', (recorrentes.get(r.categoriaId ?? '') ?? 0) + r.valor);

  const nomes = new Map(p.categorias.map((c) => [c.id, c.nome]));
  const base = g.linhas.map((l) => ({ categoriaId: l.categoriaId, nome: l.nome, valores: l.valores.slice(pular) }));
  for (const id of recorrentes.keys()) {
    if (!base.some((l) => l.categoriaId === id)) base.push({ categoriaId: id, nome: nomes.get(id) ?? 'Sem categoria', valores: meses.map(() => 0) });
  }
  const linhas = base
    .filter((l) => recorrentes.has(l.categoriaId) || l.valores.some((v) => v !== 0))
    .map((l): LinhaTipica => {
      const media = mediaPonderada(l.valores, parte);
      const fixo = recorrentes.get(l.categoriaId) ?? 0;
      const comGasto = l.valores.filter((v) => v > 0).length;
      const pontual = meses.length >= 3 && comGasto === 1 && l.valores[l.valores.length - 1] <= 0;
      const origem: OrigemTipico = fixo > 0 && fixo >= media * COBERTURA_RECORRENTE ? 'recorrente' : pontual && !fixo ? 'pontual' : 'historico';
      const calculado = origem === 'recorrente' ? fixo : origem === 'pontual' ? 0 : media;
      const ajuste = p.ajustes[l.categoriaId || '-'];
      return { ...l, origem, calculado, valor: ajuste ?? calculado, ajustado: ajuste !== undefined };
    })
    .sort((a, b) => b.valor - a.valor || b.calculado - a.calculado || a.nome.localeCompare(b.nome, 'pt-BR'));

  const entradasFixas = vigentes.filter((r) => r.tipo === 'entrada').reduce((s, r) => s + r.valor, 0);
  const entradasDe = (mes: MesISO) => p.lancamentos.reduce((s, l) => (ativo(l) && l.tipo === 'entrada' && mesDaData(l.data) === mes ? s + l.valor : s), 0);
  const entradasCalculadas = entradasFixas || mediaPonderada(meses.map(entradasDe), parte);
  return somar({
    meses,
    linhas,
    entradas: p.ajustes[AJUSTE_ENTRADAS] ?? entradasCalculadas,
    entradasCalculadas,
    origemEntradas: entradasFixas ? 'recorrente' : 'historico',
  });
}

function somar(t: Omit<MesTipico, 'gasto' | 'diaADia' | 'sobra'>): MesTipico {
  const gasto = t.linhas.reduce((s, l) => s + l.valor, 0);
  const diaADia = t.linhas.reduce((s, l) => (l.origem === 'recorrente' ? s : s + l.valor), 0);
  return { ...t, gasto, diaADia, sobra: t.entradas - gasto };
}

/** Simula gastar menos (%) no que não é recorrente. */
export function comCorte(t: MesTipico, pct: number): MesTipico {
  if (!pct) return t;
  return somar({ ...t, linhas: t.linhas.map((l) => (l.origem === 'recorrente' ? l : { ...l, valor: Math.round(l.valor * (1 - pct / 100)) })) });
}

/**
 * Saldo no fim de cada mês somando à previsão o que ela não conhece: o que falta
 * para o gasto e para as entradas típicas (no mês atual, só os gastos dos dias
 * que faltam).
 */
export function saldoComGastos(meses: readonly MesPrevisto[], t: MesTipico, hoje: DataISO): Centavos[] {
  let extra = 0;
  return meses.map((m, i) => {
    extra += i === 0 ? Math.round(t.diaADia * (1 - parteDoMes(hoje))) : Math.max(0, t.gasto - m.saidas) - Math.max(0, t.entradas - m.entradas);
    return m.saldoFim - extra;
  });
}

/** Desconta uma compra dos saldos: à vista neste mês; parcelada a partir do próximo. */
export function comCompra(saldos: readonly Centavos[], valor: Centavos, parcelas: number): Centavos[] {
  const n = Math.max(1, Math.trunc(parcelas));
  if (n === 1) return saldos.map((s) => s - valor);
  return saldos.map((s, i) => s - Math.round((valor / n) * Math.min(i, n)));
}
