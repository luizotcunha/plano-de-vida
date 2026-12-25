import { ajustarDiaUtil, ehDiaUtil, feriadosNacionais, pascoa, somarDias } from './dias-uteis';

describe('dias úteis', () => {
  it('Páscoa', () => {
    expect(pascoa(2026)).toBe('2026-04-05');
    expect(pascoa(2027)).toBe('2027-03-28');
    expect(pascoa(2024)).toBe('2024-03-31');
  });

  it('feriados nacionais com Carnaval, Sexta Santa e Corpus Christi', () => {
    const f = feriadosNacionais(2026);
    for (const d of ['2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21', '2026-06-04', '2026-11-20', '2026-12-25']) {
      expect(f.has(d)).toBe(true);
    }
    expect(feriadosNacionais(2023).has('2023-11-20')).toBe(false);
  });

  it('fim de semana e feriado não são dia útil', () => {
    expect(ehDiaUtil('2026-12-26')).toBe(false); // sábado
    expect(ehDiaUtil('2026-12-27')).toBe(false); // domingo
    expect(ehDiaUtil('2026-12-25')).toBe(false); // Natal (sexta)
    expect(ehDiaUtil('2026-12-24')).toBe(true);
  });

  it('dia útil anterior e próximo', () => {
    // 05/12/2026 é sábado
    expect(ajustarDiaUtil('2026-12-05', 'anterior')).toBe('2026-12-04');
    expect(ajustarDiaUtil('2026-12-05', 'proximo')).toBe('2026-12-07');
    expect(ajustarDiaUtil('2026-12-05', null)).toBe('2026-12-05');
    // Natal na sexta + fim de semana
    expect(ajustarDiaUtil('2026-12-25', 'proximo')).toBe('2026-12-28');
    expect(ajustarDiaUtil('2026-12-27', 'anterior')).toBe('2026-12-24');
    // Carnaval 2026: segunda 16 e terça 17 de fevereiro
    expect(ajustarDiaUtil('2026-02-17', 'anterior')).toBe('2026-02-13');
    // 1º de janeiro de 2027 é sexta (feriado): anterior volta para 2026
    expect(ajustarDiaUtil('2027-01-01', 'anterior')).toBe('2026-12-31');
    expect(ajustarDiaUtil('2026-12-04', 'anterior')).toBe('2026-12-04');
  });

  it('somar dias atravessa mês e ano', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
});
