import { somarMesesData } from './datas';
import { DataISO } from './tipos';

/** Datas de um lançamento repetido por N meses (dia ajustado ao fim do mês). */
export function datasRepetidas(dataInicial: DataISO, vezes: number): DataISO[] {
  if (!Number.isInteger(vezes) || vezes < 1) throw new RangeError('Número de repetições inválido');
  return Array.from({ length: vezes }, (_, i) => somarMesesData(dataInicial, i));
}
