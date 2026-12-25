import { DataISO, MesISO } from './tipos';

const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_MES = /^(\d{4})-(\d{2})$/;

export interface PartesData {
  ano: number;
  mes: number; // 1-12
  dia: number;
}

export function dataValida(data: string): boolean {
  const m = RE_DATA.exec(data);
  if (!m) return false;
  const ano = +m[1];
  const mes = +m[2];
  const dia = +m[3];
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasNoMes(ano, mes);
}

export function mesValido(mes: string): boolean {
  const m = RE_MES.exec(mes);
  return !!m && +m[2] >= 1 && +m[2] <= 12;
}

export function partesData(data: DataISO): PartesData {
  if (!dataValida(data)) throw new RangeError(`Data inválida: ${data}`);
  const [ano, mes, dia] = data.split('-').map(Number);
  return { ano, mes, dia };
}

export function partesMes(mes: MesISO): { ano: number; mes: number } {
  if (!mesValido(mes)) throw new RangeError(`Mês inválido: ${mes}`);
  const [a, m] = mes.split('-').map(Number);
  return { ano: a, mes: m };
}

function dois(n: number): string {
  return String(n).padStart(2, '0');
}

export function montarData(ano: number, mes: number, dia: number): DataISO {
  return `${String(ano).padStart(4, '0')}-${dois(mes)}-${dois(dia)}`;
}

export function montarMes(ano: number, mes: number): MesISO {
  return `${String(ano).padStart(4, '0')}-${dois(mes)}`;
}

export function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** Data no mês indicado, usando o último dia do mês se o dia não existir. */
export function dataNoMes(mes: MesISO, dia: number): DataISO {
  const p = partesMes(mes);
  return montarData(p.ano, p.mes, Math.min(dia, diasNoMes(p.ano, p.mes)));
}

export function mesDaData(data: DataISO): MesISO {
  return data.slice(0, 7);
}

/** Soma n meses a um mês (n pode ser negativo). */
export function somarMeses(mes: MesISO, n: number): MesISO {
  const p = partesMes(mes);
  const total = p.ano * 12 + (p.mes - 1) + n;
  return montarMes(Math.floor(total / 12), (total % 12 + 12) % 12 + 1);
}

/** Soma n meses a uma data, ajustando para o último dia do mês se preciso. */
export function somarMesesData(data: DataISO, n: number): DataISO {
  const p = partesData(data);
  return dataNoMes(somarMeses(mesDaData(data), n), p.dia);
}

/** Diferença em meses de calendário (b - a). */
export function diferencaMeses(a: MesISO, b: MesISO): number {
  const pa = partesMes(a);
  const pb = partesMes(b);
  return (pb.ano - pa.ano) * 12 + (pb.mes - pa.mes);
}

/**
 * Meses completos entre duas datas (como DATEDIF "m" das planilhas).
 * Negativo se fim < inicio.
 */
export function mesesCompletos(inicio: DataISO, fim: DataISO): number {
  if (fim < inicio) {
    const m = mesesCompletos(fim, inicio);
    return m === 0 ? 0 : -m;
  }
  const a = partesData(inicio);
  const b = partesData(fim);
  let meses = (b.ano - a.ano) * 12 + (b.mes - a.mes);
  if (b.dia < a.dia) meses -= 1;
  return meses;
}

/** Data local do aparelho em AAAA-MM-DD. */
export function dataLocal(agora: Date): DataISO {
  return montarData(agora.getFullYear(), agora.getMonth() + 1, agora.getDate());
}
