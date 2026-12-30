import {
  compraTravada,
  diferencasEmFaturasPagas,
  faturaDaCompra,
  faturaSugerida,
  fechamentoDaFatura,
  lancamentoParcial,
  parcelar,
  resumoDasFaturas,
  totalDaFatura,
  validarPagamento,
  vencimentoDaFatura,
} from './cartao';
import { Cartao, Lancamento, PagamentoFatura } from './tipos';

const cartao = (diaFechamento: number, diaVencimento: number, extra: Partial<Cartao> = {}): Cartao => ({
  id: 'c1',
  tipo: 'cartao',
  nome: 'Cartão',
  ativa: true,
  diaFechamento,
  diaVencimento,
  faturaInicial: 0,
  faturaInicialMes: null,
  ...extra,
});

const compra = (valor: number, fatura: string, extra: Partial<Lancamento> = {}): Lancamento => ({
  id: `l-${Math.random()}`,
  tipo: 'saida',
  data: '2026-12-01',
  valor,
  contaId: 'c1',
  fatura,
  excluidoEm: null,
  ...extra,
});

const pagamento = (fatura: string, valor: number, data = '2027-01-10'): PagamentoFatura => ({
  id: `c1_${fatura}`,
  cartaoId: 'c1',
  fatura,
  contaId: 'cc',
  data,
  valor,
  excluidoEm: null,
});

describe('faturaDaCompra', () => {
  it('compra antes do fechamento: fatura que fecha no mês (vence no mesmo mês)', () => {
    // fecha dia 3, vence dia 10 -> vence no mesmo mês em que fecha
    expect(faturaDaCompra('2026-12-02', 3, 10)).toBe('2026-12');
  });
  it('compra NO dia do fechamento vai para a próxima fatura', () => {
    expect(faturaDaCompra('2026-12-03', 3, 10)).toBe('2027-01');
  });
  it('compra depois do fechamento vai para a próxima fatura', () => {
    expect(faturaDaCompra('2026-12-20', 3, 10)).toBe('2027-01');
  });
  it('vencimento menor ou igual ao fechamento: vence no mês seguinte ao fechamento', () => {
    // fecha dia 25, vence dia 5
    expect(faturaDaCompra('2026-12-10', 25, 5)).toBe('2027-01');
    expect(faturaDaCompra('2026-12-25', 25, 5)).toBe('2027-02');
    expect(faturaDaCompra('2026-12-31', 25, 5)).toBe('2027-02');
    // vencimento igual ao fechamento
    expect(faturaDaCompra('2026-12-10', 15, 15)).toBe('2027-01');
  });
  it('fechamento maior que o último dia do mês usa o último dia', () => {
    // fecha dia 30; em fevereiro/2026 fecha dia 28
    expect(faturaDaCompra('2026-02-27', 30, 8)).toBe('2026-03');
    expect(faturaDaCompra('2026-02-28', 30, 8)).toBe('2026-04');
    // dia 31 em mês de 30 dias
    expect(faturaDaCompra('2026-04-30', 31, 10)).toBe('2026-06');
    expect(faturaDaCompra('2026-04-29', 31, 10)).toBe('2026-05');
  });
  it('vira o ano', () => {
    expect(faturaDaCompra('2026-12-28', 25, 5)).toBe('2027-02');
    expect(faturaDaCompra('2026-11-28', 25, 5)).toBe('2027-01');
  });
  it('recusa dia inválido', () => {
    expect(() => faturaDaCompra('2026-12-01', 0, 5)).toThrow();
    expect(() => faturaDaCompra('2026-12-01', 5, 32)).toThrow();
  });
});

describe('datas da fatura', () => {
  it('vencimento usa o último dia quando preciso', () => {
    expect(vencimentoDaFatura('2027-02', 30)).toBe('2027-02-28');
    expect(vencimentoDaFatura('2027-01', 10)).toBe('2027-01-10');
  });
  it('fechamento', () => {
    expect(fechamentoDaFatura('2027-01', 3, 10)).toBe('2027-01-03');
    expect(fechamentoDaFatura('2027-01', 25, 5)).toBe('2026-12-25');
  });
});

describe('parcelar', () => {
  it('uma parcela por fatura, centavos na primeira', () => {
    expect(parcelar(100000, 3, '2026-12')).toEqual([
      { parcela: 1, totalParcelas: 3, valor: 33334, fatura: '2026-12' },
      { parcela: 2, totalParcelas: 3, valor: 33333, fatura: '2027-01' },
      { parcela: 3, totalParcelas: 3, valor: 33333, fatura: '2027-02' },
    ]);
  });
  it('parcela única', () => {
    expect(parcelar(999, 1, '2027-05')).toEqual([{ parcela: 1, totalParcelas: 1, valor: 999, fatura: '2027-05' }]);
  });
});

describe('total, pagamento e travas', () => {
  const c = cartao(3, 10);
  const lancs = [
    compra(10000, '2027-01'),
    compra(5050, '2027-01'),
    compra(-2000, '2027-01'), // estorno
    compra(9999, '2027-02'),
    compra(7777, '2027-01', { excluidoEm: '2026-12-20T10:00:00Z' }), // na lixeira
    compra(1, '2027-01', { contaId: 'outro' }),
  ];

  it('total soma compras e estornos, ignora lixeira e outros cartões', () => {
    expect(totalDaFatura(c, '2027-01', lancs)).toBe(13050);
  });
  it('fatura inicial entra só no mês dela', () => {
    const ci = cartao(3, 10, { faturaInicial: 50000, faturaInicialMes: '2027-01' });
    expect(totalDaFatura(ci, '2027-01', lancs)).toBe(63050);
    expect(totalDaFatura(ci, '2027-02', lancs)).toBe(9999);
  });
  it('pagamento parcial: aceita menos que o total, abate do que falta e não fecha a fatura', () => {
    const parte = { ...lancamentoParcial({ cartao: c, fatura: '2027-01', contaId: 'cc', data: '2027-01-05', valor: 3050 }), id: 'p1' };
    const com = [...lancs, parte];
    expect(validarPagamento(c, '2027-01', 13051, lancs, []).ok).toBe(false);
    expect(validarPagamento(c, '2027-01', 0, lancs, []).ok).toBe(false);
    expect(validarPagamento(c, '2027-01', 10000, com, []).ok).toBe(true);
    expect(validarPagamento(c, '2027-01', 10001, com, []).ok).toBe(false);
    const f = resumoDasFaturas(c, com, [], '2027-01-06').find((x) => x.fatura === '2027-01')!;
    expect([f.total, f.parcial, f.restante, f.situacao === 'paga']).toEqual([13050, 3050, 10000, false]);
    // paga com o que faltava: sem diferença, e a parte fica travada
    expect(diferencasEmFaturasPagas([c], com, [pagamento('2027-01', 10000)])).toEqual([]);
    expect(compraTravada(parte, [pagamento('2027-01', 10000)])).toBe(true);
  });
  it('pagamento vai até o total', () => {
    expect(validarPagamento(c, '2027-01', 13050, lancs, []).ok).toBe(true);
    expect(validarPagamento(c, '2027-01', 13000, lancs, []).ok).toBe(true);
    expect(validarPagamento(c, '2027-01', 13050, lancs, [pagamento('2027-01', 13050)]).ok).toBe(false);
  });
  it('compra de fatura paga fica travada; desfeito o pagamento, destrava', () => {
    const pago = [pagamento('2027-01', 13050)];
    expect(compraTravada(lancs[0], pago)).toBe(true);
    expect(compraTravada(lancs[3], pago)).toBe(false);
    expect(compraTravada(lancs[0], [{ ...pago[0], excluidoEm: '2027-01-11T00:00:00Z' }])).toBe(false);
  });
  it('compra nova em fatura paga vai para a próxima em aberto', () => {
    const pagos = [pagamento('2027-01', 1), pagamento('2027-02', 1)];
    expect(faturaSugerida(c, '2026-12-20', pagos)).toBe('2027-03');
    expect(faturaSugerida(c, '2026-12-20', [])).toBe('2027-01');
  });
  it('avisa diferença quando compras chegam a fatura já paga', () => {
    const pago = [pagamento('2027-01', 13050)];
    expect(diferencasEmFaturasPagas([c], lancs, pago)).toEqual([]);
    const comNova = [...lancs, compra(500, '2027-01')];
    expect(diferencasEmFaturasPagas([c], comNova, pago)).toEqual([
      { cartaoId: 'c1', fatura: '2027-01', pago: 13050, total: 13550, diferenca: 500 },
    ]);
  });
});
