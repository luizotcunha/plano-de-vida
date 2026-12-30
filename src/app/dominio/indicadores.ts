import { mesDaData, somarMeses } from './datas';
import { MINIMO_MESMO_VALOR } from './importacao';
import { LinhaCategoria, realizadoPorCategoria } from './planejamento';
import { normalizar } from './texto';
import { ativo, Categoria, Centavos, Conta, DataISO, Lancamento, MesISO, PagamentoFatura } from './tipos';

/** Meses usados na média por categoria. */
const MESES_MEDIA_CATEGORIA = 3;
/** Fora do normal: 30% acima da média e ao menos R$ 100 a mais. */
const FATOR_FORA = 1.3;
const MINIMO_FORA = 10000;
const DIAS_DUPLICADOS = 30;

export interface ParametrosCategorias {
  hoje: DataISO;
  inicioUso: DataISO;
  categorias: readonly Categoria[];
  contas: readonly Conta[];
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
}

/** O mês já terminou e começou depois do início de uso (senão a comparação engana). */
export function mesCompletoDeUso(mes: MesISO, hoje: DataISO, inicioUso: DataISO): boolean {
  const primeiro = inicioUso.endsWith('-01') ? mesDaData(inicioUso) : somarMeses(mesDaData(inicioUso), 1);
  return mes >= primeiro && mes < mesDaData(hoje);
}

function saidasPorCategoria(mes: MesISO, p: ParametrosCategorias): LinhaCategoria[] {
  return realizadoPorCategoria(mes, p.categorias, p.contas, p.lancamentos, p.pagamentos).filter((l) => l.tipo === 'saida');
}

/** Gasto do mês por categoria, ou null se o mês não foi usado por inteiro. */
export function gastoPorCategoria(mes: MesISO, p: ParametrosCategorias): Map<string, Centavos> | null {
  if (!mesCompletoDeUso(mes, p.hoje, p.inicioUso)) return null;
  return new Map(saidasPorCategoria(mes, p).map((l) => [l.categoriaId ?? '', l.realizado]));
}

/**
 * Média mensal por categoria nos 3 meses completos antes do mês (ou antes do
 * mês atual, se ele for futuro). Null sem 3 meses completos de uso.
 */
export function mediaPorCategoria(mes: MesISO, p: ParametrosCategorias): Map<string, Centavos> | null {
  const atual = mesDaData(p.hoje);
  const base = mes < atual ? mes : atual;
  const media = new Map<string, Centavos>();
  for (let i = 1; i <= MESES_MEDIA_CATEGORIA; i++) {
    const gasto = gastoPorCategoria(somarMeses(base, -i), p);
    if (!gasto) return null;
    for (const [id, v] of gasto) media.set(id, (media.get(id) ?? 0) + v / MESES_MEDIA_CATEGORIA);
  }
  return new Map([...media].map(([id, v]) => [id, Math.round(v)]));
}

export interface CategoriaFora {
  categoriaId: string;
  nome: string;
  valor: Centavos;
  media: Centavos;
}

/** Categorias com gasto lançado neste mês bem acima da média, da maior diferença para a menor. */
export function categoriasForaDoNormal(p: ParametrosCategorias): CategoriaFora[] {
  const mes = mesDaData(p.hoje);
  const media = mediaPorCategoria(mes, p);
  if (!media) return [];
  return saidasPorCategoria(mes, p)
    .flatMap((l) => (l.categoriaId ? [{ categoriaId: l.categoriaId, nome: l.nome, valor: l.realizado, media: media.get(l.categoriaId) ?? 0 }] : []))
    .filter((c) => c.media > 0 && c.valor > c.media * FATOR_FORA && c.valor - c.media >= MINIMO_FORA)
    .sort((a, b) => b.valor - b.media - (a.valor - a.media));
}

/** Entrada ou saída sem categoria (transferência, aporte e ajuste de saldo não têm). */
export function semCategoria(l: Lancamento): boolean {
  return ativo(l) && (l.tipo === 'entrada' || l.tipo === 'saida') && !l.categoriaId;
}

/** Mês mais recente (até hoje, nos últimos 3) com lançamentos sem categoria. */
export function mesComSemCategoria(lancamentos: readonly Lancamento[], hoje: DataISO): { mes: MesISO; quantos: number } | null {
  const limite = somarMeses(mesDaData(hoje), -2);
  const porMes = new Map<MesISO, number>();
  for (const l of lancamentos) {
    const mes = mesDaData(l.data);
    if (l.data <= hoje && mes >= limite && semCategoria(l)) porMes.set(mes, (porMes.get(mes) ?? 0) + 1);
  }
  const mes = [...porMes.keys()].sort().pop();
  return mes ? { mes, quantos: porMes.get(mes)! } : null;
}

/**
 * Pares com mesmo tipo, valor, conta e data nos últimos 30 dias. Não conta
 * como suspeito: parcelas, recorrentes, dois itens vindos do banco (ele sabe
 * que são dois) e dois digitados com descrições diferentes.
 */
export function possiveisDuplicados(lancamentos: readonly Lancamento[], hoje: DataISO): [Lancamento, Lancamento][] {
  const desde = new Date(Date.parse(hoje) - DIAS_DUPLICADOS * 86_400_000).toISOString().slice(0, 10);
  const grupos = new Map<string, Lancamento[]>();
  for (const l of lancamentos) {
    if (!ativo(l) || l.data < desde || l.data > hoje || l.grupoId || l.recorrenciaId || l.tipo === 'ajuste') continue;
    const chave = [l.tipo, l.valor, l.contaId, l.contaDestinoId ?? '', l.data].join('|');
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  const pares: [Lancamento, Lancamento][] = [];
  for (const g of grupos.values()) {
    g.sort((a, b) => a.id.localeCompare(b.id));
    const par = g.flatMap((a, i) => g.slice(i + 1).map((b): [Lancamento, Lancamento] => [a, b])).find(([a, b]) => suspeitos(a, b));
    if (par) pares.push(par);
  }
  return pares.sort((a, b) => b[0].data.localeCompare(a[0].data));
}

/** Mesmo gasto na conta e no cartão (mesmo dia e valor, a partir de R$ 10), nos últimos 30 dias. */
export function repetidosEntreContaECartao(
  lancamentos: readonly Lancamento[],
  contas: readonly Conta[],
  hoje: DataISO,
): [Lancamento, Lancamento][] {
  const desde = new Date(Date.parse(hoje) - DIAS_DUPLICADOS * 86_400_000).toISOString().slice(0, 10);
  const cartoes = new Set(contas.filter((c) => c.tipo === 'cartao').map((c) => c.id));
  const saidas = lancamentos.filter(
    (l) => ativo(l) && l.tipo === 'saida' && l.valor >= MINIMO_MESMO_VALOR && l.data >= desde && l.data <= hoje && !l.recorrenciaId && !l.totalParcelas,
  );
  const noCartao = saidas.filter((l) => cartoes.has(l.contaId));
  const usados = new Set<string>();
  return saidas
    .filter((l) => !cartoes.has(l.contaId))
    .flatMap((a): [Lancamento, Lancamento][] => {
      // Os dois vindos do banco: ele sabe que são dois.
      const b = noCartao.find((x) => !usados.has(x.id) && x.data === a.data && x.valor === a.valor && !(x.importadoId && a.importadoId));
      if (!b) return [];
      usados.add(b.id);
      return [[a, b]];
    })
    .sort((a, b) => b[0].data.localeCompare(a[0].data));
}

function suspeitos(a: Lancamento, b: Lancamento): boolean {
  if (a.importadoId && b.importadoId) return false;
  if (a.importadoId || b.importadoId) return true; // o banco escreve a descrição de outro jeito
  const da = normalizar(a.descricao ?? '');
  const db = normalizar(b.descricao ?? '');
  return !da || !db || da === db;
}

export interface SaudeDoMes {
  /** Parte da renda que não virou gasto (0 a 1; negativa se gastou mais). Null sem renda. */
  poupanca: number | null;
  /** Parte da renda já tomada por recorrentes e parcelas. Null sem renda. */
  comprometida: number | null;
  compromissos: Centavos;
  /** Por quantos meses a reserva paga o gasto médio. Null sem gasto médio. */
  mesesDeReserva: number | null;
}

export function saudeDoMes(p: {
  entradas: Centavos;
  saidas: Centavos;
  recorrentes: Centavos;
  parcelas: Centavos;
  reserva: Centavos;
  gastoMedio: Centavos;
}): SaudeDoMes {
  const compromissos = p.recorrentes + p.parcelas;
  const temRenda = p.entradas > 0;
  return {
    poupanca: temRenda ? (p.entradas - p.saidas) / p.entradas : null,
    comprometida: temRenda ? compromissos / p.entradas : null,
    compromissos,
    mesesDeReserva: p.gastoMedio > 0 ? p.reserva / p.gastoMedio : null,
  };
}
