import { montarAvisos } from './avisos';
import { custoDoCredito, detectarAssinaturas, gastosPorMes, maioresGastos, recorrenciaDaSugestao } from './gastos';
import { realizadoPorCategoria } from './planejamento';
import { Cartao, Categoria, ContaCorrente, Lancamento, PagamentoFatura, Recorrencia } from './tipos';

const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta', ativa: true, saldoInicial: 0, dataSaldo: '2026-01-01' };
const cartao: Cartao = { id: 'c1', tipo: 'cartao', nome: 'Visa', ativa: true, diaFechamento: 29, diaVencimento: 4, faturaInicial: 0, faturaInicialMes: null };
const contas = [cc, cartao];
const cat = (id: string, nome: string): Categoria => ({ id, nome, tipo: 'saida', ordem: 1, ativa: true });
const categorias = [cat('ali', 'Alimentação'), cat('ass', 'Assinaturas'), cat('out', 'Outras saídas')];
let n = 0;
const s = (data: string, valor: number, descricao: string, x: Partial<Lancamento> = {}): Lancamento => ({ id: `g${++n}`, tipo: 'saida', data, valor, descricao, contaId: 'cc', ...x });
const pagamentos: PagamentoFatura[] = [{ id: 'c1_2026-12', cartaoId: 'c1', fatura: '2026-12', contaId: 'cc', data: '2026-11-30', valor: 1 }];
const lancamentos = [
  s('2026-10-10', 10000, 'Mercado 1', { categoriaId: 'ali' }),
  s('2026-11-10', 20000, 'MERCADO 2', { categoriaId: 'ali' }),
  s('2026-11-20', 5000, 'MP*MP', { categoriaId: 'out', contaId: 'c1', fatura: '2026-12' }),
  s('2026-11-29', 800, 'IOF do rotativo', { contaId: 'c1', fatura: '2026-12' }),
  s('2026-12-05', 3000, 'Multa recissão', { categoriaId: 'out' }),
  { id: 'e', tipo: 'entrada' as const, data: '2026-12-01', valor: 99999, contaId: 'cc' },
];
const base = { hoje: '2026-12-30', categorias, contas, lancamentos, pagamentos };

describe('para onde foi', () => {
  it('por categoria e mês, com o cartão no mês do pagamento e sem os meses vazios do começo', () => {
    const g = gastosPorMes({ ...base, quantos: 6 });
    expect(g.meses).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(g.linhas.map((l) => [l.nome, l.valores])).toEqual([
      ['Alimentação', [10000, 20000, 0]],
      ['Outras saídas', [0, 5000, 3000]],
      ['Sem categoria', [0, 800, 0]],
    ]);
    expect([g.totais, g.media]).toEqual([[10000, 25800, 3000], 17900]);
    expect(gastosPorMes({ ...base, lancamentos: [], quantos: 3 }).meses).toEqual([]);
    // entrada sem categoria é entrada, não gasto
    expect(realizadoPorCategoria('2026-12', categorias, contas, lancamentos, pagamentos).map((l) => [l.nome, l.tipo, l.realizado])).toEqual([
      ['Outras saídas', 'saida', 3000],
      ['Sem categoria', 'entrada', 99999],
    ]);
  });
  it('maiores gastos: junta a mesma descrição e filtra', () => {
    const meses = ['2026-10', '2026-11', '2026-12'];
    expect(maioresGastos({ ...base, meses })[0]).toMatchObject({ vezes: 2, total: 30000 });
    expect(maioresGastos({ ...base, meses, categoriaId: '' }).map((x) => x.descricao)).toEqual(['IOF do rotativo']);
    expect(maioresGastos({ ...base, meses: ['2026-12'] }).map((x) => x.total)).toEqual([3000]);
  });
  it('custo do crédito: encargos e Pix no crédito; multa de contrato não é juro', () => {
    expect(custoDoCredito({ ...base, meses: ['2026-11', '2026-12'] })).toEqual([
      { mes: '2026-11', encargos: 800, pixNoCredito: 5000 },
      { mes: '2026-12', encargos: 0, pixNoCredito: 0 },
    ]);
    const naConta = [s('2026-12-01', 5000, 'MP*MP')];
    expect(custoDoCredito({ ...base, lancamentos: naConta, meses: ['2026-12'] })[0].pixNoCredito).toBe(0);
  });
});

describe('assinaturas', () => {
  const det = (l: Lancamento[], recorrencias: Recorrencia[] = []) => detectarAssinaturas({ ...base, lancamentos: l, recorrencias });
  const wellhub = s('2026-11-30', 12820, 'Wellhub', { contaId: 'c1', fatura: '2027-01' });
  it('serviço conhecido ou categoria Assinaturas, cobrado há pouco', () => {
    const l = [wellhub, s('2026-12-15', 2399, 'Pagamento Loja X', { categoriaId: 'ass' }), s('2026-10-09', 2090, 'NETFLIX'), s('2026-12-10', 9000, 'Padaria')];
    expect(det(l).map((x) => [x.descricao, x.valor, x.dia, x.ultima])).toEqual([
      ['Wellhub', 12820, 30, '2026-11-30'],
      ['Pagamento Loja X', 2399, 15, '2026-12-15'],
    ]);
    expect(recorrenciaDaSugestao(det(l)[0])).toMatchObject({ descricao: 'Wellhub', dia: 30, inicio: '2026-12', contaId: 'c1' });
  });
  it('o que se repete há 3 meses entra; o já cadastrado (até com outro nome) e parcela, não', () => {
    const aluguel = ['2026-10-05', '2026-11-05', '2026-12-05'].map((d) => s(d, 90000, 'Aluguel sala', { categoriaId: 'out' }));
    expect(det(aluguel)).toMatchObject([{ descricao: 'Aluguel sala', ultima: '2026-12-05', meses: ['2026-10', '2026-11', '2026-12'] }]);
    // mais de uma vez no mesmo mês é hábito, não mensalidade
    expect(det([...aluguel, s('2026-11-20', 90000, 'Aluguel sala', { categoriaId: 'out' })])).toEqual([]);
    const rec: Recorrencia = { id: 'r', descricao: 'Sala', tipo: 'saida', valor: 90000, contaId: 'cc', categoriaId: 'out', dia: 5, inicio: '2027-01', fim: null, ultimoMesGerado: null, ativa: true };
    expect(det(aluguel, [rec])).toEqual([]);
    expect(det([{ ...wellhub, totalParcelas: 3, parcela: 1 }])).toEqual([]);
  });
});

describe('avisos de gastos', () => {
  const avisos = (x: object) =>
    montarAvisos({
      hoje: '2026-12-30', faturas: [], diferencas: [], limites: [], contasNegativas: [], metas: [], configurado: false, diasDesdeCopia: 0,
      previsao: { meses: [], eventos: [], primeiroNegativo: null, seguroParaGastar: { valor: 0, ate: '2026-12-31', temEntrada: false } }, ...x,
    }).map((a) => a.texto.replace(/\s/g, ' '));
  it('assinaturas fora da previsão e custo do crédito no mês', () => {
    expect(avisos({ assinaturas: { quantas: 2, total: 26570 }, credito: { mes: '2026-12', encargos: 800, pixNoCredito: 5000 } })).toEqual([
      'Este mês: R$ 8,00 em juros e taxas do cartão e R$ 50,00 em Pix no crédito. Os dois encarecem suas compras.',
      '2 cobranças mensais (R$ 265,70) não estão na previsão.',
    ]);
    expect(avisos({ assinaturas: { quantas: 0, total: 0 }, credito: { mes: '2026-12', encargos: 0, pixNoCredito: 0 } })).toEqual([]);
  });
});
