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
