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
