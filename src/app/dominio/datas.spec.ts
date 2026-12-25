import {
  dataLocal,
  dataNoMes,
  dataValida,
  diferencaMeses,
  mesesCompletos,
  somarMeses,
  somarMesesData,
} from './datas';

describe('datas', () => {
  it('valida datas', () => {
    expect(dataValida('2026-02-28')).toBe(true);
    expect(dataValida('2026-02-29')).toBe(false);
    expect(dataValida('2028-02-29')).toBe(true);
    expect(dataValida('2026-13-01')).toBe(false);
    expect(dataValida('26-01-01')).toBe(false);
  });
  it('soma meses atravessando o ano', () => {
    expect(somarMeses('2026-12', 1)).toBe('2027-01');
    expect(somarMeses('2027-01', -1)).toBe('2026-12');
    expect(somarMeses('2026-05', 24)).toBe('2028-05');
    expect(somarMeses('2026-05', -17)).toBe('2024-12');
  });
  it('usa o último dia do mês quando o dia não existe', () => {
    expect(dataNoMes('2026-02', 31)).toBe('2026-02-28');
    expect(dataNoMes('2028-02', 30)).toBe('2028-02-29');
    expect(somarMesesData('2026-01-31', 1)).toBe('2026-02-28');
    expect(somarMesesData('2026-01-31', 2)).toBe('2026-03-31');
  });
  it('diferença e meses completos', () => {
    expect(diferencaMeses('2026-12', '2027-12')).toBe(12);
    expect(mesesCompletos('2026-12-25', '2027-12-31')).toBe(12);
    expect(mesesCompletos('2026-12-25', '2027-12-24')).toBe(11);
    expect(mesesCompletos('2026-12-25', '2036-12-31')).toBe(120);
    expect(mesesCompletos('2027-01-10', '2026-12-25')).toBe(0);
  });
  it('data local do aparelho, sem conversão de fuso', () => {
    expect(dataLocal(new Date(2026, 11, 25, 23, 59))).toBe('2026-12-25');
    expect(dataLocal(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });
});
