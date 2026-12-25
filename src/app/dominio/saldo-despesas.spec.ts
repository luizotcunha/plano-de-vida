import { despesasPorMes, gastoMedioMensal, mesDaDespesa } from './despesas';
import { saldoDaConta } from './saldo';
import { datasRepetidas } from './lancamentos';
import { Cartao, Conta, ContaCorrente, Lancamento, PagamentoFatura } from './tipos';

const cc: ContaCorrente = {
  id: 'cc',
  tipo: 'conta',
  nome: 'Conta corrente',
  ativa: true,
  saldoInicial: 100000,
  dataSaldo: '2026-12-01',
};
const din: ContaCorrente = { ...cc, id: 'din', nome: 'Dinheiro', saldoInicial: 5000 };
const cartao: Cartao = {
  id: 'c1',
  tipo: 'cartao',
  nome: 'Cartão',
  ativa: true,
  diaFechamento: 3,
  diaVencimento: 10,
  faturaInicial: 0,
  faturaInicialMes: null,
};

let seq = 0;
const l = (x: Partial<Lancamento> & Pick<Lancamento, 'tipo' | 'valor' | 'data' | 'contaId'>): Lancamento => ({
  id: `l${++seq}`,
  excluidoEm: null,
  ...x,
});

describe('saldo da conta', () => {
  const lancs: Lancamento[] = [
    l({ tipo: 'entrada', valor: 500000, data: '2026-12-05', contaId: 'cc' }),
    l({ tipo: 'saida', valor: 20000, data: '2026-12-06', contaId: 'cc' }),
    l({ tipo: 'aporte', valor: 150000, data: '2026-12-07', contaId: 'cc', destinoAporte: 'longoPrazo' }),
    l({ tipo: 'transferencia', valor: 10000, data: '2026-12-08', contaId: 'cc', contaDestinoId: 'din' }),
    l({ tipo: 'saida', valor: 99999, data: '2026-12-08', contaId: 'c1', fatura: '2027-01' }), // cartão: não mexe na conta
    l({ tipo: 'saida', valor: 1, data: '2026-11-30', contaId: 'cc' }), // antes da dataSaldo
    l({ tipo: 'saida', valor: 2, data: '2026-12-26', contaId: 'cc' }), // futuro
    l({ tipo: 'saida', valor: 3, data: '2026-12-09', contaId: 'cc', excluidoEm: '2026-12-10T00:00:00Z' }),
    l({ tipo: 'entrada', valor: 700, data: '2026-12-01', contaId: 'cc' }), // no dia da dataSaldo: conta
  ];
  const pagamentos: PagamentoFatura[] = [
    { id: 'c1_2026-12', cartaoId: 'c1', fatura: '2026-12', contaId: 'cc', data: '2026-12-10', valor: 30000 },
  ];

  it('aplica a fórmula do plano', () => {
    // 100000 + 500000 + 700 - 20000 - 150000 - 10000 - 30000
    expect(saldoDaConta(cc, lancs, pagamentos, '2026-12-25')).toBe(390700);
  });
  it('transferência recebida soma na conta destino', () => {
    expect(saldoDaConta(din, lancs, pagamentos, '2026-12-25')).toBe(15000);
  });
  it('só considera movimentos até hoje', () => {
    expect(saldoDaConta(cc, lancs, pagamentos, '2026-12-05')).toBe(600700);
  });
});

describe('mês em que a despesa conta', () => {
  const contas = new Map<string, Conta>([
    ['cc', cc],
    ['c1', cartao],
  ]);
  const compra = l({ tipo: 'saida', valor: 10000, data: '2026-12-20', contaId: 'c1', fatura: '2027-01' });

  it('fatura em aberto: mês do vencimento', () => {
    expect(mesDaDespesa(compra, contas, [])).toBe('2027-01');
  });
  it('fatura paga: mês da data do pagamento (pago antes, em dezembro)', () => {
    const pag: PagamentoFatura = {
      id: 'c1_2027-01',
      cartaoId: 'c1',
      fatura: '2027-01',
      contaId: 'cc',
      data: '2026-12-30',
      valor: 10000,
    };
    expect(mesDaDespesa(compra, contas, [pag])).toBe('2026-12');
    // desfazer o pagamento volta para o mês do vencimento
    expect(mesDaDespesa(compra, contas, [{ ...pag, excluidoEm: '2026-12-31T00:00:00Z' }])).toBe('2027-01');
  });
  it('saída de conta: mês da data', () => {
    expect(mesDaDespesa(l({ tipo: 'saida', valor: 1, data: '2026-12-20', contaId: 'cc' }), contas, [])).toBe('2026-12');
  });
  it('aporte e transferência não são despesa', () => {
    expect(mesDaDespesa(l({ tipo: 'aporte', valor: 1, data: '2026-12-20', contaId: 'cc' }), contas, [])).toBeNull();
    expect(
      mesDaDespesa(l({ tipo: 'transferencia', valor: 1, data: '2026-12-20', contaId: 'cc', contaDestinoId: 'din' }), contas, []),
    ).toBeNull();
  });
  it('pagar a fatura não duplica a despesa', () => {
    const pag: PagamentoFatura = {
      id: 'c1_2027-01',
      cartaoId: 'c1',
      fatura: '2027-01',
      contaId: 'cc',
      data: '2027-01-10',
      valor: 10000,
    };
    const mapa = despesasPorMes([cc, cartao], [compra], [pag]);
    expect([...mapa.entries()]).toEqual([['2027-01', 10000]]);
  });
  it('fatura inicial conta como despesa no mês em que é paga', () => {
    const ci: Cartao = { ...cartao, faturaInicial: 80000, faturaInicialMes: '2027-01' };
    const pag: PagamentoFatura = {
      id: 'c1_2027-01',
      cartaoId: 'c1',
      fatura: '2027-01',
      contaId: 'cc',
      data: '2027-01-09',
      valor: 90000,
    };
    expect(despesasPorMes([cc, ci], [compra], [pag]).get('2027-01')).toBe(90000);
  });
});

describe('gasto médio mensal', () => {
  const despesas = new Map([
    ['2026-06', 400000],
    ['2026-07', 500000],
    ['2026-08', 450000],
    ['2026-09', 450000],
    ['2026-10', 450000],
    ['2026-11', 450000],
    ['2026-12', 999999], // mês atual, incompleto
  ]);

  it('média dos últimos 6 meses completos', () => {
    const r = gastoMedioMensal({ hoje: '2026-12-25', inicioUso: '2026-01-15', gastoMedioManual: 1, despesasPorMes: despesas });
    expect(r).toEqual({ valor: 450000, origem: 'historico', meses: 6 });
  });
  it('com menos de 3 meses completos usa o valor manual', () => {
    const r = gastoMedioMensal({ hoje: '2026-12-25', inicioUso: '2026-10-02', gastoMedioManual: 450000, despesasPorMes: despesas });
    expect(r).toEqual({ valor: 450000, origem: 'manual', meses: 0 });
  });
  it('entre 3 e 5 meses usa os disponíveis', () => {
    // início em 01/09: setembro, outubro e novembro completos
    const r = gastoMedioMensal({ hoje: '2026-12-25', inicioUso: '2026-09-01', gastoMedioManual: 1, despesasPorMes: despesas });
    expect(r).toEqual({ valor: 450000, origem: 'historico', meses: 3 });
  });
});

describe('repetir por N meses', () => {
  it('ajusta para o último dia do mês', () => {
    expect(datasRepetidas('2026-12-31', 3)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
  });
});
