import { lancamentoParcial } from './cartao';
import { parecidosComOutraCategoria, regraParaLembrar } from './categorias-sugeridas';
import { lerPdf } from './extrato-pdf';
import { conferirImportacao, gravacoesDaImportacao, idTransacao, lerOfx, LinhaImportacao, ParametrosImportacao, prepararImportacao } from './importacao';
import { repetidosEntreContaECartao } from './indicadores';
import { preverSaldo } from './previsao';
import { saldoDaConta } from './saldo';
import { Cartao, ContaCorrente, Lancamento, PagamentoFatura, RegraCategoria } from './tipos';

const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Mercado Pago', ativa: true, saldoInicial: 10000, dataSaldo: '2026-12-01' };
const cartao: Cartao = { id: 'c1', tipo: 'cartao', nome: 'Visa', ativa: true, diaFechamento: 29, diaVencimento: 4, faturaInicial: 0, faturaInicialMes: null };
let n = 0;
const lanc = (x: Partial<Lancamento> & Pick<Lancamento, 'tipo' | 'data' | 'valor'>): Lancamento => ({ id: `l${++n}`, contaId: 'cc', ...x });

const EXTRATO = `1/2
EXTRATO DE CONTA
Fulano de Tal
De 01-12-2026 al 31-12-2026
Periodo:
Saldo inicial: R$ 100,00
Entradas: R$ 5.000,01
Saidas: R$ -3.500,00
DETALHE DOS MOVIMENTOS
Data Descrição ID da operação Valor Saldo
01-12-2026 Rendimentos 1753944857573 R$ 0,01 R$ 100,01
15-12-2026
Transferência recebida
EMPRESA LTDA
194244255731 R$ 5.000,00 R$ 5.100,01
Saldo final: R$ 1.600,01
2/2
Data Descrição ID da operação Valor Saldo
Data Descrição ID da operação Valor Saldo
30-12-2026
Pagamento de fatura Cartão
de crédito
194244255732 R$ -500,00 R$ 4.600,01
Data de geração: 31-12-2026
Você tem alguma dúvida? Ligue para 0800 637 7246.
31-12-2026
Pix enviado Maria 194244255733 R$ -3.000,00 R$ 1.600,01`.split('\n');

const FATURA = `Emitida em: 30/12/2026
Total a pagar
R$ 253,10
Vence em
04/01/2027
Total da fatura de dezembro R$ 890,00
Vencimento: 04/01/2027
Detalhes de consumo
Movimentações na fatura
05/12 Pagamento da fatura de dezembro/2026 R$ 900,00
30/12 Juros do rotativo R$ 3,10
Cartão Visa [************1111]
Data Movimentações Valor em R$
17/12 PADARIA R$ 20,00
Vencimento: 04/01/2027
Cartão Visa [************1111]
02/01 LOJA Parcela 2 de 3 R$ 90,00
Total R$ 110,00
Cartão Visa [************2222]
20/12 MERCADO 24 R$ 170,00
21/12 MERCADO 24 -R$ 20,00
Total R$ 150,00
Parcele a fatura do seu Cartão
01/01 NADA R$ 9,99`.split('\n');

describe('PDF do Mercado Pago', () => {
  it('extrato: junta as linhas quebradas e confere com o saldo', () => {
    const e = lerPdf(EXTRATO);
    expect(e.transacoes).toEqual([
      { id: 'x:1753944857573', data: '2026-12-01', valor: 1, descricao: 'Rendimentos' },
      { id: 'x:194244255731', data: '2026-12-15', valor: 500000, descricao: 'Transferência recebida EMPRESA LTDA' },
      { id: 'x:194244255732', data: '2026-12-30', valor: -50000, descricao: 'Pagamento de fatura Cartão de crédito' },
      { id: 'x:194244255733', data: '2026-12-31', valor: -300000, descricao: 'Pix enviado Maria' },
    ]);
    expect([e.cartao, e.saldoInicial, e.saldoFinal, e.periodo]).toEqual([false, 10000, 160001, { inicio: '2026-12-01', fim: '2026-12-31' }]);
  });
  it('extrato que não fecha dá erro em vez de importar pela metade', () => {
    expect(() => lerPdf(EXTRATO.filter((l) => !l.startsWith('194244255731')))).toThrow(/inteiro/);
    expect(() => lerPdf(EXTRATO.map((l) => l.replace('R$ -3.000,00', 'R$ -300,00')))).toThrow(/inteiro/);
    expect(() => lerPdf(EXTRATO.map((l) => l.replace('Saldo final: R$ 1.600,01', 'Saldo final: R$ 9,00')))).toThrow(/inteiro/);
    expect(() => lerPdf(['Banco Qualquer', '01/12 Compra 10,00'])).toThrow(/Não reconheci/);
  });
  it('fatura: parcelas, estorno, juros, pagamento e o ano certo', () => {
    const e = lerPdf(FATURA);
    expect(e.transacoes.map((t) => [t.data, t.valor, t.descricao, t.parcela])).toEqual([
      ['2026-12-05', 90000, 'Pagamento da fatura de dezembro/2026', undefined],
      ['2026-12-30', -310, 'Juros do rotativo', undefined],
      ['2026-12-17', -2000, 'PADARIA', undefined],
      ['2027-01-02', -9000, 'LOJA', 2],
      ['2026-12-20', -17000, 'MERCADO 24', undefined],
      ['2026-12-21', 2000, 'MERCADO 24', undefined],
    ]);
    expect([e.cartao, e.fatura, e.totalFatura]).toEqual([true, '2027-01', 26310]);
    // total a pagar 253,10 + R$ 10,00 adiantados (900,00 pagos contra 890,00 da anterior)
    expect(new Set(e.transacoes.map((t) => t.id)).size).toBe(6);
    expect(() => lerPdf(FATURA.filter((l) => !l.includes('PADARIA')))).toThrow(/1111/);
  });
  it('OFX informa o saldo do banco', () => {
    const e = lerOfx('<OFX><STMTTRN><DTPOSTED>20261202<TRNAMT>-10.00<FITID>a<MEMO>X</STMTTRN><LEDGERBAL><BALAMT>90.00<DTASOF>20261205</LEDGERBAL></OFX>');
    expect([e.saldoFinal, e.periodo]).toEqual([9000, { inicio: '2026-12-02', fim: '2026-12-05' }]);
  });
});

describe('importar reconhecendo o que já está previsto', () => {
  const extrato = lerPdf(EXTRATO);
  const salario = lanc({ id: 'r1_2026-12', tipo: 'entrada', data: '2026-12-15', valor: 400000, descricao: 'Salário', categoriaId: 'sal', recorrenciaId: 'r1' });
  const pensao = lanc({ id: 'r2_2026-12', tipo: 'saida', data: '2026-12-31', valor: 300000, descricao: 'Pensão', categoriaId: 'pen', recorrenciaId: 'r2' });
  const compra = lanc({ tipo: 'saida', data: '2026-12-10', valor: 50000, contaId: 'c1', fatura: '2027-01', descricao: 'Mercado' });
  const regras: RegraCategoria[] = [{ id: 'a', contem: 'empresa ltda', categoriaId: 'sal', tipo: 'entrada' }];
  const base = { extrato, conta: cc, lancamentos: [salario, pensao, compra], pagamentos: [] as PagamentoFatura[], cartoes: [cartao], regras, inverterSinais: false, fatura: null };
  const todas = (p: ParametrosImportacao) => prepararImportacao(p).map((l) => ({ ...l, incluir: ['novo', 'conciliar', 'fatura'].includes(l.acao) }));
  const conferir = (linhas: (LinhaImportacao & { incluir: boolean })[], lancamentos: Lancamento[], pagamentos: PagamentoFatura[] = []) =>
    conferirImportacao({ extrato, conta: cc, linhas, lancamentos, pagamentos, cartoes: [cartao], fatura: null });

  it('salário com outro valor, pensão e fatura; o saldo fecha com o do banco', () => {
    const linhas = todas(base);
    expect(linhas.map((l) => [l.acao, l.existenteId, l.previsto?.valor])).toEqual([
      ['novo', null, undefined],
      ['conciliar', 'r1_2026-12', 400000],
      ['fatura', null, undefined],
      ['conciliar', 'r2_2026-12', undefined],
    ]);
    const g = gravacoesDaImportacao(linhas, cc, [cartao]);
    expect(g[1]).toEqual({ em: 'lancamentos', id: 'r1_2026-12', dados: { importadoId: 'x:194244255731', valor: 500000, data: '2026-12-15' } });
    expect(g[2]).toEqual({ em: 'pagamentosFatura', id: 'c1_2027-01', dados: { cartaoId: 'c1', fatura: '2027-01', contaId: 'cc', data: '2026-12-30', valor: 50000 } });
    expect(conferir(linhas, base.lancamentos)).toMatchObject({ quando: '2026-12-31', banco: 160001, app: 160001, diferenca: 0, soNoApp: [] });
  });
  it('"não é esse": vira lançamento novo e a recorrente continua', () => {
    const linhas = todas({ ...base, separadas: new Set(['x:194244255731']) });
    expect(linhas[1]).toMatchObject({ acao: 'novo', categoriaId: 'sal' });
    expect(conferir(linhas, base.lancamentos)).toMatchObject({ diferenca: 400000, soNoApp: [{ id: 'r1_2026-12' }] });
  });
  it('Pix pequeno para a mesma pessoa não vira a pensão', () => {
    const e = { ...extrato, transacoes: [{ id: 'a', data: '2026-12-28', valor: -10000, descricao: 'Pix Maria' }] };
    const r: RegraCategoria[] = [{ id: 'b', contem: 'maria', categoriaId: 'pen', tipo: 'saida' }];
    expect(todas({ ...base, extrato: e, regras: r })[0].acao).toBe('novo');
  });
  it('fatura já registrada é ignorada, também quando o banco dividiu o pagamento', () => {
    const pag: PagamentoFatura = { id: 'c1_2027-01', cartaoId: 'c1', fatura: '2027-01', contaId: 'cc', data: '2026-12-30', valor: 50000 };
    expect(todas({ ...base, pagamentos: [pag] })[2]).toMatchObject({ acao: 'ignorar', motivo: 'Pagamento da fatura já registrado' });
    const dividido = { ...extrato, transacoes: [49000, 1000].map((v, i) => ({ id: `d${i}`, data: '2026-12-30', valor: -v, descricao: 'Pagamento de fatura Cartão de crédito' })) };
    expect(todas({ ...base, extrato: dividido, pagamentos: [pag] }).map((l) => l.acao)).toEqual(['ignorar', 'ignorar']);
  });
  it('pago em partes: a primeira é parcial e a última fecha', () => {
    const partes = { ...extrato, transacoes: [30000, 20000].map((v, i) => ({ id: `d${i}`, data: '2026-12-30', valor: -v, descricao: 'Pagamento de fatura Cartão de crédito' })) };
    const g = gravacoesDaImportacao(todas({ ...base, extrato: partes }), cc, [cartao]);
    expect(g.map((x) => [x.em, x.dados.valor])).toEqual([['lancamentos', 30000], ['pagamentosFatura', 20000]]);
    expect(g[0].dados).toMatchObject({ tipo: 'transferencia', contaId: 'cc', contaDestinoId: 'c1', fatura: '2027-01', importadoId: 'd0' });
  });
  it('ajuste de saldo que o extrato explica é apontado; diferença de antes também', () => {
    const ajuste = lanc({ tipo: 'ajuste', data: '2026-12-20', valor: 100000 });
    expect(conferir(todas(base), [...base.lancamentos, ajuste])).toMatchObject({ diferenca: 100000, ajusteSobrando: { id: ajuste.id } });
    const antes = { ...cc, saldoInicial: 14554, dataSaldo: '2026-11-25' };
    expect(conferirImportacao({ extrato, conta: antes, linhas: todas({ ...base, conta: antes }), lancamentos: base.lancamentos, pagamentos: [], cartoes: [cartao], fatura: null }))
      .toMatchObject({ diferenca: 4554, deAntes: 4554, ajusteSobrando: null });
  });
  it('extrato de antes do saldo inicial não muda o saldo: não confere', () => {
    const c = { ...cc, dataSaldo: '2027-01-01' };
    expect(conferirImportacao({ extrato, conta: c, linhas: [], lancamentos: [], pagamentos: [], cartoes: [], fatura: null })).toBeNull();
  });
  it('fatura em PDF: a outra parcela da mesma compra não serve; mesmo gasto na conta é avisado', () => {
    const e = lerPdf(FATURA);
    const outra = lanc({ tipo: 'saida', data: '2027-01-02', valor: 9000, contaId: 'c1', fatura: '2027-02', descricao: 'Loja' });
    const pix = lanc({ tipo: 'saida', data: '2026-12-17', valor: 2000, descricao: 'Pix padaria' });
    const p = { ...base, extrato: e, conta: cartao, fatura: '2027-01', lancamentos: [outra, pix] };
    const linhas = todas(p);
    expect(linhas.map((l) => l.acao)).toEqual(['ignorar', 'novo', 'novo', 'novo', 'novo', 'novo']);
    expect(linhas[2].alerta).toMatch(/Pix padaria/);
    expect(linhas[3].alerta).toBeUndefined();
    expect(conferirImportacao({ ...p, linhas, fatura: '2027-01' })).toMatchObject({ tipo: 'fatura', banco: 26310, app: 26310, diferenca: 0 });
    // fatura já paga: as compras novas começam desmarcadas
    const pag: PagamentoFatura = { id: 'c1_2027-01', cartaoId: 'c1', fatura: '2027-01', contaId: 'cc', data: '2026-12-30', valor: 1 };
    expect(prepararImportacao({ ...p, pagamentos: [pag] })[2].desmarcada).toBe(true);
  });
});

describe('pagamento parcial, repetidos e categorias', () => {
  const compra = lanc({ tipo: 'saida', data: '2026-12-10', valor: 50000, contaId: 'c1', fatura: '2027-01' });
  const parte = lanc({ ...lancamentoParcial({ cartao, fatura: '2027-01', contaId: 'cc', data: '2026-12-20', valor: 8000 }) });
  it('sai da conta e abate da fatura na previsão', () => {
    expect(saldoDaConta(cc, [compra, parte], [], '2026-12-31')).toBe(2000);
    const p = (hoje: string, saldoAtual: number) =>
      preverSaldo({ hoje, meses: 2, saldoAtual, contas: [cc, cartao], lancamentos: [compra, parte], pagamentos: [], recorrencias: [], categorias: [] }).eventos.map((e) => [e.data, e.valor]);
    expect(p('2026-12-31', 2000)).toEqual([['2027-01-04', -42000]]);
    expect(p('2026-12-15', 10000)).toEqual([['2026-12-20', -8000], ['2027-01-04', -42000]]);
  });
  it('mesmo gasto na conta e no cartão: só no mesmo dia, a partir de R$ 10 e se não vieram os dois do banco', () => {
    const a = lanc({ tipo: 'saida', data: '2026-12-27', valor: 10000, importadoId: 'x:1' });
    const b = lanc({ tipo: 'saida', data: '2026-12-27', valor: 10000, contaId: 'c1', fatura: '2027-01' });
    const pares = (x: Lancamento[]) => repetidosEntreContaECartao(x, [cc, cartao], '2026-12-30').length;
    expect(pares([a, b])).toBe(1);
    expect(pares([a, { ...b, importadoId: 'x:2' }])).toBe(0);
    expect(pares([a, { ...b, data: '2026-12-26' }])).toBe(0);
    expect(pares([{ ...a, valor: 900 }, { ...b, valor: 900 }])).toBe(0);
  });
  it('lembrar a categoria: parecidos e regra (nova ou a que já existe)', () => {
    const a = lanc({ tipo: 'saida', data: '2026-12-01', valor: 1, descricao: 'Gallo Man 12', categoriaId: 'ali' });
    const b = lanc({ tipo: 'saida', data: '2026-12-02', valor: 1, descricao: 'GALLO MAN 99', categoriaId: 'ali' });
    expect(parecidosComOutraCategoria(a, 'out', [a, b]).map((x) => x.id)).toEqual([b.id]);
    expect(regraParaLembrar('Gallo Man', 'saida', 'out', [])).toEqual({ id: null, dados: { contem: 'gallo man', tipo: 'saida', categoriaId: 'out' } });
    expect(regraParaLembrar('GALLO MAN', 'saida', 'out', [{ id: 'r', contem: 'Gallo man', categoriaId: 'ali', tipo: 'saida' }])?.id).toBe('r');
    expect(idTransacao('194244255731')).toBe('x:194244255731');
  });
});
