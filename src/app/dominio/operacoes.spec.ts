import { resumoDasFaturas } from './cartao';
import { despesasPorMes } from './despesas';
import { diasRestantes, naLixeira, vencidoNaLixeira } from './lixeira';
import {
  esteEProximos,
  filtrarExtrato,
  montarLancamentos,
  NovoLancamento,
  totaisExtrato,
  travados,
  validarNovoLancamento,
} from './operacoes';
import { Cartao, Conta, ContaCorrente, Lancamento, PagamentoFatura } from './tipos';

const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta corrente', ativa: true, saldoInicial: 0, dataSaldo: '2026-12-01' };
const din: ContaCorrente = { ...cc, id: 'din', nome: 'Dinheiro' };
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
const contas: Conta[] = [cc, din, cartao];
let n = 0;
const grupo = () => `g${++n}`;
const comIds = (lista: Omit<Lancamento, 'id'>[]): Lancamento[] => lista.map((l, i) => ({ ...l, id: `l${i}`, excluidoEm: null }));

const saida = (extra: Partial<NovoLancamento> = {}): NovoLancamento => ({
  tipo: 'saida',
  data: '2026-12-20',
  valor: 100000,
  contaId: 'cc',
  categoriaId: 'cat',
  ...extra,
});

describe('validar lançamento', () => {
  it('aceita uma saída simples', () => {
    expect(validarNovoLancamento(saida(), contas)).toEqual([]);
  });
  it.each<[string, Partial<NovoLancamento>, string]>([
    ['valor zero', { valor: 0 }, 'valor maior que zero'],
    ['valor com fração de centavo', { valor: 10.5 }, 'valor maior que zero'],
    ['sem conta', { contaId: 'x' }, 'Escolha a conta'],
    ['sem categoria', { categoriaId: null }, 'categoria'],
    ['estorno fora do cartão', { estorno: true }, 'Estorno só'],
    ['parcelar fora do cartão', { parcelas: 3 }, 'Parcelamento só em cartão'],
    ['cartão sem fatura', { contaId: 'c1' }, 'fatura'],
    ['entrada no cartão', { tipo: 'entrada', contaId: 'c1', fatura: '2027-01' }, 'Cartão só aceita'],
    ['parcelar e repetir', { contaId: 'c1', fatura: '2027-01', parcelas: 2, repetirMeses: 2 }, 'parcelar ou repetir'],
    ['estorno parcelado', { contaId: 'c1', fatura: '2027-01', parcelas: 2, estorno: true }, 'não pode ser parcelado'],
    ['transferência sem destino', { tipo: 'transferencia' }, 'conta de destino'],
    ['transferência para a mesma conta', { tipo: 'transferencia', contaDestinoId: 'cc' }, 'diferente'],
    ['transferência para cartão', { tipo: 'transferencia', contaDestinoId: 'c1' }, 'não pode ser um cartão'],
    ['aporte sem destino', { tipo: 'aporte' }, 'destino do aporte'],
    ['aporte em meta sem meta', { tipo: 'aporte', destinoAporte: 'meta' }, 'Escolha a meta'],
  ])('recusa: %s', (_, extra, trecho) => {
    expect(validarNovoLancamento(saida(extra), contas).join(' ')).toContain(trecho);
  });
});

describe('montar lançamentos', () => {
  it('compra parcelada: 1 por parcela em faturas seguidas, centavos na primeira', () => {
    const r = montarLancamentos(saida({ contaId: 'c1', fatura: '2027-01', parcelas: 3 }), contas, grupo);
    expect(r.map((l) => [l.valor, l.fatura, l.parcela, l.totalParcelas])).toEqual([
      [33334, '2027-01', 1, 3],
      [33333, '2027-02', 2, 3],
      [33333, '2027-03', 3, 3],
    ]);
    expect(new Set(r.map((l) => l.grupoId)).size).toBe(1);
    expect(r.every((l) => l.data === '2026-12-20')).toBe(true);
  });
  it('estorno vira valor negativo', () => {
    const [l] = montarLancamentos(saida({ contaId: 'c1', fatura: '2027-01', estorno: true }), contas, grupo);
    expect(l.valor).toBe(-100000);
  });
  it('repetir por N meses, ajustando o fim do mês', () => {
    const r = montarLancamentos(saida({ data: '2026-12-31', repetirMeses: 3 }), contas, grupo);
    expect(r.map((l) => l.data)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
    expect(r.every((l) => l.parcela === null && l.grupoId)).toBe(true);
  });
  it('repetição no cartão usa a fatura de cada data', () => {
    const r = montarLancamentos(
      saida({ contaId: 'c1', fatura: '2027-01', repetirMeses: 2 }),
      contas,
      grupo,
      () => '2099-01',
    );
    expect(r.map((l) => l.fatura)).toEqual(['2027-01', '2099-01']);
  });
  it('limpa campos que não pertencem ao tipo', () => {
    const [l] = montarLancamentos(
      saida({ tipo: 'transferencia', contaDestinoId: 'din', categoriaId: 'cat', destinoAporte: 'meta' }),
      contas,
      grupo,
    );
    expect(l).toMatchObject({ categoriaId: null, destinoAporte: null, contaDestinoId: 'din', fatura: null });
  });
  it('lança erro se inválido', () => {
    expect(() => montarLancamentos(saida({ valor: 0 }), contas, grupo)).toThrow();
  });
});

describe('excluir este e os próximos', () => {
  const parcelas = comIds(montarLancamentos(saida({ contaId: 'c1', fatura: '2027-01', parcelas: 4 }), contas, grupo));
  const repetidos = comIds(montarLancamentos(saida({ repetirMeses: 3 }), contas, grupo)).map((l, i) => ({ ...l, id: `r${i}` }));
  const todos = [...parcelas, ...repetidos];

  it('parcelas: da escolhida em diante', () => {
    expect(esteEProximos(parcelas[1], todos).map((l) => l.parcela)).toEqual([2, 3, 4]);
  });
  it('repetições: da data escolhida em diante', () => {
    expect(esteEProximos(repetidos[1], todos).map((l) => l.data)).toEqual(['2027-01-20', '2027-02-20']);
  });
  it('sem grupo: só ele', () => {
    const [unico] = comIds(montarLancamentos(saida(), contas, grupo));
    expect(esteEProximos(unico, todos)).toEqual([unico]);
  });
  it('identifica compras travadas (fatura paga)', () => {
    const pag: PagamentoFatura = { id: 'c1_2027-02', cartaoId: 'c1', fatura: '2027-02', contaId: 'cc', data: '2027-02-10', valor: 1 };
    expect(travados(esteEProximos(parcelas[0], todos), [pag]).map((l) => l.parcela)).toEqual([2]);
  });
});

describe('extrato', () => {
  const lista: Lancamento[] = [
    { id: 'a', tipo: 'entrada', data: '2026-12-05', valor: 500000, contaId: 'cc', categoriaId: 'sal', descricao: 'Salário dezembro' },
    { id: 'b', tipo: 'saida', data: '2026-12-10', valor: 20000, contaId: 'cc', categoriaId: 'ali', descricao: 'Feira' },
    { id: 'c', tipo: 'saida', data: '2026-12-12', valor: -3000, contaId: 'c1', categoriaId: 'ali', descricao: 'Estorno', fatura: '2027-01' },
    { id: 'd', tipo: 'saida', data: '2026-11-30', valor: 1, contaId: 'cc', categoriaId: 'ali' },
    { id: 'e', tipo: 'saida', data: '2026-12-15', valor: 7, contaId: 'cc', categoriaId: 'ali', excluidoEm: '2026-12-16T00:00:00Z' },
    { id: 'f', tipo: 'transferencia', data: '2026-12-20', valor: 100, contaId: 'cc', contaDestinoId: 'din' },
  ];
  const nomes = new Map([['ali', 'Alimentação'], ['sal', 'Salário']]);

  it('filtra pelo mês, mais recente primeiro, sem lixeira', () => {
    expect(filtrarExtrato(lista, { mes: '2026-12' }).map((l) => l.id)).toEqual(['f', 'c', 'b', 'a']);
  });
  it('busca sem acento, inclusive no nome da categoria', () => {
    expect(filtrarExtrato(lista, { mes: '2026-12', busca: 'alimentacao' }, nomes).map((l) => l.id)).toEqual(['c', 'b']);
    expect(filtrarExtrato(lista, { mes: '2026-12', busca: 'SALÁRIO' }, nomes).map((l) => l.id)).toEqual(['a']);
  });
  it('filtra por conta (inclui transferência recebida), categoria e tipo', () => {
    expect(filtrarExtrato(lista, { mes: '2026-12', contaId: 'din' }).map((l) => l.id)).toEqual(['f']);
    expect(filtrarExtrato(lista, { mes: '2026-12', categoriaId: 'ali', tipo: 'saida' }).map((l) => l.id)).toEqual(['c', 'b']);
  });
  it('totais', () => {
    expect(totaisExtrato(filtrarExtrato(lista, { mes: '2026-12' }))).toEqual({ entradas: 500000, saidas: 17000 });
  });
});

describe('lixeira', () => {
  const agora = Date.parse('2026-12-25T12:00:00Z');
  it('até 30 dias pode restaurar; depois apaga de vez', () => {
    expect(naLixeira({ excluidoEm: '2026-11-26T12:00:00Z' }, agora)).toBe(true);
    expect(vencidoNaLixeira({ excluidoEm: '2026-11-26T12:00:00Z' }, agora)).toBe(false);
    expect(naLixeira({ excluidoEm: '2026-11-25T11:00:00Z' }, agora)).toBe(false);
    expect(vencidoNaLixeira({ excluidoEm: '2026-11-25T11:00:00Z' }, agora)).toBe(true);
    expect(naLixeira({ excluidoEm: null }, agora)).toBe(false);
    expect(diasRestantes({ excluidoEm: '2026-12-24T12:00:00Z' }, agora)).toBe(29);
  });
});

describe('a despesa muda de mês conforme o pagamento da fatura', () => {
  const compras: Lancamento[] = [
    { id: 'x', tipo: 'saida', data: '2026-12-20', valor: 30000, contaId: 'c1', categoriaId: 'ali', fatura: '2027-01' },
    { id: 'y', tipo: 'saida', data: '2026-12-22', valor: 20000, contaId: 'c1', categoriaId: 'ali', fatura: '2027-01' },
  ];
  const pagar = (data: string): PagamentoFatura => ({ id: 'c1_2027-01', cartaoId: 'c1', fatura: '2027-01', contaId: 'cc', data, valor: 50000 });

  it('em aberto conta no vencimento; paga antes conta no mês do pagamento; desfeito volta', () => {
    expect([...despesasPorMes(contas, compras, []).entries()]).toEqual([['2027-01', 50000]]);
    expect([...despesasPorMes(contas, compras, [pagar('2026-12-28')]).entries()]).toEqual([['2026-12', 50000]]);
    expect([...despesasPorMes(contas, compras, [pagar('2027-02-02')]).entries()]).toEqual([['2027-02', 50000]]);
    const desfeito = { ...pagar('2026-12-28'), excluidoEm: '2026-12-29T00:00:00Z' };
    expect([...despesasPorMes(contas, compras, [desfeito]).entries()]).toEqual([['2027-01', 50000]]);
  });

  it('resumo das faturas mostra situação e mês da despesa', () => {
    const r = resumoDasFaturas(cartao, compras, [], '2026-12-25');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ fatura: '2027-01', total: 50000, situacao: 'aberta', vencimento: '2027-01-10', mesDaDespesa: '2027-01' });
    const fechada = resumoDasFaturas(cartao, compras, [], '2027-01-05');
    expect(fechada.find((f) => f.fatura === '2027-01')?.situacao).toBe('fechada');
    expect(fechada.map((f) => f.fatura)).toContain('2027-02'); // fatura atual em aberto
    const paga = resumoDasFaturas(cartao, compras, [pagar('2026-12-28')], '2026-12-28');
    expect(paga.find((f) => f.fatura === '2027-01')).toMatchObject({ situacao: 'paga', mesDaDespesa: '2026-12' });
  });
});
