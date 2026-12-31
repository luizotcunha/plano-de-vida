import { AJUSTE_ENTRADAS, comCompra, comCorte, mediaPonderada, mesTipico, saldoComGastos } from './tipico';
import { Categoria, ContaCorrente, Lancamento, Recorrencia } from './tipos';

const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta', ativa: true, saldoInicial: 0, dataSaldo: '2026-01-01' };
const cat = (id: string, nome: string): Categoria => ({ id, nome, tipo: 'saida', ordem: 1, ativa: true });
let n = 0;
const l = (data: string, valor: number, categoriaId: string | null, tipo: 'saida' | 'entrada' = 'saida'): Lancamento => ({ id: `t${++n}`, tipo, data, valor, contaId: 'cc', categoriaId });
const rec = (x: Partial<Recorrencia>): Recorrencia => ({ id: 'r', descricao: 'R', tipo: 'saida', valor: 1, contaId: 'cc', categoriaId: null, dia: 5, inicio: '2027-01', fim: null, ultimoMesGerado: null, ativa: true, ...x });
const base = {
  hoje: '2026-12-31',
  inicioUso: '2026-10-01',
  categorias: [cat('ali', 'Alimentação'), cat('pen', 'Pensão'), cat('edu', 'Educação')],
  contas: [cc],
  pagamentos: [],
  lancamentos: [
    l('2026-10-05', 70000, 'ali'), l('2026-11-05', 140000, 'ali'), l('2026-12-05', 35000, 'ali'),
    l('2026-10-06', 136000, 'pen'), l('2026-11-06', 537000, 'pen'), l('2026-12-06', 440000, 'pen'),
    l('2026-11-07', 145300, 'edu'),
    l('2026-11-01', 900000, null, 'entrada'), l('2026-12-01', 500000, null, 'entrada'),
  ],
  recorrencias: [rec({ valor: 300000, categoriaId: 'pen' })],
  ajustes: {},
};

describe('mês típico', () => {
  it('pesos 4, 2 e 1, e o mês parcial é completado com a média dos anteriores', () => {
    expect(mediaPonderada([700, 1400, 350], 1)).toBe(Math.round((700 + 2800 + 1400) / 7));
    // virada do mês: o resultado não salta
    expect(mediaPonderada([700, 1400, 350, 0], 0)).toBe(mediaPonderada([700, 1400, 350], 1));
    // gastando no ritmo de sempre, dá o mesmo em qualquer dia
    expect(mediaPonderada([1000, 1000, 250], 0.25)).toBe(1000);
    expect(mediaPonderada([], 0)).toBe(0);
  });
  it('recorrente vale mais que a média; gasto de um mês só fica fora; o resto é média', () => {
    const t = mesTipico(base)!;
    expect(t.linhas.map((x) => [x.nome, x.origem, x.valor])).toEqual([
      ['Pensão', 'recorrente', 300000],
      ['Alimentação', 'historico', 70000],
      ['Educação', 'pontual', 0],
    ]);
    expect([t.gasto, t.diaADia, t.origemEntradas, t.sobra]).toEqual([370000, 70000, 'historico', t.entradas - 370000]);
  });
  it('recorrente pequena não esconde o resto da categoria', () => {
    const t = mesTipico({ ...base, recorrencias: [rec({ valor: 5000, categoriaId: 'ali' })] })!;
    expect(t.linhas.find((x) => x.nome === 'Alimentação')).toMatchObject({ origem: 'historico', valor: 70000 });
  });
  it('ajustes da pessoa valem, inclusive zero, e as entradas recorrentes valem mais que a média', () => {
    const t = mesTipico({ ...base, recorrencias: [rec({ tipo: 'entrada', valor: 577080 })], ajustes: { ali: 0, edu: 10000 } })!;
    expect(t.entradas).toBe(577080);
    expect(t.linhas.filter((x) => x.ajustado).map((x) => [x.nome, x.valor])).toEqual([['Educação', 10000], ['Alimentação', 0]]);
    expect(mesTipico({ ...base, ajustes: { [AJUSTE_ENTRADAS]: 1 } })!.entradas).toBe(1);
  });
  it('precisa de um mês anterior e respeita o início do uso', () => {
    expect(mesTipico({ ...base, inicioUso: '2026-12-01' })).toBeNull();
    expect(mesTipico({ ...base, inicioUso: '2026-11-01' })!.meses).toEqual(['2026-11', '2026-12']);
  });
});

describe('simulações', () => {
  const t = mesTipico(base)!;
  it('corte só no que não é recorrente', () => {
    expect(comCorte(t, 10)).toMatchObject({ gasto: 363000, diaADia: 63000 });
  });
  it('saldo com gastos: só o que a previsão ainda não conhece', () => {
    const e = t.entradas;
    const meses = [{ mes: '2026-12', entradas: 0, saidas: 0, saldoFim: 100000 }, { mes: '2027-01', entradas: e, saidas: 350000, saldoFim: 90000 }, { mes: '2027-02', entradas: e - 1000, saidas: 400000, saldoFim: 80000 }];
    expect(saldoComGastos(meses, t, '2026-12-31')).toEqual([100000, 70000, 61000]);
  });
  it('compra à vista sai já; parcelada, do mês que vem em diante', () => {
    expect(comCompra([1000, 1000, 1000, 1000], 300, 1)).toEqual([700, 700, 700, 700]);
    expect(comCompra([1000, 1000, 1000, 1000], 300, 2)).toEqual([1000, 850, 700, 700]);
  });
});
