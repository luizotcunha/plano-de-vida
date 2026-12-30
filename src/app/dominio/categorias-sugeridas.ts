import { chaveDescricao, normalizar } from './texto';
import { ativo, Lancamento, RegraCategoria } from './tipos';

export interface Sugestao {
  categoriaId: string;
  origem: 'regra' | 'historico';
}

/**
 * Sugere a categoria de um lançamento pela descrição:
 * 1) regra cujo texto aparece na descrição (o texto mais longo vence);
 * 2) senão, a categoria mais usada em lançamentos anteriores do mesmo
 *    tipo com a mesma descrição (ignorando números).
 */
export function sugerirCategoria(
  descricao: string,
  tipo: 'entrada' | 'saida',
  regras: readonly RegraCategoria[],
  historico: readonly Lancamento[],
): Sugestao | null {
  const texto = normalizar(descricao);
  if (texto.length < 2) return null;
  const regra = regras
    .filter((r) => ativo(r) && r.tipo === tipo && r.contem && texto.includes(normalizar(r.contem)))
    .sort((a, b) => b.contem.length - a.contem.length)[0];
  if (regra) return { categoriaId: regra.categoriaId, origem: 'regra' };

  const chave = chaveDescricao(descricao);
  if (!chave) return null;
  const contagem = new Map<string, { n: number; ultima: string }>();
  for (const l of historico) {
    if (!ativo(l) || l.tipo !== tipo || !l.categoriaId || !l.descricao) continue;
    if (chaveDescricao(l.descricao) !== chave) continue;
    const c = contagem.get(l.categoriaId) ?? { n: 0, ultima: '' };
    c.n++;
    if (l.data > c.ultima) c.ultima = l.data;
    contagem.set(l.categoriaId, c);
  }
  const melhor = [...contagem.entries()].sort((a, b) => b[1].n - a[1].n || b[1].ultima.localeCompare(a[1].ultima))[0];
  return melhor ? { categoriaId: melhor[0], origem: 'historico' } : null;
}

/** Descrições já usadas (para completar ao digitar), mais frequentes primeiro. */
export function descricoesFrequentes(historico: readonly Lancamento[], limite = 200): string[] {
  const contagem = new Map<string, { texto: string; n: number }>();
  for (const l of historico) {
    if (!ativo(l) || !l.descricao) continue;
    const chave = normalizar(l.descricao);
    const c = contagem.get(chave) ?? { texto: l.descricao, n: 0 };
    c.n++;
    contagem.set(chave, c);
  }
  return [...contagem.values()].sort((a, b) => b.n - a.n).slice(0, limite).map((c) => c.texto);
}

const LIMITE_REGRA = 80;

/** Outros lançamentos com a mesma descrição (sem os números) e outra categoria. */
export function parecidosComOutraCategoria(
  l: Pick<Lancamento, 'id' | 'tipo' | 'descricao'>,
  categoriaId: string,
  lancamentos: readonly Lancamento[],
): Lancamento[] {
  const chave = chaveDescricao(l.descricao ?? '');
  if (!chave) return [];
  return lancamentos.filter(
    (x) => ativo(x) && x.id !== l.id && x.tipo === l.tipo && x.categoriaId !== categoriaId && chaveDescricao(x.descricao ?? '') === chave,
  );
}

/**
 * Regra que faz o app lembrar a categoria escolhida: a que já existe para o
 * mesmo texto (a atualizar) ou uma nova. Null se a descrição é curta demais.
 */
export function regraParaLembrar(
  descricao: string,
  tipo: 'entrada' | 'saida',
  categoriaId: string,
  regras: readonly RegraCategoria[],
): { id: string | null; dados: Pick<RegraCategoria, 'contem' | 'tipo' | 'categoriaId'> } | null {
  const contem = normalizar(descricao).slice(0, LIMITE_REGRA).trim();
  if (contem.length < 3) return null;
  const existente = regras.find((r) => ativo(r) && r.tipo === tipo && normalizar(r.contem) === contem);
  return { id: existente?.id ?? null, dados: { contem, tipo, categoriaId } };
}
