import { montarData, partesData } from './datas';
import { DataISO } from './tipos';

/** O que fazer quando o dia escolhido cai em fim de semana ou feriado. */
export type AjusteDiaUtil = 'anterior' | 'proximo';

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): DataISO {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return montarData(ano, mes, dia);
}

function paraUtc(data: DataISO): number {
  const p = partesData(data);
  return Date.UTC(p.ano, p.mes - 1, p.dia);
}

function deUtc(ms: number): DataISO {
  const d = new Date(ms);
  return montarData(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function somarDias(data: DataISO, n: number): DataISO {
  return deUtc(paraUtc(data) + n * 86_400_000);
}

const cacheFeriados = new Map<number, Set<DataISO>>();

/**
 * Feriados nacionais sem expediente bancário: fixos (inclui Consciência Negra
 * desde 2024), Carnaval (segunda e terça), Sexta-feira Santa e Corpus Christi.
 * Feriados estaduais e municipais não entram.
 */
export function feriadosNacionais(ano: number): Set<DataISO> {
  let s = cacheFeriados.get(ano);
  if (s) return s;
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'];
  if (ano >= 2024) fixos.push('11-20');
  const p = pascoa(ano);
  s = new Set<DataISO>([
    ...fixos.map((md) => `${ano}-${md}`),
    somarDias(p, -48),
    somarDias(p, -47),
    somarDias(p, -2),
    somarDias(p, 60),
  ]);
  cacheFeriados.set(ano, s);
  return s;
}

export function ehDiaUtil(data: DataISO): boolean {
  const semana = new Date(paraUtc(data)).getUTCDay();
  if (semana === 0 || semana === 6) return false;
  return !feriadosNacionais(partesData(data).ano).has(data);
}

/** Leva a data para o dia útil anterior ou o próximo, se não for dia útil. */
export function ajustarDiaUtil(data: DataISO, ajuste: AjusteDiaUtil | null | undefined): DataISO {
  if (!ajuste) return data;
  const passo = ajuste === 'anterior' ? -1 : 1;
  let d = data;
  for (let i = 0; i < 15 && !ehDiaUtil(d); i++) d = somarDias(d, passo);
  return d;
}
