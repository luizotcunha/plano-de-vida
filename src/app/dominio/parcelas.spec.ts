import { limiteDisponivel, parcelamentosEmAndamento } from './cartao';
import { montarLancamentos, planoDeParcelas, validarNovoLancamento } from './operacoes';
import { Cartao, ContaCorrente, Lancamento, PagamentoFatura } from './tipos';

const cartao: Cartao = { id: 'c1', tipo: 'cartao', nome: 'Cartão', ativa: true, diaFechamento: 3, diaVencimento: 10, faturaInicial: 0, faturaInicialMes: null, limite: 500000 };
const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta', ativa: true, saldoInicial: 0, dataSaldo: '2026-01-01' };
const contas = [cartao, cc];
let g = 0;
const novoId = () => `g${++g}`;

describe('compra parcelada', () => {
  it('total dividido; centavos que sobram nas primeiras; uma por fatura', () => {
    expect(planoDeParcelas({ valor: 100000, parcelas: 3, primeiraFatura: '2027-01' })).toEqual([
      { parcela: 1, valor: 33334, fatura: '2027-01' },
      { parcela: 2, valor: 33333, fatura: '2027-02' },
      { parcela: 3, valor: 33333, fatura: '2027-03' },
    ]);
  });

  it('valor informado é o de cada parcela', () => {
    const p = planoDeParcelas({ valor: 9990, parcelas: 10, valorDaParcela: true, primeiraFatura: '2027-01' });
    expect(p).toHaveLength(10);
    expect(p.every((x) => x.valor === 9990)).toBe(true);
    expect(p[9].fatura).toBe('2027-10');
  });

  it('compra já em andamento: lança da parcela 4 de 10 em diante, a 4ª na fatura escolhida', () => {
    const itens = montarLancamentos(
      { tipo: 'saida', data: '2026-09-15', valor: 9990, contaId: 'c1', categoriaId: 'cat', parcelas: 10, valorDaParcela: true, parcelaInicial: 4, fatura: '2027-01' },
      contas,
      novoId,
    );
    expect(itens.map((l) => [l.parcela, l.totalParcelas, l.fatura, l.valor])).toEqual([
      [4, 10, '2027-01', 9990], [5, 10, '2027-02', 9990], [6, 10, '2027-03', 9990], [7, 10, '2027-04', 9990],
      [8, 10, '2027-05', 9990], [9, 10, '2027-06', 9990], [10, 10, '2027-07', 9990],
    ]);
    expect(new Set(itens.map((l) => l.grupoId)).size).toBe(1);
  });

  it('parcela inicial fora do intervalo é recusada', () => {
    expect(validarNovoLancamento({ tipo: 'saida', data: '2026-12-01', valor: 100, contaId: 'c1', parcelas: 3, parcelaInicial: 4, fatura: '2027-01' }, contas)).toContain(
      'A parcela inicial precisa estar entre 1 e o número de parcelas.',
    );
  });

  const lanc = (x: Partial<Lancamento>): Lancamento =>
    ({ id: `l${++g}`, tipo: 'saida', data: '2026-11-20', valor: 10000, contaId: 'c1', descricao: 'TV', grupoId: 'tv', totalParcelas: 5, ...x }) as Lancamento;

  it('parcelamentos em andamento: pagas, restantes e quanto falta', () => {
    const lancs = [1, 2, 3, 4, 5].map((n) => lanc({ parcela: n, fatura: `2026-${String(10 + n).padStart(2, '0')}`.replace('2026-13', '2027-01').replace('2026-14', '2027-02').replace('2026-15', '2027-03') }));
    const pagamentos: PagamentoFatura[] = [{ id: 'c1_2026-11', cartaoId: 'c1', fatura: '2026-11', data: '2026-11-10', valor: 10000, contaId: 'cc' } as PagamentoFatura];
    const [p] = parcelamentosEmAndamento('c1', lancs, pagamentos);
    expect(p).toMatchObject({ descricao: 'TV', totalParcelas: 5, pagas: 1, restantes: 4, valorRestante: 40000, proximaFatura: '2026-12', ultimaFatura: '2027-03' });
  });

  it('compra lançada a partir da parcela 4 conta as 3 anteriores como pagas', () => {
    const lancs = [4, 5].map((n, i) => lanc({ grupoId: 'x', parcela: n, fatura: i ? '2027-02' : '2027-01' }));
    expect(parcelamentosEmAndamento('c1', lancs, [])[0]).toMatchObject({ pagas: 3, restantes: 2 });
  });

  it('limite disponível desconta faturas não pagas, inclusive parcelas futuras', () => {
    const lancs = [lanc({ parcela: 1, fatura: '2026-12', valor: 100000 }), lanc({ parcela: 2, fatura: '2027-01', valor: 100000 })];
    expect(limiteDisponivel(cartao, lancs, [], '2026-11-25')).toEqual({ limite: 500000, usado: 200000, disponivel: 300000 });
    expect(limiteDisponivel({ ...cartao, limite: null }, lancs, [], '2026-11-25')).toBeNull();
  });
});
