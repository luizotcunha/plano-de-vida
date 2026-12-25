/**
 * TESTE DE CONFERÊNCIA (seção 6 do plano): mesmos exemplos da planilha,
 * hoje = 25/12/2026.
 */
import { dividirAporte } from './aportes';
import { arredondar } from './dinheiro';
import { situacaoDasMetas } from './metas';
import { patrimonioNecessario, projetar } from './projecao';
import { Cenario, ClasseInvestimento, Meta, NomeCenario } from './tipos';

const HOJE = '2026-12-25';
const REAIS = 100; // centavos por real

const classes: ClasseInvestimento[] = [850, 900, 900, 950, 900].map((rendimento, i) => ({
  nome: `Classe ${i + 1}`,
  percentual: 2000,
  rendimento,
}));
const cenarios: Record<NomeCenario, Cenario> = {
  pessimista: { inflacao: 550, ajuste: -200 },
  base: { inflacao: 450, ajuste: 0 },
  otimista: { inflacao: 350, ajuste: 150 },
};
const metas: Meta[] = [
  { id: 'm1', nome: 'Meta 1', valorHoje: 4000 * REAIS, guardadoInicial: 1000 * REAIS, prazo: '2027-12-31' },
  { id: 'm2', nome: 'Meta 2', valorHoje: 20000 * REAIS, guardadoInicial: 0, prazo: '2036-12-31' },
];

describe('teste de conferência da planilha', () => {
  const situacao = situacaoDasMetas(metas, [], HOJE, cenarios.base.inflacao);
  const totalMensalMetas = situacao.reduce((s, m) => s + m.porMes, 0);

  it('metas: guardar por mês', () => {
    expect(situacao.map((m) => m.meses)).toEqual([12, 120]);
    expect(arredondar(situacao[0].porMes)).toBe(26500);
    expect(arredondar(situacao[1].porMes)).toBe(25883);
  });

  it('aporte: reserva 450, metas 524, longo prazo 526', () => {
    const d = dividirAporte({
      aporte: 1500 * REAIS,
      pctReserva: 3000,
      gastoMedio: 4500 * REAIS,
      mesesReserva: 6,
      reservaAtual: 3000 * REAIS,
      totalMensalMetas,
      classes,
    });
    expect(arredondar(d.reserva / REAIS)).toBe(450);
    expect(arredondar(d.metas / REAIS)).toBe(524);
    expect(arredondar(d.longoPrazo / REAIS)).toBe(526);
    expect(d.reserva + d.metas + d.longoPrazo).toBe(1500 * REAIS);
    expect(d.porClasse.reduce((s, c) => s + c.valor, 0)).toBe(d.longoPrazo);
    expect(d.reservaIdeal).toBe(27000 * REAIS);
  });

  it('projeção aos 60 anos nos três cenários', () => {
    const r = projetar(
      {
        idade: 30,
        idadeAlvo: 60,
        anoBase: 2026,
        aporteMensal: 1500 * REAIS,
        crescimentoAporte: 200,
        rendaDesejada: 5000 * REAIS,
        taxaRetirada: 400,
        classes,
        reserva: 3000 * REAIS,
        investimentos: 5000 * REAIS,
        guardadoMetas: situacao.reduce((s, m) => s + m.guardado, 0),
        metas: situacao.map((m) => ({ prazo: m.meta.prazo, porMes: m.porMes })),
      },
      cenarios,
    );
    const tolerancia = 5; // reais
    const esperado = { pessimista: 852061, base: 1304194, otimista: 1940577 };
    for (const nome of ['pessimista', 'base', 'otimista'] as const) {
      expect(Math.abs(r[nome].naIdadeAlvo / REAIS - esperado[nome])).toBeLessThanOrEqual(tolerancia);
      expect(r[nome].anos).toHaveLength(40);
    }
    expect(r.base.anos[29]).toMatchObject({ idade: 60, ano: 2056 });
    expect(patrimonioNecessario(5000 * REAIS, 400) / REAIS).toBeCloseTo(1500000, 6);
    expect(r.base.rendaPossivel / REAIS).toBeCloseTo((1304194 * 0.04) / 12, -1);
  });
});
