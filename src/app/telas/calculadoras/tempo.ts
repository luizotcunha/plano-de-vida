/** "3 ano(s) e 4 mês(es)" ou "nunca". */
export function textoTempo(meses: number): string {
  if (!Number.isFinite(meses)) return 'nunca';
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  return [anos ? `${anos} ano(s)` : '', resto ? `${resto} mês(es)` : ''].filter(Boolean).join(' e ') || '0 meses';
}
