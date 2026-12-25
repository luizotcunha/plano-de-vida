import { describe, expect, it } from 'vitest';
import { totalPrevistoDoMes } from './planejamento';
import { Cartao, ContaCorrente, Lancamento, PagamentoFatura, Recorrencia } from './tipos';

const cartao: Cartao = { id: 'c1', tipo: 'cartao', nome: 'Cartão', ativa: true, diaFechamento: 3, diaVencimento: 10, faturaInicial: 0, faturaInicialMes: null };
const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta', ativa: true, saldoInicial: 0, dataSaldo: '2026-01-01' };
const l = (p: Partial<Lancamento>) => ({ id: 'x', tipo: 'saida', data: '2026-12-10', valor: 0, contaId: 'cc', ...p }) as Lancamento;
const r = (p: Partial<Recorrencia>) => ({ id: 'r', descricao: 'r', tipo: 'saida', valor: 0, contaId: 'cc', dia: 15, inicio: '2026-12', fim: null, ativa: true, ...p }) as Recorrencia;

const lancamentos = [
  l({ id: 'sal_2026-12', tipo: 'entrada', data: '2026-12-05', valor: 5000 }),
  l({ id: 'mercado', valor: 300 }),
  l({ id: 'p1', contaId: 'c1', data: '2026-12-20', valor: 100, parcela: 1, totalParcelas: 3, fatura: '2027-01' }),
  l({ id: 'p2', contaId: 'c1', data: '2026-12-20', valor: 100, parcela: 2, totalParcelas: 3, fatura: '2027-02' }),
  l({ id: 'p3', contaId: 'c1', data: '2026-12-20', valor: 100, parcela: 3, totalParcelas: 3, fatura: '2027-03' }),
  l({ id: 'transf', tipo: 'transferencia', valor: 999 }),
  l({ id: 'ajuste', tipo: 'ajuste', valor: 777 }),
];
const recorrencias = [
  r({ id: 'sal', tipo: 'entrada', valor: 5000, dia: 5 }),
  r({ id: 'alu', valor: 1500, inicio: '2027-01' }),
  r({ id: 'inv', tipo: 'aporte', valor: 400, inicio: '2027-01' }),
  r({ id: 'tv', contaId: 'c1', valor: 40, inicio: '2027-01' }),
];
const total = (mes: string, extra: { pagamentos?: PagamentoFatura[]; pulados?: string[] } = {}) =>
  totalPrevistoDoMes({
    mes,
    hoje: '2026-12-25',
    contas: [cartao, cc],
    lancamentos,
    pagamentos: extra.pagamentos ?? [],
    recorrencias,
    idsExistentes: new Set([...lancamentos.map((x) => x.id), ...(extra.pulados ?? [])]),
  });

describe('total previsto do mês', () => {
  it('compra no cartão não pesa no mês da compra, só na fatura; transferência e ajuste ficam fora', () => {
    expect(total('2026-12')).toMatchObject({ entradas: 5000, saidas: 300, aportes: 0, total: 4700 });
  });

  it('mês futuro: recorrentes + fatura - aportes', () => {
    // sai: aluguel 1500 + parcela 100 (a TV de 15/01 só cai na fatura de fevereiro)
    expect(total('2027-01')).toMatchObject({ entradas: 5000, saidas: 1600, aportes: 400, total: 3000 });
  });

  it('assinatura no cartão entra na fatura em que cai', () => {
    expect(total('2027-02')).toMatchObject({ saidas: 1640, total: 2960 });
  });

  it('recorrente pulada não conta; fatura paga conta no mês do pagamento', () => {
    expect(total('2027-01', { pulados: ['alu_2027-01'] }).saidas).toBe(100);
    const pagamentos = [{ id: 'c1_2027-01', cartaoId: 'c1', fatura: '2027-01', contaId: 'cc', data: '2026-12-24', valor: 100 }] as PagamentoFatura[];
    expect(total('2026-12', { pagamentos }).saidas).toBe(400);
    expect(total('2027-01', { pagamentos }).saidas).toBe(1500);
  });

  it('já aconteceu e composição das saídas (contas + recorrentes + faturas)', () => {
    expect(total('2026-12')).toMatchObject({ jaEntrou: 5000, jaSaiu: 300, emContas: 300, recorrentes: 0, faturas: 0, parcelas: 0 });
    expect(total('2027-01')).toMatchObject({ jaEntrou: 0, jaSaiu: 0, emContas: 0, recorrentes: 1500, faturas: 100, parcelas: 100 });
    expect(total('2027-02')).toMatchObject({ recorrentes: 1500, faturas: 140, parcelas: 100 });
    const pagamentos = [{ id: 'c1_2027-01', cartaoId: 'c1', fatura: '2027-01', contaId: 'cc', data: '2026-12-24', valor: 100 }] as PagamentoFatura[];
    expect(total('2026-12', { pagamentos })).toMatchObject({ jaSaiu: 400, faturas: 100 });
  });
});
