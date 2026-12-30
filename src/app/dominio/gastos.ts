import { mesDaData, somarMeses } from './datas';
import { mesDaDespesa } from './despesas';
import { realizadoPorCategoria } from './planejamento';
import { detectarRecorrentes, SugestaoRecorrencia } from './recorrencias';
import { chaveDescricao, normalizar } from './texto';
import { ativo, Categoria, Centavos, Conta, DataISO, Lancamento, MesISO, PagamentoFatura, Recorrencia } from './tipos';

interface Base {
  hoje: DataISO;
  categorias: readonly Categoria[];
  contas: readonly Conta[];
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
}

export interface LinhaGastos {
  /** '' = sem categoria. */
  categoriaId: string;
  nome: string;
  /** Um valor por mês, na ordem de "meses". */
  valores: Centavos[];
  total: Centavos;
}

export interface GastosPorMes {
  meses: MesISO[];
  linhas: LinhaGastos[];
  totais: Centavos[];
  /** Média dos meses já terminados (null se só há o atual). */
  media: Centavos | null;
}

/**
 * Gastos por categoria nos últimos meses, até o atual. O cartão conta no mês em
 * que a fatura é paga. Meses vazios do começo (antes de usar o app) não entram.
 */
export function gastosPorMes(p: Base & { quantos: number }): GastosPorMes {
  const atual = mesDaData(p.hoje);
  let meses = Array.from({ length: p.quantos }, (_, i) => somarMeses(atual, i + 1 - p.quantos));
  let porMes = meses.map((m) => realizadoPorCategoria(m, p.categorias, p.contas, p.lancamentos, p.pagamentos).filter((l) => l.tipo === 'saida'));
  const primeiro = porMes.findIndex((l) => l.length);
  if (primeiro < 0) return { meses: [], linhas: [], totais: [], media: null };
  meses = meses.slice(primeiro);
  porMes = porMes.slice(primeiro);
  const linhas = new Map<string, LinhaGastos>();
  porMes.forEach((lista, i) => {
    for (const l of lista) {
      const id = l.categoriaId ?? '';
      const x = linhas.get(id) ?? { categoriaId: id, nome: l.nome, valores: meses.map(() => 0), total: 0 };
      x.valores[i] += l.realizado;
      x.total += l.realizado;
      linhas.set(id, x);
    }
  });
  const totais = porMes.map((l) => l.reduce((s, x) => s + x.realizado, 0));
  const fechados = totais.slice(0, -1);
  return {
    meses,
    linhas: [...linhas.values()].sort((a, b) => b.total - a.total),
    totais,
    media: fechados.length ? Math.round(fechados.reduce((s, v) => s + v, 0) / fechados.length) : null,
  };
}

export interface GastoAgrupado {
  descricao: string;
  categoriaId: string | null;
  vezes: number;
  total: Centavos;
}

/** Despesas dos meses pedidos, somadas pela descrição (sem os números), da maior para a menor. */
export function maioresGastos(p: Omit<Base, 'hoje' | 'categorias'> & { meses: readonly MesISO[]; categoriaId?: string | null }): GastoAgrupado[] {
  const grupos = new Map<string, GastoAgrupado>();
  for (const l of despesasDosMeses(p)) {
    if (p.categoriaId != null && (l.categoriaId ?? '') !== p.categoriaId) continue;
    const descricao = l.descricao || 'Sem descrição';
    const chave = chaveDescricao(descricao) || descricao;
    const g = grupos.get(chave) ?? { descricao, categoriaId: l.categoriaId ?? null, vezes: 0, total: 0 };
    g.vezes++;
    g.total += l.valor;
    grupos.set(chave, g);
  }
  return [...grupos.values()].filter((g) => g.total > 0).sort((a, b) => b.total - a.total);
}

function despesasDosMeses(p: Omit<Base, 'hoje' | 'categorias'> & { meses: readonly MesISO[] }): Lancamento[] {
  const contas = new Map(p.contas.map((c) => [c.id, c]));
  const meses = new Set(p.meses);
  return p.lancamentos.filter((l) => {
    const m = mesDaDespesa(l, contas, p.pagamentos);
    return m !== null && meses.has(m);
  });
}

// ------------------------------------------------------- custo do crédito
const ENCARGO = /\bjuros\b|\biof\b|multa (por|de) atraso|\bencargos?\b|\brotativo\b|\banuidade\b/;
/** "MP*MP" é como o Mercado Pago mostra, na fatura, o Pix feito com o cartão. */
const PIX_CREDITO = /^mp ?\*? ?mp$|pix (no|com|via) (cartao de )?credito|\bpix credito\b|\bpix parcelado\b/;

export interface CustoCredito {
  mes: MesISO;
  /** Juros, IOF, multa por atraso, anuidade. */
  encargos: Centavos;
  /** Pix pago com o cartão: gasto que vira fatura e costuma ter taxa embutida. */
  pixNoCredito: Centavos;
}

export function custoDoCredito(p: Omit<Base, 'hoje' | 'categorias'> & { meses: readonly MesISO[] }): CustoCredito[] {
  const contas = new Map(p.contas.map((c) => [c.id, c]));
  const r = new Map(p.meses.map((mes): [MesISO, CustoCredito] => [mes, { mes, encargos: 0, pixNoCredito: 0 }]));
  for (const l of despesasDosMeses(p)) {
    const x = r.get(mesDaDespesa(l, contas, p.pagamentos)!)!;
    const d = normalizar(l.descricao ?? '');
    if (ENCARGO.test(d)) x.encargos += l.valor;
    else if (contas.get(l.contaId)?.tipo === 'cartao' && PIX_CREDITO.test(d)) x.pixNoCredito += l.valor;
  }
  return [...r.values()];
}

// ------------------------------------------------------- assinaturas
const CONHECIDAS =
  /netflix|spotify|disney|\bhbo\b|globoplay|prime video|amazon prime|youtube|google (one|storage)|icloud|apple\.com|adobe|\bclaude\b|openai|chatgpt|canva|dropbox|wellhub|gympass|totalpass|smart ?fit|deezer|crunchyroll|paramount|\bvivo\b|\bclaro\b|playstation plus|game pass|audible|kindle unlimited|duolingo/;
const DIAS_RECENTE = 45;

export interface AssinaturaDetectada extends SugestaoRecorrencia {
  /** Identifica a cobrança (para ignorar). */
  chave: string;
  ultima: DataISO;
}

/**
 * Cobranças que parecem mensais e não estão nas recorrentes: as que se repetem
 * (detectarRecorrentes), as da categoria Assinaturas e as de serviços
 * conhecidos, com cobrança nos últimos 45 dias.
 */
export function detectarAssinaturas(p: Base & { recorrencias: readonly Recorrencia[] }): AssinaturaDetectada[] {
  const chaveDe = (x: { contaId: string; descricao?: string }) => `${x.contaId}|${chaveDescricao(x.descricao ?? '')}`;
  const daCategoria = new Set(p.categorias.filter((c) => normalizar(c.nome).startsWith('assinatura')).map((c) => c.id));
  const desde = new Date(Date.parse(p.hoje) - DIAS_RECENTE * 86_400_000).toISOString().slice(0, 10);
  const recorrentes = p.recorrencias.filter((r) => ativo(r) && r.tipo === 'saida');
  // Cadastrada com outro nome: mesma conta e categoria e valor próximo.
  const cadastrada = (l: { contaId: string; descricao?: string; categoriaId?: string | null; valor: Centavos }) =>
    recorrentes.some(
      (r) => chaveDe(r) === chaveDe(l) || (r.contaId === l.contaId && !!l.categoriaId && r.categoriaId === l.categoriaId && Math.abs(r.valor - l.valor) <= l.valor * 0.02),
    );

  const lista = new Map<string, AssinaturaDetectada>();
  const grupos = new Map<string, Lancamento[]>();
  for (const l of p.lancamentos) {
    if (!ativo(l) || l.tipo !== 'saida' || l.valor <= 0 || l.recorrenciaId || l.totalParcelas || l.data > p.hoje || !chaveDescricao(l.descricao ?? '')) continue;
    if (!daCategoria.has(l.categoriaId ?? '') && !CONHECIDAS.test(normalizar(l.descricao!))) continue;
    grupos.set(chaveDe(l), [...(grupos.get(chaveDe(l)) ?? []), l]);
  }
  for (const [chave, g] of grupos) {
    const u = g.reduce((a, b) => (b.data >= a.data ? b : a));
    if (u.data < desde || cadastrada(u)) continue;
    lista.set(chave, {
      chave,
      descricao: u.descricao!,
      contaId: u.contaId,
      categoriaId: u.categoriaId ?? null,
      valor: u.valor,
      dia: Number(u.data.slice(8, 10)),
      meses: [...new Set(g.map((l) => mesDaData(l.data)))].sort(),
      ultima: u.data,
    });
  }
  // Mais de uma vez no mesmo mês é hábito (posto, padaria), não mensalidade.
  const porMes = new Map<string, number>();
  for (const l of p.lancamentos) {
    if (!ativo(l) || l.tipo !== 'saida') continue;
    const k = `${chaveDe(l)}|${mesDaData(l.data)}`;
    porMes.set(k, (porMes.get(k) ?? 0) + 1);
  }
  for (const s of detectarRecorrentes(p.lancamentos, p.recorrencias, p.hoje)) {
    const chave = chaveDe(s);
    if (lista.has(chave) || cadastrada(s) || s.meses.some((m) => porMes.get(`${chave}|${m}`)! > 1)) continue;
    const mes = s.meses[s.meses.length - 1];
    lista.set(chave, { ...s, chave, ultima: `${mes}-${String(s.dia).padStart(2, '0')}` });
  }
  return [...lista.values()].sort((a, b) => b.valor - a.valor);
}

/** Recorrente já preenchida a partir da cobrança, começando no mês seguinte à última. */
export function recorrenciaDaSugestao(s: SugestaoRecorrencia): Partial<Recorrencia> {
  return {
    descricao: s.descricao.replace(/\s*\d{1,2}\/\d{2,4}\s*$/, '').trim() || s.descricao,
    tipo: 'saida',
    valor: s.valor,
    contaId: s.contaId,
    categoriaId: s.categoriaId,
    dia: s.dia,
    inicio: somarMeses(s.meses[s.meses.length - 1], 1),
  };
}
