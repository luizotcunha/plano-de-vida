import { Centavos, PontosBase } from './tipos';

/**
 * Arredonda para o inteiro mais próximo; meio para cima, longe do zero
 * (2,5 -> 3; -2,5 -> -3). Usar sempre esta função, nunca Math.round,
 * que arredonda -2,5 para -2.
 */
export function arredondar(valor: number): number {
  if (!Number.isFinite(valor)) {
    throw new RangeError(`Valor inválido para arredondar: ${valor}`);
  }
  // Pequena folga para erros de ponto flutuante (ex.: 1.005 * 100 = 100.49999...).
  const absoluto = Math.floor(Math.abs(valor) + 0.5 + 1e-9);
  return valor < 0 ? -absoluto : absoluto;
}

/** Pontos-base para fração (400 -> 0,04). */
export function fracao(pb: PontosBase): number {
  return pb / 10000;
}

/** Fração para pontos-base, arredondado (0,045 -> 450). */
export function pontosBase(fracaoValor: number): PontosBase {
  return arredondar(fracaoValor * 10000);
}

/**
 * Converte texto digitado em centavos. Aceita "1.234,56", "1234,5",
 * "R$ 10", "-5,00" e também "12.50" (ponto decimal do teclado do celular).
 * Retorna null se o texto não for um valor válido.
 */
export function lerDinheiro(texto: string): Centavos | null {
  let t = texto.replace(/R\$/gi, '').replace(/\s/g, '');
  if (t === '') return null;
  let negativo = false;
  if (t.startsWith('-')) {
    negativo = true;
    t = t.slice(1);
  }
  let inteiro: string;
  let decimal = '';
  if (t.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*,\d{0,2}$|^\d+,\d{0,2}$/.test(t)) return null;
    const [i, d] = t.split(',');
    inteiro = i.replace(/\./g, '');
    decimal = d;
  } else if (/^\d+\.\d{1,2}$/.test(t)) {
    [inteiro, decimal] = t.split('.');
  } else if (/^\d{1,3}(\.\d{3})+$|^\d+$/.test(t)) {
    inteiro = t.replace(/\./g, '');
  } else {
    return null;
  }
  const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(centavos)) return null;
  return negativo ? -centavos : centavos;
}

const formatoReal = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

/** Formata centavos como "R$ 1.234,56". */
export function formatarDinheiro(centavos: Centavos): string {
  return formatoReal.format(arredondar(centavos) / 100);
}

/**
 * Divide um total em n partes inteiras; a diferença de centavos fica
 * na primeira parte (regra das parcelas).
 */
export function dividirEmPartes(total: Centavos, n: number): Centavos[] {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('Número de partes inválido');
  if (!Number.isInteger(total)) throw new RangeError('Total deve ser inteiro (centavos)');
  const parte = Math.trunc(total / n);
  const primeira = total - parte * (n - 1);
  return [primeira, ...Array<number>(n - 1).fill(parte)];
}

/**
 * Divide um total proporcionalmente a pesos inteiros; o resto do
 * arredondamento fica na última parte, para a soma fechar.
 */
export function dividirProporcional(total: Centavos, pesos: number[]): Centavos[] {
  const somaPesos = pesos.reduce((a, b) => a + b, 0);
  if (pesos.length === 0 || somaPesos === 0) return pesos.map(() => 0);
  const partes = pesos.map((p) => arredondar((total * p) / somaPesos));
  const diferenca = total - partes.reduce((a, b) => a + b, 0);
  partes[partes.length - 1] += diferenca;
  return partes;
}

/** Lê percentual digitado ("4,5" ou "4.5" ou "-2") em pontos-base (450). */
export function lerPercentual(texto: string): PontosBase | null {
  const t = texto.replace('%', '').replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  return arredondar(Number(t) * 100);
}

/** Formata pontos-base como percentual ("4,5"). */
export function formatarPercentual(pb: PontosBase): string {
  return (pb / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

/** Formata centavos para edição ("1.234,56"), sem "R$". */
export function formatarDinheiroEdicao(centavos: Centavos): string {
  return (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
