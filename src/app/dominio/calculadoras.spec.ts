import {
  aliquotaIr,
  aporteNecessario,
  avistaOuParcelado,
  cdbEquivalente,
  compararInvestimentos,
  independenciaFinanceira,
  mensalDeAnual,
  mesesParaObjetivo,
  poderDeCompra,
  reservaEmergencia,
  simularAportes,
} from './calculadoras';

describe('aportes mensais', () => {
  it('taxa mensal equivalente', () => {
    expect(mensalDeAnual(1200)).toBeCloseTo(0.009489, 6); // 12% a.a. ≈ 0,9489% a.m.
  });
  it('sem juros: soma simples; com juros cresce mais', () => {
    const semJuros = simularAportes({ inicial: 100000, aporteMensal: 10000, rendimentoAnual: 0, meses: 12 });
    expect(semJuros.at(-1)).toMatchObject({ mes: 12, aportado: 220000, saldo: 220000, juros: 0 });
    const r = simularAportes({ inicial: 0, aporteMensal: 100000, rendimentoAnual: 1200, meses: 120 });
    const final = r.at(-1)!;
    expect(final.aportado).toBe(12000000);
    // FV de R$ 1.000/mês por 10 anos a 0,9489% a.m. = 1000 × ((1,009489^120 − 1) / 0,009489) ≈ R$ 221.930
    expect(final.saldo / 100).toBeCloseTo(221930, -1);
  });
  it('aumento anual do aporte e valores de hoje', () => {
    const r = simularAportes({ inicial: 0, aporteMensal: 10000, rendimentoAnual: 0, meses: 24, aumentoAnualAporte: 1000, inflacaoAnual: 500 });
    expect(r.at(-1)!.aportado).toBe(12 * 10000 + 12 * 11000);
    expect(r.at(-1)!.saldoReal).toBeCloseTo(r.at(-1)!.saldo / 1.05 ** 2, 0);
  });
  it('aporte necessário e meses para o objetivo são coerentes', () => {
    const aporte = aporteNecessario({ objetivo: 10000000, inicial: 500000, rendimentoAnual: 1000, meses: 60 });
    const r = simularAportes({ inicial: 500000, aporteMensal: aporte, rendimentoAnual: 1000, meses: 60 });
    expect(Math.abs(r.at(-1)!.saldo - 10000000)).toBeLessThan(200);
    expect(mesesParaObjetivo({ objetivo: 10000000, inicial: 500000, aporteMensal: aporte, rendimentoAnual: 1000 })).toBe(60);
    expect(aporteNecessario({ objetivo: 100, inicial: 1000, rendimentoAnual: 1000, meses: 12 })).toBe(0);
    expect(aporteNecessario({ objetivo: 120000, inicial: 0, rendimentoAnual: 0, meses: 12 })).toBe(10000);
    expect(mesesParaObjetivo({ objetivo: 1000000000, inicial: 0, aporteMensal: 0, rendimentoAnual: 500 })).toBe(Infinity);
  });
});

describe('à vista ou parcelado', () => {
  it('desconto grande: à vista vale mais', () => {
    const r = avistaOuParcelado({ precoAvista: 90000, valorParcela: 10000, parcelas: 10, rendimentoAnual: 1000, primeiraHoje: false });
    expect(r.melhor).toBe('avista');
    expect(r.totalParcelado).toBe(100000);
    expect(r.jurosEmbutidosMensal).toBeGreaterThan(0.015);
  });
  it('sem desconto: parcelar e aplicar vale mais', () => {
    const r = avistaOuParcelado({ precoAvista: 100000, valorParcela: 10000, parcelas: 10, rendimentoAnual: 1000, primeiraHoje: false });
    expect(r.melhor).toBe('parcelado');
    expect(r.vantagemAvista).toBeLessThan(0);
    expect(r.jurosEmbutidosMensal).toBe(0);
  });
});

describe('comparar investimentos', () => {
  it('IR regressivo', () => {
    expect([aliquotaIr(90), aliquotaIr(200), aliquotaIr(500), aliquotaIr(800)]).toEqual([0.225, 0.2, 0.175, 0.15]);
  });
  it('LCI 90% do CDI vs CDB 110% em 2 anos; poupança com Selic alta rende 0,5% a.m.', () => {
    const r = compararInvestimentos({ valor: 1000000, meses: 24, cdiAnual: 1000, selicAnual: 1000, cdbPercentualCdi: 11000, lciPercentualCdi: 9000 });
    const cdb = r.find((x) => x.nome.startsWith('CDB'))!;
    const lci = r.find((x) => x.nome.startsWith('LCI'))!;
    const poup = r.find((x) => x.nome === 'Poupança')!;
    expect(cdb.ir).toBeGreaterThan(0);
    expect(lci.ir).toBe(0);
    expect(poup.liquido).toBe(Math.round(1000000 * 1.005 ** 24));
    expect(r[0].liquido).toBeGreaterThanOrEqual(r[1].liquido);
  });
  it('Selic baixa: poupança rende 70% da Selic', () => {
    const r = compararInvestimentos({ valor: 1000000, meses: 12, cdiAnual: 700, selicAnual: 700, cdbPercentualCdi: 10000, lciPercentualCdi: 9000 });
    const poup = r.find((x) => x.nome === 'Poupança')!;
    expect(poup.rentabilidade).toBeCloseTo(0.049, 3);
  });
  it('CDB equivalente a uma LCI', () => {
    expect(cdbEquivalente(9000, 24)).toBe(10588); // 90% / (1 - 15%)
  });
});

describe('independência, reserva e poder de compra', () => {
  it('independência pela regra dos 4%', () => {
    const r = independenciaFinanceira({ rendaMensal: 500000, taxaRetirada: 400, patrimonioAtual: 10000000, aporteMensal: 300000, rendimentoRealAnual: 400 });
    expect(r.patrimonioNecessario).toBe(150000000);
    expect(r.falta).toBe(140000000);
    expect(r.meses).toBeGreaterThan(200);
    expect(r.meses).toBeLessThan(300);
  });
  it('reserva de emergência', () => {
    const r = reservaEmergencia({ gastoMensal: 400000, meses: 6, reservaAtual: 800000, aporteMensal: 200000, rendimentoAnual: 0 });
    expect(r).toEqual({ ideal: 2400000, falta: 1600000, meses: 8, cobertura: 2 });
  });
  it('poder de compra', () => {
    const r = poderDeCompra({ valor: 10000000, inflacaoAnual: 450, anos: 10 });
    expect(r.precoFuturo).toBe(Math.round(10000000 * 1.045 ** 10));
    expect(r.valorReal).toBe(Math.round(10000000 / 1.045 ** 10));
    expect(r.perda).toBeCloseTo(1 - 1 / 1.045 ** 10, 6);
  });
});
