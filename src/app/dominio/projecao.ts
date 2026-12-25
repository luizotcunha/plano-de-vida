import { fracao } from './dinheiro';
import { Cenario, ClasseInvestimento, DataISO, NomeCenario, PontosBase } from './tipos';

export const ANOS_PROJECAO = 40;

export interface MetaNaProjecao {
  prazo: DataISO;
  /** Quanto guardar por mês para a meta. */
  porMes: number;
}

export interface ParametrosProjecao {
  idade: number;
  idadeAlvo: number;
  anoBase: number;
  aporteMensal: number;
  crescimentoAporte: PontosBase;
  rendaDesejada: number;
  taxaRetirada: PontosBase;
  classes: readonly ClasseInvestimento[];
  reserva: number;
  investimentos: number;
  guardadoMetas: number;
  metas: readonly MetaNaProjecao[];
}

export interface AnoProjecao {
  n: number;
  ano: number;
  idade: number;
  aporte: number;
  saldo: number;
}

export interface ResultadoCenario {
  cenario: NomeCenario;
  nominal: number;
  real: number;
  anos: AnoProjecao[];
  /** Patrimônio na idade alvo (valores de hoje). */
  naIdadeAlvo: number;
  /** Renda mensal possível com o patrimônio da idade alvo. */
  rendaPossivel: number;
}

/** Rendimento nominal = média ponderada das classes + ajuste do cenário (fração). */
export function rendimentoNominal(classes: readonly ClasseInvestimento[], ajuste: PontosBase): number {
  const soma = classes.reduce((s, c) => s + c.percentual, 0);
  const media = soma === 0 ? 0 : classes.reduce((s, c) => s + c.percentual * c.rendimento, 0) / soma;
  return fracao(media + ajuste);
}

export function rendimentoReal(nominal: number, inflacao: PontosBase): number {
  return (1 + nominal) / (1 + fracao(inflacao)) - 1;
}

export function patrimonioNecessario(rendaDesejada: number, taxaRetirada: PontosBase): number {
  return (rendaDesejada * 12) / fracao(taxaRetirada);
}

export function rendaMensalPossivel(patrimonio: number, taxaRetirada: PontosBase): number {
  return (patrimonio * fracao(taxaRetirada)) / 12;
}

/**
 * Projeção de 40 anos, em valores de hoje. O ano n = 1 é o ano seguinte
 * ao ano-base.
 */
export function projetarCenario(p: ParametrosProjecao, nome: NomeCenario, cenario: Cenario): ResultadoCenario {
  const nominal = rendimentoNominal(p.classes, cenario.ajuste);
  const real = rendimentoReal(nominal, cenario.inflacao);
  let saldo = Math.max(0, p.reserva + p.investimentos - p.guardadoMetas);
  const crescimento = fracao(p.crescimentoAporte);
  const anos: AnoProjecao[] = [];
  for (let n = 1; n <= ANOS_PROJECAO; n++) {
    const ano = p.anoBase + n;
    const inicioAno = `${ano}-01-01`;
    const metasDoAno = p.metas.filter((m) => m.prazo >= inicioAno).reduce((s, m) => s + m.porMes, 0);
    const aporte = Math.max(0, 12 * (p.aporteMensal * Math.pow(1 + crescimento, n - 1) - metasDoAno));
    saldo = saldo * (1 + real) + aporte * (1 + real / 2);
    anos.push({ n, ano, idade: p.idade + n, aporte, saldo });
  }
  const anosAteAlvo = p.idadeAlvo - p.idade;
  const naIdadeAlvo =
    anosAteAlvo <= 0
      ? Math.max(0, p.reserva + p.investimentos - p.guardadoMetas)
      : (anos[Math.min(anosAteAlvo, ANOS_PROJECAO) - 1]?.saldo ?? 0);
  return {
    cenario: nome,
    nominal,
    real,
    anos,
    naIdadeAlvo,
    rendaPossivel: rendaMensalPossivel(naIdadeAlvo, p.taxaRetirada),
  };
}

export function projetar(
  p: ParametrosProjecao,
  cenarios: Record<NomeCenario, Cenario>,
): Record<NomeCenario, ResultadoCenario> {
  return {
    pessimista: projetarCenario(p, 'pessimista', cenarios.pessimista),
    base: projetarCenario(p, 'base', cenarios.base),
    otimista: projetarCenario(p, 'otimista', cenarios.otimista),
  };
}
