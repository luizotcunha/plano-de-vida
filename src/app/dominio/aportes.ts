import { arredondar, dividirProporcional, fracao } from './dinheiro';
import { Centavos, ClasseInvestimento, PontosBase } from './tipos';

export interface DivisaoAporte {
  reserva: Centavos;
  metas: Centavos;
  longoPrazo: Centavos;
  porClasse: { nome: string; valor: Centavos }[];
  reservaIdeal: Centavos;
}

/** Percentuais das classes somam 100%? */
export function classesSomam100(classes: readonly ClasseInvestimento[]): boolean {
  return classes.reduce((s, c) => s + c.percentual, 0) === 10000;
}

/**
 * Sugestão de divisão do aporte mensal, nesta ordem:
 * 1) reserva = menor entre (o que falta) e (aporte x pctReserva)
 * 2) metas = menor entre (aporte - reserva) e (total mensal das metas)
 * 3) longo prazo = o restante, dividido pelos percentuais das classes.
 * Resultados arredondados para centavos; a soma fecha com o aporte.
 */
export function dividirAporte(params: {
  aporte: Centavos;
  pctReserva: PontosBase;
  gastoMedio: number;
  mesesReserva: number;
  reservaAtual: Centavos;
  totalMensalMetas: number;
  classes: readonly ClasseInvestimento[];
}): DivisaoAporte {
  if (!classesSomam100(params.classes)) {
    throw new RangeError('Os percentuais das classes devem somar 100%.');
  }
  const reservaIdeal = params.gastoMedio * params.mesesReserva;
  const falta = Math.max(0, reservaIdeal - params.reservaAtual);
  const reservaBruta = Math.min(falta, params.aporte * fracao(params.pctReserva));
  const metasBruta = Math.max(0, Math.min(params.aporte - reservaBruta, params.totalMensalMetas));
  const reserva = arredondar(reservaBruta);
  const metas = arredondar(metasBruta);
  const longoPrazo = params.aporte - reserva - metas;
  const valores = dividirProporcional(
    longoPrazo,
    params.classes.map((c) => c.percentual),
  );
  return {
    reserva,
    metas,
    longoPrazo,
    porClasse: params.classes.map((c, i) => ({ nome: c.nome, valor: valores[i] })),
    reservaIdeal: arredondar(reservaIdeal),
  };
}
