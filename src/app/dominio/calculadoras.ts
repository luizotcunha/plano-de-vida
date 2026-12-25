import { arredondar, fracao } from './dinheiro';
import { Centavos, DataISO, PontosBase } from './tipos';

// ------------------------------------------------------------ dívidas
export interface Divida {
  nome: string;
  saldo: Centavos;
  /** Juros ao mês, em pontos-base (2,99% = 299). */
  jurosMensal: PontosBase;
  parcelaMinima: Centavos;
}

export type EstrategiaDivida = 'avalanche' | 'bolaDeNeve';

export interface ResultadoDividas {
  estrategia: EstrategiaDivida;
  /** false se a parcela mínima não cobre os juros e nunca termina. */
  quita: boolean;
  meses: number;
  jurosTotal: Centavos;
  totalPago: Centavos;
  ordem: { nome: string; mes: number }[];
}

const LIMITE_MESES = 600;

/**
 * Simula a quitação mês a mês: aplica os juros, paga a parcela mínima de
 * todas e usa o valor extra (mais as mínimas das dívidas já quitadas) na
 * dívida escolhida pela estratégia:
 * - avalanche: maior juros primeiro (paga menos juros);
 * - bola de neve: menor saldo primeiro (quita dívidas mais rápido).
 */
export function simularDividas(dividas: readonly Divida[], extraMensal: Centavos, estrategia: EstrategiaDivida): ResultadoDividas {
  const lista = dividas
    .filter((d) => d.saldo > 0)
    .map((d) => ({ ...d, restante: d.saldo }));
  const orcamento = lista.reduce((s, d) => s + d.parcelaMinima, 0) + Math.max(0, extraMensal);
  const ordem: { nome: string; mes: number }[] = [];
  let juros = 0;
  let pago = 0;
  let mes = 0;
  while (lista.some((d) => d.restante > 0) && mes < LIMITE_MESES) {
    mes++;
    for (const d of lista) {
      if (d.restante <= 0) continue;
      const j = d.restante * fracao(d.jurosMensal);
      d.restante += j;
      juros += j;
    }
    let disponivel = orcamento;
    for (const d of lista) {
      if (d.restante <= 0) continue;
      const p = Math.min(d.parcelaMinima, d.restante, disponivel);
      d.restante -= p;
      disponivel -= p;
      pago += p;
    }
    const alvos = lista
      .filter((d) => d.restante > 0.005)
      .sort((a, b) => (estrategia === 'avalanche' ? b.jurosMensal - a.jurosMensal || a.restante - b.restante : a.restante - b.restante || b.jurosMensal - a.jurosMensal));
    for (const d of alvos) {
      if (disponivel <= 0) break;
      const p = Math.min(d.restante, disponivel);
      d.restante -= p;
      disponivel -= p;
      pago += p;
    }
    for (const d of lista) {
      if (d.restante <= 0.005 && !ordem.some((o) => o.nome === d.nome)) {
        d.restante = 0;
        ordem.push({ nome: d.nome, mes });
      }
    }
  }
  const quita = lista.every((d) => d.restante <= 0);
  return { estrategia, quita, meses: quita ? mes : Infinity, jurosTotal: arredondar(juros), totalPago: arredondar(pago), ordem };
}

// ------------------------------------------------------------ financiar x juntar
export interface ResultadoFinanciarJuntar {
  parcela: Centavos;
  totalFinanciado: Centavos;
  jurosFinanciamento: Centavos;
  /** Meses juntando a mesma parcela (aplicada) até ter o valor do bem. */
  mesesJuntando: number;
  totalJuntado: Centavos;
  rendimentoJuntando: Centavos;
}

/** Parcela fixa (tabela Price). */
export function parcelaPrice(valor: Centavos, jurosMensal: PontosBase, meses: number): Centavos {
  const i = fracao(jurosMensal);
  if (meses <= 0) return valor;
  if (i === 0) return arredondar(valor / meses);
  return arredondar((valor * i) / (1 - Math.pow(1 + i, -meses)));
}

/**
 * Compara financiar um bem com juntar o dinheiro antes: quanto custa cada
 * caminho e quanto tempo levaria juntando a mesma parcela todo mês.
 * (O preço do bem é considerado fixo, em valores de hoje.)
 */
export function financiarOuJuntar(p: {
  valorBem: Centavos;
  entrada: Centavos;
  jurosFinanciamento: PontosBase;
  prazoMeses: number;
  rendimentoMensal: PontosBase;
}): ResultadoFinanciarJuntar {
  const financiado = Math.max(0, p.valorBem - p.entrada);
  const parcela = parcelaPrice(financiado, p.jurosFinanciamento, p.prazoMeses);
  const totalFinanciado = p.entrada + parcela * p.prazoMeses;
  let saldo = p.entrada;
  let meses = 0;
  let aportado = p.entrada;
  const r = fracao(p.rendimentoMensal);
  while (saldo < p.valorBem && meses < LIMITE_MESES && parcela > 0) {
    saldo = saldo * (1 + r) + parcela;
    aportado += parcela;
    meses++;
  }
  return {
    parcela,
    totalFinanciado,
    jurosFinanciamento: totalFinanciado - p.valorBem,
    mesesJuntando: saldo >= p.valorBem ? meses : Infinity,
    totalJuntado: aportado,
    rendimentoJuntando: arredondar(saldo - aportado),
  };
}

// ------------------------------------------------------------ desafio 52 semanas
export interface SemanaDesafio {
  semana: number;
  data: DataISO;
  valor: Centavos;
  acumulado: Centavos;
}

/** Desafio das 52 semanas: guardar um valor que cresce toda semana. */
export function desafio52Semanas(p: {
  inicio: DataISO;
  valorInicial: Centavos;
  incremento: Centavos;
  /** Começar pelo maior valor (mais fácil no fim do ano). */
  invertido: boolean;
}): { semanas: SemanaDesafio[]; total: Centavos } {
  const valores = Array.from({ length: 52 }, (_, i) => p.valorInicial + i * p.incremento);
  if (p.invertido) valores.reverse();
  let acumulado = 0;
  const base = Date.parse(`${p.inicio}T12:00:00Z`);
  const semanas = valores.map((valor, i) => {
    acumulado += valor;
    return { semana: i + 1, data: new Date(base + i * 7 * 86_400_000).toISOString().slice(0, 10), valor, acumulado };
  });
  return { semanas, total: acumulado };
}

// ------------------------------------------------------------ taxas
/** Taxa anual (pontos-base) para taxa mensal equivalente (fração). */
export function mensalDeAnual(anual: PontosBase): number {
  return Math.pow(1 + fracao(anual), 1 / 12) - 1;
}

// ------------------------------------------------------------ aportes mensais
export interface PontoAportes {
  mes: number;
  aportado: Centavos;
  saldo: number;
  juros: number;
  /** Saldo em valores de hoje (descontada a inflação), se informada. */
  saldoReal: number;
}

export interface ParametrosAportes {
  inicial: Centavos;
  aporteMensal: Centavos;
  /** Rendimento ao ano (pontos-base). */
  rendimentoAnual: PontosBase;
  meses: number;
  /** Aumento do aporte a cada 12 meses (pontos-base). */
  aumentoAnualAporte?: PontosBase;
  /** Inflação ao ano para mostrar em valores de hoje (pontos-base). */
  inflacaoAnual?: PontosBase;
}

/**
 * Juros compostos com aporte no fim de cada mês. O aporte cresce a cada
 * 12 meses, se informado. Devolve um ponto por mês (o último é o final).
 */
export function simularAportes(p: ParametrosAportes): PontoAportes[] {
  const i = mensalDeAnual(p.rendimentoAnual);
  const inflMensal = mensalDeAnual(p.inflacaoAnual ?? 0);
  const crescimento = fracao(p.aumentoAnualAporte ?? 0);
  const meses = Math.max(0, Math.min(1200, Math.trunc(p.meses)));
  let saldo = p.inicial;
  let aportado = p.inicial;
  const pontos: PontoAportes[] = [];
  for (let m = 1; m <= meses; m++) {
    const aporte = p.aporteMensal * Math.pow(1 + crescimento, Math.floor((m - 1) / 12));
    saldo = saldo * (1 + i) + aporte;
    aportado += aporte;
    pontos.push({ mes: m, aportado, saldo, juros: saldo - aportado, saldoReal: saldo / Math.pow(1 + inflMensal, m) });
  }
  return pontos;
}

/** Aporte mensal para chegar ao objetivo no prazo (aporte no fim do mês). */
export function aporteNecessario(p: { objetivo: Centavos; inicial: Centavos; rendimentoAnual: PontosBase; meses: number }): Centavos {
  const n = Math.max(1, Math.trunc(p.meses));
  const i = mensalDeAnual(p.rendimentoAnual);
  const futuroDoInicial = p.inicial * Math.pow(1 + i, n);
  const falta = p.objetivo - futuroDoInicial;
  if (falta <= 0) return 0;
  return arredondar(i === 0 ? falta / n : (falta * i) / (Math.pow(1 + i, n) - 1));
}

/** Meses até o saldo chegar ao objetivo (Infinity se não chegar em 100 anos). */
export function mesesParaObjetivo(p: { objetivo: Centavos; inicial: Centavos; aporteMensal: Centavos; rendimentoAnual: PontosBase }): number {
  const i = mensalDeAnual(p.rendimentoAnual);
  let saldo = p.inicial;
  if (saldo >= p.objetivo) return 0;
  for (let m = 1; m <= 1200; m++) {
    saldo = saldo * (1 + i) + p.aporteMensal;
    if (saldo >= p.objetivo) return m;
  }
  return Infinity;
}

// ------------------------------------------------------------ à vista ou parcelado
export interface ResultadoAvistaParcelado {
  totalParcelado: Centavos;
  /** Quanto as parcelas valem hoje, descontado o rendimento da aplicação. */
  valorPresenteParcelas: Centavos;
  /** Positivo: à vista sai mais barato. */
  vantagemAvista: Centavos;
  melhor: 'avista' | 'parcelado' | 'igual';
  /** Juros ao mês embutidos no parcelado em relação ao preço à vista (fração). */
  jurosEmbutidosMensal: number;
}

/**
 * Compara pagar à vista com pagar parcelado deixando o dinheiro aplicado.
 * Parcelas mensais; a primeira hoje (entrada) ou daqui a um mês.
 */
export function avistaOuParcelado(p: {
  precoAvista: Centavos;
  valorParcela: Centavos;
  parcelas: number;
  rendimentoAnual: PontosBase;
  primeiraHoje: boolean;
}): ResultadoAvistaParcelado {
  const n = Math.max(1, Math.trunc(p.parcelas));
  const i = mensalDeAnual(p.rendimentoAnual);
  const desloc = p.primeiraHoje ? 0 : 1;
  const vp = (taxa: number) => {
    let s = 0;
    for (let k = 0; k < n; k++) s += p.valorParcela / Math.pow(1 + taxa, k + desloc);
    return s;
  };
  const valorPresente = vp(i);
  const vantagem = valorPresente - p.precoAvista;
  // Juros embutidos: taxa que iguala as parcelas ao preço à vista (bisseção).
  let lo = 0;
  let hi = 1;
  let juros = 0;
  if (p.valorParcela * n > p.precoAvista) {
    for (let k = 0; k < 100; k++) {
      const meio = (lo + hi) / 2;
      if (vp(meio) > p.precoAvista) lo = meio;
      else hi = meio;
    }
    juros = (lo + hi) / 2;
  }
  return {
    totalParcelado: p.valorParcela * n,
    valorPresenteParcelas: arredondar(valorPresente),
    vantagemAvista: arredondar(vantagem),
    melhor: Math.abs(vantagem) < 100 ? 'igual' : vantagem > 0 ? 'avista' : 'parcelado',
    jurosEmbutidosMensal: juros,
  };
}

// ------------------------------------------------------------ comparar investimentos
/** Alíquota do IR na renda fixa (tabela regressiva) pelo prazo em dias corridos. */
export function aliquotaIr(dias: number): number {
  if (dias <= 180) return 0.225;
  if (dias <= 360) return 0.2;
  if (dias <= 720) return 0.175;
  return 0.15;
}

export interface ResultadoInvestimento {
  nome: string;
  bruto: Centavos;
  ir: Centavos;
  liquido: Centavos;
  /** Ganho líquido sobre o valor aplicado (fração). */
  rentabilidade: number;
}

/**
 * Compara CDB (tributado), LCI/LCA (isenta) e poupança para um valor e prazo.
 * CDI por dia útil (252 no ano, ~21 por mês). Poupança: 0,5% ao mês se a
 * Selic passar de 8,5% ao ano; senão 70% da Selic (TR considerada zero).
 */
export function compararInvestimentos(p: {
  valor: Centavos;
  meses: number;
  cdiAnual: PontosBase;
  selicAnual: PontosBase;
  /** % do CDI do CDB (pontos-base: 100% = 10000). */
  cdbPercentualCdi: PontosBase;
  /** % do CDI da LCI/LCA. */
  lciPercentualCdi: PontosBase;
}): ResultadoInvestimento[] {
  const meses = Math.max(1, Math.trunc(p.meses));
  const diasUteis = meses * 21;
  const diasCorridos = Math.round(meses * 30.4);
  const cdiDia = Math.pow(1 + fracao(p.cdiAnual), 1 / 252) - 1;
  const fatorCdi = (pct: PontosBase) => Math.pow(1 + cdiDia * fracao(pct), diasUteis);
  const resultado = (nome: string, bruto: number, ir: number): ResultadoInvestimento => {
    const liquido = bruto - ir;
    return { nome, bruto: arredondar(bruto), ir: arredondar(ir), liquido: arredondar(liquido), rentabilidade: (liquido - p.valor) / p.valor };
  };
  const cdbBruto = p.valor * fatorCdi(p.cdbPercentualCdi);
  const cdbIr = (cdbBruto - p.valor) * aliquotaIr(diasCorridos);
  const lciBruto = p.valor * fatorCdi(p.lciPercentualCdi);
  const poupancaMensal = fracao(p.selicAnual) > 0.085 ? 0.005 : Math.pow(1 + 0.7 * fracao(p.selicAnual), 1 / 12) - 1;
  const poupancaBruto = p.valor * Math.pow(1 + poupancaMensal, meses);
  return [
    resultado(`CDB ${formatarPct(p.cdbPercentualCdi)} do CDI`, cdbBruto, cdbIr),
    resultado(`LCI/LCA ${formatarPct(p.lciPercentualCdi)} do CDI`, lciBruto, 0),
    resultado('Poupança', poupancaBruto, 0),
  ].sort((a, b) => b.liquido - a.liquido);
}

function formatarPct(pb: PontosBase): string {
  return `${(pb / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

/** % do CDI que um CDB precisa pagar para empatar com uma LCI/LCA isenta. */
export function cdbEquivalente(lciPercentualCdi: PontosBase, meses: number): PontosBase {
  return arredondar(lciPercentualCdi / (1 - aliquotaIr(Math.round(meses * 30.4))));
}

// ------------------------------------------------------------ independência financeira
export interface ResultadoIndependencia {
  patrimonioNecessario: Centavos;
  falta: Centavos;
  /** Meses até chegar (Infinity se não chegar em 100 anos). */
  meses: number;
}

/**
 * Regra da retirada segura: patrimônio = renda anual / taxa de retirada.
 * Tempo até lá com aporte mensal e rendimento real (acima da inflação).
 */
export function independenciaFinanceira(p: {
  rendaMensal: Centavos;
  taxaRetirada: PontosBase;
  patrimonioAtual: Centavos;
  aporteMensal: Centavos;
  rendimentoRealAnual: PontosBase;
}): ResultadoIndependencia {
  const necessario = arredondar((p.rendaMensal * 12) / Math.max(fracao(p.taxaRetirada), 0.0001));
  return {
    patrimonioNecessario: necessario,
    falta: Math.max(0, necessario - p.patrimonioAtual),
    meses: mesesParaObjetivo({ objetivo: necessario, inicial: p.patrimonioAtual, aporteMensal: p.aporteMensal, rendimentoAnual: p.rendimentoRealAnual }),
  };
}

// ------------------------------------------------------------ reserva de emergência
export function reservaEmergencia(p: {
  gastoMensal: Centavos;
  meses: number;
  reservaAtual: Centavos;
  aporteMensal: Centavos;
  rendimentoAnual: PontosBase;
}): { ideal: Centavos; falta: Centavos; meses: number; cobertura: number } {
  const ideal = p.gastoMensal * Math.max(0, Math.trunc(p.meses));
  return {
    ideal,
    falta: Math.max(0, ideal - p.reservaAtual),
    meses: mesesParaObjetivo({ objetivo: ideal, inicial: p.reservaAtual, aporteMensal: p.aporteMensal, rendimentoAnual: p.rendimentoAnual }),
    cobertura: p.gastoMensal > 0 ? p.reservaAtual / p.gastoMensal : 0,
  };
}

// ------------------------------------------------------------ poder de compra
/** Quanto um valor de hoje vale no futuro (e quanto vai custar o que hoje custa esse valor). */
export function poderDeCompra(p: { valor: Centavos; inflacaoAnual: PontosBase; anos: number }): { precoFuturo: Centavos; valorReal: Centavos; perda: number } {
  const fator = Math.pow(1 + fracao(p.inflacaoAnual), Math.max(0, p.anos));
  return { precoFuturo: arredondar(p.valor * fator), valorReal: arredondar(p.valor / fator), perda: 1 - 1 / fator };
}
