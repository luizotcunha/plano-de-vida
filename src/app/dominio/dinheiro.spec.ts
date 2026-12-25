import { arredondar, dividirEmPartes, dividirProporcional, formatarDinheiro, lerDinheiro } from './dinheiro';

describe('arredondar', () => {
  it('meio para cima, longe do zero', () => {
    expect(arredondar(2.5)).toBe(3);
    expect(arredondar(-2.5)).toBe(-3);
    expect(arredondar(2.4999)).toBe(2);
    expect(arredondar(-2.4999)).toBe(-2);
    expect(arredondar(0.5)).toBe(1);
    expect(arredondar(-0.5)).toBe(-1);
  });
  it('tolera erro de ponto flutuante', () => {
    expect(arredondar(1.005 * 100)).toBe(101);
    expect(arredondar(-1.005 * 100)).toBe(-101);
  });
  it('recusa valores não finitos', () => {
    expect(() => arredondar(NaN)).toThrow();
    expect(() => arredondar(Infinity)).toThrow();
  });
});

describe('lerDinheiro', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['1234,5', 123450],
    ['10', 1000],
    ['R$ 10,50', 1050],
    ['-5,00', -500],
    ['12.50', 1250],
    ['1.234', 123400],
    ['1.234.567,89', 123456789],
    ['0,01', 1],
    ['3,', 300],
  ])('%s -> %i', (texto, esperado) => {
    expect(lerDinheiro(texto)).toBe(esperado);
  });
  it.each(['', 'abc', '1,2,3', '12.3456', '1.23,45', '--1'])('recusa "%s"', (texto) => {
    expect(lerDinheiro(texto)).toBeNull();
  });
});

describe('formatarDinheiro', () => {
  it('formata em reais', () => {
    expect(formatarDinheiro(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56');
  });
});

describe('dividirEmPartes', () => {
  it('diferença de centavos fica na primeira parte', () => {
    expect(dividirEmPartes(1000, 3)).toEqual([334, 333, 333]);
    expect(dividirEmPartes(100, 4)).toEqual([25, 25, 25, 25]);
    expect(dividirEmPartes(-1000, 3)).toEqual([-334, -333, -333]);
    expect(dividirEmPartes(5, 1)).toEqual([5]);
  });
  it('a soma sempre fecha', () => {
    for (const total of [1, 99, 12345, 100001, -777]) {
      for (const n of [1, 2, 3, 7, 12]) {
        expect(dividirEmPartes(total, n).reduce((a, b) => a + b, 0)).toBe(total);
      }
    }
  });
  it('recusa entradas inválidas', () => {
    expect(() => dividirEmPartes(100, 0)).toThrow();
    expect(() => dividirEmPartes(10.5, 2)).toThrow();
  });
});

describe('dividirProporcional', () => {
  it('a soma fecha com o total', () => {
    const partes = dividirProporcional(52617, [2000, 2000, 2000, 2000, 2000]);
    expect(partes.reduce((a, b) => a + b, 0)).toBe(52617);
    expect(partes.slice(0, 4)).toEqual([10523, 10523, 10523, 10523]);
  });
});

import { formatarDinheiroEdicao, formatarPercentual, lerPercentual } from './dinheiro';

describe('percentuais', () => {
  it('lê e formata', () => {
    expect(lerPercentual('4,5')).toBe(450);
    expect(lerPercentual('4.5%')).toBe(450);
    expect(lerPercentual('-2')).toBe(-200);
    expect(lerPercentual('8,25')).toBe(825);
    expect(lerPercentual('abc')).toBeNull();
    expect(lerPercentual('1,234')).toBeNull();
    expect(formatarPercentual(450)).toBe('4,5');
    expect(formatarPercentual(-200)).toBe('-2');
  });
  it('formata dinheiro para edição', () => {
    expect(formatarDinheiroEdicao(123456)).toBe('1.234,56');
    expect(formatarDinheiroEdicao(-50)).toBe('-0,50');
  });
});
