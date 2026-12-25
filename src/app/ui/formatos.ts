import { Pipe, PipeTransform } from '@angular/core';
import { formatarDinheiro, formatarPercentual, partesMes } from '../dominio';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** Centavos -> "R$ 1.234,56". */
@Pipe({ name: 'dinheiro' })
export class DinheiroPipe implements PipeTransform {
  transform(centavos: number | null | undefined): string {
    return centavos == null ? '' : formatarDinheiro(centavos);
  }
}

/** Pontos-base -> "4,5%". */
@Pipe({ name: 'percentual' })
export class PercentualPipe implements PipeTransform {
  transform(pb: number | null | undefined): string {
    return pb == null ? '' : `${formatarPercentual(pb)}%`;
  }
}

/** "2027-01" -> "jan/2027" (ou "janeiro de 2027" com longo). */
@Pipe({ name: 'mes' })
export class MesPipe implements PipeTransform {
  transform(mes: string | null | undefined, longo = false): string {
    if (!mes) return '';
    const p = partesMes(mes);
    return longo ? `${MESES_LONGOS[p.mes - 1]} de ${p.ano}` : `${MESES[p.mes - 1]}/${p.ano}`;
  }
}

/** "2026-12-25" -> "25/12/2026" (ou "25/12" com curto). */
@Pipe({ name: 'data' })
export class DataPipe implements PipeTransform {
  transform(data: string | null | undefined, curto = false): string {
    if (!data) return '';
    const [a, m, d] = data.split('-');
    return curto ? `${d}/${m}` : `${d}/${m}/${a}`;
  }
}
