import { mesesCompletos } from './datas';
import { fracao } from './dinheiro';
import { ativo, Centavos, DataISO, Lancamento, Meta, PontosBase } from './tipos';

/** Meses até o prazo: no mínimo 1. */
export function mesesAtePrazo(hoje: DataISO, prazo: DataISO): number {
  return Math.max(1, mesesCompletos(hoje, prazo));
}

/** Valor da meta corrigido pela inflação base até o prazo. */
export function valorCorrigido(valorHoje: Centavos, meses: number, inflacaoBase: PontosBase): number {
  return valorHoje * Math.pow(1 + fracao(inflacaoBase), meses / 12);
}

/** Guardado na meta = guardado inicial + aportes com destino a ela (até hoje). */
export function guardadoDaMeta(meta: Meta, lancamentos: readonly Lancamento[], hoje: DataISO): Centavos {
  return lancamentos.reduce(
    (soma, l) =>
      ativo(l) && l.tipo === 'aporte' && l.destinoAporte === 'meta' && l.metaId === meta.id && l.data <= hoje
        ? soma + l.valor
        : soma,
    meta.guardadoInicial,
  );
}

export interface SituacaoMeta {
  meta: Meta;
  meses: number;
  corrigido: number;
  guardado: Centavos;
  /** Quanto guardar por mês (sem arredondar). */
  porMes: number;
}

export function situacaoDaMeta(
  meta: Meta,
  guardado: Centavos,
  hoje: DataISO,
  inflacaoBase: PontosBase,
): SituacaoMeta {
  const meses = mesesAtePrazo(hoje, meta.prazo);
  const corrigido = valorCorrigido(meta.valorHoje, meses, inflacaoBase);
  return { meta, meses, corrigido, guardado, porMes: Math.max(0, (corrigido - guardado) / meses) };
}

export function situacaoDasMetas(
  metas: readonly Meta[],
  lancamentos: readonly Lancamento[],
  hoje: DataISO,
  inflacaoBase: PontosBase,
): SituacaoMeta[] {
  return metas
    .filter(ativo)
    .map((m) => situacaoDaMeta(m, guardadoDaMeta(m, lancamentos, hoje), hoje, inflacaoBase));
}
