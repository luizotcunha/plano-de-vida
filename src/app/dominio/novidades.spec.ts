import { desafio52Semanas, financiarOuJuntar, parcelaPrice, simularDividas } from './calculadoras';
import { descricoesFrequentes, sugerirCategoria } from './categorias-sugeridas';
import { ajusteDaFatura, lancamentoDeAjuste } from './conferencia';
import { idTransacao, lancamentoImportado, lerCsv, lerExtrato, lerOfx, prepararImportacao } from './importacao';
import { agendaDeLembretes, idNumerico } from './lembretes';
import { preverSaldo } from './previsao';
import { dataDaOcorrencia, detectarRecorrentes, ocorrenciasAGerar, previstasNoMes, proximaOcorrencia, totalMensalRecorrencias } from './recorrencias';
import { saldoDaConta } from './saldo';
import { Cartao, Categoria, ContaCorrente, Lancamento, PagamentoFatura, Recorrencia, RegraCategoria } from './tipos';

const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta corrente', ativa: true, saldoInicial: 100000, dataSaldo: '2026-01-01' };
const cartao: Cartao = { id: 'c1', tipo: 'cartao', nome: 'Cartão', ativa: true, diaFechamento: 3, diaVencimento: 10, faturaInicial: 0, faturaInicialMes: null };
const contas = [cc, cartao];
let n = 0;
const lanc = (x: Partial<Lancamento> & Pick<Lancamento, 'tipo' | 'data' | 'valor'>): Lancamento => ({ id: `l${++n}`, contaId: 'cc', ...x });
const rec = (x: Partial<Recorrencia>): Recorrencia => ({
  id: 'r1', descricao: 'Aluguel', tipo: 'saida', valor: 150000, contaId: 'cc', categoriaId: 'mor', dia: 5,
  inicio: '2026-10', fim: null, ultimoMesGerado: null, ativa: true, ...x,
});

describe('categoria sugerida', () => {
  const regras: RegraCategoria[] = [
    { id: 'a', contem: 'uber', categoriaId: 'transp', tipo: 'saida' },
    { id: 'b', contem: 'uber eats', categoriaId: 'alim', tipo: 'saida' },
  ];
  const hist = [
    lanc({ tipo: 'saida', data: '2026-11-01', valor: 1, descricao: 'Padaria Pão Quente 123', categoriaId: 'alim' }),
    lanc({ tipo: 'saida', data: '2026-11-02', valor: 1, descricao: 'padaria pao quente', categoriaId: 'alim' }),
    lanc({ tipo: 'saida', data: '2026-11-03', valor: 1, descricao: 'Padaria Pão Quente', categoriaId: 'lazer' }),
  ];
  it('regra: o texto mais longo vence; sem acento e maiúsculas', () => {
    expect(sugerirCategoria('UBER *TRIP', 'saida', regras, [])).toEqual({ categoriaId: 'transp', origem: 'regra' });
    expect(sugerirCategoria('Uber Eats pedido', 'saida', regras, [])).toEqual({ categoriaId: 'alim', origem: 'regra' });
    expect(sugerirCategoria('uber', 'entrada', regras, [])).toBeNull();
  });
  it('histórico: categoria mais usada para a mesma descrição (ignora números)', () => {
    expect(sugerirCategoria('PADARIA PÃO QUENTE 99', 'saida', [], hist)).toEqual({ categoriaId: 'alim', origem: 'historico' });
    expect(sugerirCategoria('Mercado', 'saida', [], hist)).toBeNull();
  });
  it('descrições frequentes para completar', () => {
    expect(descricoesFrequentes(hist)[0]).toMatch(/Padaria/i);
  });
});

describe('recorrências com dia útil', () => {
  it('dia útil anterior / próximo / manter', () => {
    // 05/12/2026 é sábado
    expect(dataDaOcorrencia({ dia: 5, diaUtil: 'anterior' }, '2026-12')).toBe('2026-12-04');
    expect(dataDaOcorrencia({ dia: 5, diaUtil: 'proximo' }, '2026-12')).toBe('2026-12-07');
    expect(dataDaOcorrencia({ dia: 5, diaUtil: null }, '2026-12')).toBe('2026-12-05');
    // dia 31 em fevereiro vira 28 (sábado em 2026) -> sexta 27
    expect(dataDaOcorrencia({ dia: 31, diaUtil: 'anterior' }, '2026-02')).toBe('2026-02-27');
  });

  it('gera o lançamento na data ajustada; a do mês que vem entra se já chegou', () => {
    // 01/01/2027 é feriado (sexta): com "anterior", a de janeiro cai em 31/12/2026
    const r = rec({ dia: 1, diaUtil: 'anterior', inicio: '2026-12', ultimoMesGerado: '2026-12' });
    const antes = ocorrenciasAGerar({ recorrencias: [r], hoje: '2026-12-30', idsExistentes: new Set(), contas, pagamentos: [] });
    expect(antes.lancamentos).toEqual([]);
    const { lancamentos, ultimoGerado } = ocorrenciasAGerar({ recorrencias: [r], hoje: '2026-12-31', idsExistentes: new Set(), contas, pagamentos: [] });
    expect(lancamentos.map((l) => [l.id, l.data])).toEqual([['r1_2027-01', '2026-12-31']]);
    expect(ultimoGerado.get('r1')).toBe('2027-01');
    // no mês seguinte não duplica
    const depois = ocorrenciasAGerar({ recorrencias: [{ ...r, ultimoMesGerado: '2027-01' }], hoje: '2027-01-15', idsExistentes: new Set(['r1_2027-01']), contas, pagamentos: [] });
    expect(depois.lancamentos).toEqual([]);
  });

  it('previstas no mês: pela data ajustada, sem as já criadas (ajustadas ou puladas)', () => {
    const salario = rec({ id: 'sal', tipo: 'entrada', descricao: 'Salário', dia: 1, diaUtil: 'anterior', inicio: '2026-10', valor: 500000 });
    const aluguel = rec({ id: 'alu', dia: 10, inicio: '2026-10' });
    // jan/2027: salário de jan cai em 31/12 (fica em dezembro); o de fev (01/02, segunda) fica em fevereiro
    const jan = previstasNoMes({ recorrencias: [salario, aluguel], mes: '2027-01', idsExistentes: new Set(), contas, pagamentos: [] });
    expect(jan.map((l) => [l.id, l.data])).toEqual([['alu_2027-01', '2027-01-10']]);
    const dez = previstasNoMes({ recorrencias: [salario], mes: '2026-12', idsExistentes: new Set(['sal_2026-12']), contas, pagamentos: [] });
    expect(dez.map((l) => [l.id, l.data])).toEqual([['sal_2027-01', '2026-12-31']]);
    const pulado = previstasNoMes({ recorrencias: [aluguel], mes: '2027-01', idsExistentes: new Set(['alu_2027-01']), contas, pagamentos: [] });
    expect(pulado).toEqual([]);
  });

  it('próxima ocorrência', () => {
    const r = rec({ dia: 5, diaUtil: 'anterior', inicio: '2026-01' });
    expect(proximaOcorrencia(r, '2026-12-01')).toBe('2026-12-04');
    expect(proximaOcorrencia(r, '2026-12-05')).toBe('2027-01-05');
    expect(proximaOcorrencia({ ...r, fim: '2026-11' }, '2026-12-01')).toBeNull();
  });
});

describe('recorrências', () => {
  it('gera do início até o mês atual, com ID fixo, sem duplicar', () => {
    const r = rec({});
    const { lancamentos, ultimoGerado } = ocorrenciasAGerar({ recorrencias: [r], hoje: '2026-12-25', idsExistentes: new Set(['r1_2026-11']), contas, pagamentos: [] });
    expect(lancamentos.map((l) => [l.id, l.data, l.criadoEm])).toEqual([
      ['r1_2026-10', '2026-10-05', '2026-10-05T00:00:00.000Z'],
      ['r1_2026-12', '2026-12-05', '2026-12-05T00:00:00.000Z'],
    ]);
    expect(lancamentos[0]).toMatchObject({ recorrenciaId: 'r1', categoriaId: 'mor', fatura: null });
    expect(ultimoGerado.get('r1')).toBe('2026-12');
  });
  it('continua depois do último gerado, respeita o fim e o dia 31', () => {
    const r = rec({ ultimoMesGerado: '2026-12', dia: 31, fim: '2027-02' });
    const { lancamentos } = ocorrenciasAGerar({ recorrencias: [r], hoje: '2027-04-01', idsExistentes: new Set(), contas, pagamentos: [] });
    expect(lancamentos.map((l) => l.data)).toEqual(['2027-01-31', '2027-02-28']);
  });
  it('no cartão sugere a fatura', () => {
    const r = rec({ contaId: 'c1', dia: 20, inicio: '2026-12' });
    const { lancamentos } = ocorrenciasAGerar({ recorrencias: [r], hoje: '2026-12-25', idsExistentes: new Set(), contas, pagamentos: [] });
    expect(lancamentos[0].fatura).toBe('2027-01');
  });
  it('inativa ou na lixeira não gera', () => {
    expect(ocorrenciasAGerar({ recorrencias: [rec({ ativa: false }), rec({ id: 'x', excluidoEm: 'z' })], hoje: '2026-12-25', idsExistentes: new Set(), contas, pagamentos: [] }).lancamentos).toEqual([]);
  });
  it('total mensal por tipo', () => {
    expect(totalMensalRecorrencias([rec({}), rec({ id: 'r2', tipo: 'entrada', valor: 500000 })], '2026-12')).toEqual({ entrada: 500000, saida: 150000, aporte: 0 });
  });
  it('detecta saídas repetidas todo mês (±10%), ignora parcelas e já recorrentes', () => {
    const l = [
      lanc({ tipo: 'saida', data: '2026-10-12', valor: 3990, descricao: 'NETFLIX.COM 10/26', contaId: 'c1' }),
      lanc({ tipo: 'saida', data: '2026-11-12', valor: 3990, descricao: 'NETFLIX.COM 11/26', contaId: 'c1' }),
      lanc({ tipo: 'saida', data: '2026-12-12', valor: 4190, descricao: 'NETFLIX.COM 12/26', contaId: 'c1' }),
      lanc({ tipo: 'saida', data: '2026-11-01', valor: 100, descricao: 'Padaria' }),
      lanc({ tipo: 'saida', data: '2026-12-01', valor: 100, descricao: 'Padaria' }),
      lanc({ tipo: 'saida', data: '2026-10-05', valor: 150000, descricao: 'Aluguel' }),
      lanc({ tipo: 'saida', data: '2026-11-05', valor: 150000, descricao: 'Aluguel' }),
      lanc({ tipo: 'saida', data: '2026-12-05', valor: 150000, descricao: 'Aluguel' }),
    ];
    const s = detectarRecorrentes(l, [rec({})], '2026-12-25');
    expect(s.map((x) => [x.descricao, x.valor, x.dia, x.meses.length])).toEqual([['NETFLIX.COM 12/26', 4190, 12, 3]]);
  });
});

describe('conferência de saldo (ajuste)', () => {
  it('cria ajuste com a diferença e o saldo passa a bater', () => {
    const lancs = [lanc({ tipo: 'saida', data: '2026-12-10', valor: 20000 })];
    const saldo = saldoDaConta(cc, lancs, [], '2026-12-25');
    expect(saldo).toBe(80000);
    const ajuste = lancamentoDeAjuste('cc', saldo, 79150, '2026-12-25')!;
    expect(ajuste).toMatchObject({ tipo: 'ajuste', valor: -850 });
    expect(saldoDaConta(cc, [...lancs, { ...ajuste, id: 'aj' }], [], '2026-12-25')).toBe(79150);
    expect(lancamentoDeAjuste('cc', 100, 100, '2026-12-25')).toBeNull();
  });
});

describe('ajuste do valor da fatura', () => {
  const ajustar = (app: number, certo: number, l: Lancamento[] = []) => ajusteDaFatura('cartao', '2027-01', app, certo, l, '2026-12-25');
  const existente = (valor: number) =>
    ({ id: 'aj', tipo: 'saida', data: '2026-12-25', valor, contaId: 'cartao', fatura: '2027-01', descricao: 'Ajuste da fatura', excluidoEm: null }) as Lancamento;

  it('cria a diferença, para mais ou para menos', () => {
    expect(ajustar(10000, 12550)).toMatchObject({ tipo: 'criar', dados: { tipo: 'saida', valor: 2550, fatura: '2027-01' } });
    expect(ajustar(10000, 9000)).toMatchObject({ tipo: 'criar', dados: { valor: -1000 } });
    expect(ajustar(10000, 10000)).toBeNull();
  });
  it('ajustar de novo muda o mesmo item, e ele some quando a diferença zera', () => {
    expect(ajustar(12550, 13000, [existente(2550)])).toEqual({ tipo: 'atualizar', id: 'aj', valor: 3000 });
    expect(ajustar(12550, 10000, [existente(2550)])).toEqual({ tipo: 'excluir', id: 'aj' });
    expect(ajustar(10000, 12000, [{ ...existente(2550), fatura: '2027-02' }])).toMatchObject({ tipo: 'criar' });
  });
});

describe('previsão de saldo', () => {
  const cats: Categoria[] = [
    { id: 'sal', nome: 'Salário', tipo: 'entrada', ordem: 1, ativa: true },
    { id: 'ali', nome: 'Alimentação', tipo: 'saida', ordem: 2, ativa: true },
  ];
  const base = {
    hoje: '2026-12-20',
    meses: 3,
    saldoAtual: 100000,
    contas,
    pagamentos: [] as PagamentoFatura[],
    categorias: cats,
  };
  it('lançamentos futuros, recorrências virtuais e fatura no vencimento', () => {
    const lancamentos = [
      lanc({ tipo: 'saida', data: '2026-12-28', valor: 10000, descricao: 'Luz' }),
      lanc({ tipo: 'saida', data: '2026-12-15', valor: 30000, contaId: 'c1', fatura: '2027-01' }),
      lanc({ tipo: 'saida', data: '2026-12-15', valor: 99999, descricao: 'passado não conta' }),
    ];
    const recorrencias = [rec({ tipo: 'entrada', valor: 500000, dia: 5, inicio: '2026-01', categoriaId: 'sal', id: 'sal' })];
    const r = preverSaldo({ ...base, lancamentos, recorrencias });
    expect(r.meses.map((m) => [m.mes, m.entradas, m.saidas, m.saldoFim])).toEqual([
      ['2026-12', 0, 10000, 90000],
      ['2027-01', 500000, 30000, 560000],
      ['2027-02', 500000, 0, 1060000],
    ]);
    // seguro para gastar até o salário de 05/01: saldo - luz - fatura? (fatura vence 10/01, depois do salário)
    expect(r.seguroParaGastar).toEqual({ valor: 90000, ate: '2027-01-05', temEntrada: true });
  });
  it('recorrência já gerada não conta duas vezes', () => {
    const recorrencias = [rec({ dia: 28, inicio: '2026-12' })];
    const gerada = lanc({ id: 'r1_2026-12', tipo: 'saida', data: '2026-12-28', valor: 150000, recorrenciaId: 'r1' });
    const r = preverSaldo({ ...base, meses: 1, lancamentos: [gerada], recorrencias });
    expect(r.meses[0].saidas).toBe(150000);
  });
});

describe('importação de extrato', () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210120000[-3:BRT]<TRNAMT>-45.90<FITID>abc123<MEMO>COMPRA PADARIA
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261205<TRNAMT>5000,00<FITID>sal-12<NAME>SALARIO EMPRESA
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  it('lê OFX (SGML) com data, valor com ponto ou vírgula e FITID', () => {
    const e = lerOfx(ofx);
    expect(e.cartao).toBe(false);
    expect(e.transacoes).toEqual([
      { id: 'x:abc123', data: '2026-12-10', valor: -4590, descricao: 'COMPRA PADARIA' },
      { id: 'x:sal-12', data: '2026-12-05', valor: 500000, descricao: 'SALARIO EMPRESA' },
    ]);
    expect(lerExtrato(ofx).formato).toBe('ofx');
  });
  it('detecta OFX de cartão', () => {
    expect(lerOfx('<OFX><CREDITCARDMSGSRSV1><CCSTMTRS></CCSTMTRS></CREDITCARDMSGSRSV1></OFX>').cartao).toBe(true);
  });
  it('lê CSV com ; e vírgula decimal, aspas e repetidos no mesmo arquivo', () => {
    const csv = 'Data;Histórico;Valor\n10/12/2026;"Café; Centro";-5,50\n10/12/2026;"Café; Centro";-5,50\n11/12/2026;PIX recebido;1.234,56\n';
    const e = lerCsv(csv);
    expect(e.transacoes.map((t) => [t.data, t.descricao, t.valor])).toEqual([
      ['2026-12-10', 'Café; Centro', -550],
      ['2026-12-10', 'Café; Centro', -550],
      ['2026-12-11', 'PIX recebido', 123456],
    ]);
    expect(e.transacoes[0].id).not.toBe(e.transacoes[1].id);
  });
  it('lê CSV no formato date,title,amount (fatura) com ponto decimal', () => {
    const e = lerCsv('date,title,amount\n2026-12-01,Mercado Livre - Parcela 1/3,120.00\n2026-12-03,Estorno loja,-20.00\n');
    expect(e.transacoes.map((t) => t.valor)).toEqual([12000, -2000]);
  });
  it('CSV sem colunas reconhecidas dá erro claro', () => {
    expect(() => lerCsv('a;b\n1;2\n')).toThrow(/colunas/);
  });
  it('ID curto e estável', () => {
    expect(idTransacao('abc')).toBe('x:abc');
    expect(idTransacao('2026-12-10|-550|cafe centro')).toMatch(/^h:[0-9a-z]+$/);
    expect(idTransacao('x'.repeat(300)).length).toBeLessThanOrEqual(100);
  });

  describe('preparar', () => {
    const extrato = lerOfx(ofx);
    const regras: RegraCategoria[] = [{ id: 'r', contem: 'padaria', categoriaId: 'ali', tipo: 'saida' }];
    it('novo com categoria sugerida; duplicado; conciliar com lançamento manual', () => {
      const lancamentos = [
        lanc({ tipo: 'entrada', data: '2026-12-06', valor: 500000, descricao: 'Salário', categoriaId: 'sal' }),
      ];
      const linhas = prepararImportacao({ extrato, conta: cc, lancamentos, pagamentos: [], regras, inverterSinais: false, fatura: null });
      expect(linhas.map((l) => [l.acao, l.tipo, l.valor, l.categoriaId])).toEqual([
        ['novo', 'saida', 4590, 'ali'],
        ['conciliar', 'entrada', 500000, 'sal'],
      ]);
      const novo = lancamentoImportado(linhas[0], 'cc');
      const jaImportado = [...lancamentos, { ...novo, id: 'imp' }];
      const de_novo = prepararImportacao({ extrato, conta: cc, lancamentos: jaImportado, pagamentos: [], regras, inverterSinais: false, fatura: null });
      expect(de_novo[0].acao).toBe('duplicado');
    });
    it('cartão: compra vira saída, crédito vira estorno, pagamento é ignorado', () => {
      const e = lerCsv('date,title,amount\n2026-12-01,Loja,-120.00\n2026-12-02,Estorno loja,20.00\n2026-12-05,Pagamento recebido,500.00\n');
      const linhas = prepararImportacao({ extrato: e, conta: cartao, lancamentos: [], pagamentos: [], regras: [], inverterSinais: false, fatura: '2027-01' });
      expect(linhas.map((l) => [l.acao, l.tipo, l.valor, l.fatura])).toEqual([
        ['novo', 'saida', 12000, '2027-01'],
        ['novo', 'saida', -2000, '2027-01'],
        ['ignorar', 'entrada', 50000, null],
      ]);
    });
    it('inverter sinais (banco que exporta compras como positivas)', () => {
      const e = lerCsv('date,title,amount\n2026-12-01,Loja,120.00\n');
      const [l] = prepararImportacao({ extrato: e, conta: cartao, lancamentos: [], pagamentos: [], regras: [], inverterSinais: true, fatura: null });
      expect([l.tipo, l.valor, l.fatura]).toEqual(['saida', 12000, '2026-12']);
    });
  });
});

describe('calculadoras', () => {
  const dividas = [
    { nome: 'Cartão', saldo: 500000, jurosMensal: 1200, parcelaMinima: 50000 },
    { nome: 'Empréstimo', saldo: 200000, jurosMensal: 300, parcelaMinima: 20000 },
  ];
  it('avalanche paga menos juros que bola de neve; ordem por estratégia', () => {
    const av = simularDividas(dividas, 30000, 'avalanche');
    const bn = simularDividas(dividas, 30000, 'bolaDeNeve');
    expect(av.quita && bn.quita).toBe(true);
    expect(av.ordem[0].nome).toBe('Cartão');
    expect(bn.ordem[0].nome).toBe('Empréstimo');
    expect(av.jurosTotal).toBeLessThan(bn.jurosTotal);
    expect(av.totalPago).toBe(700000 + av.jurosTotal);
  });
  it('parcela menor que os juros: não quita', () => {
    const r = simularDividas([{ nome: 'X', saldo: 1000000, jurosMensal: 1000, parcelaMinima: 5000 }], 0, 'avalanche');
    expect(r.quita).toBe(false);
    expect(r.meses).toBe(Infinity);
  });
  it('parcela Price e financiar x juntar', () => {
    expect(parcelaPrice(1000000, 100, 12)).toBe(88849); // R$ 10.000 a 1% a.m. em 12x
    expect(parcelaPrice(1200, 0, 12)).toBe(100);
    const r = financiarOuJuntar({ valorBem: 5000000, entrada: 1000000, jurosFinanciamento: 150, prazoMeses: 48, rendimentoMensal: 80 });
    expect(r.totalFinanciado).toBe(1000000 + r.parcela * 48);
    expect(r.jurosFinanciamento).toBeGreaterThan(0);
    expect(r.mesesJuntando).toBeLessThan(48);
    expect(r.rendimentoJuntando).toBeGreaterThan(0);
  });
  it('desafio 52 semanas: R$ 5 + R$ 5 por semana = R$ 6.890', () => {
    const d = desafio52Semanas({ inicio: '2027-01-04', valorInicial: 500, incremento: 500, invertido: false });
    expect(d.total).toBe(689000);
    expect(d.semanas[51]).toMatchObject({ semana: 52, valor: 26000, acumulado: 689000, data: '2027-12-27' });
    expect(desafio52Semanas({ inicio: '2027-01-04', valorInicial: 500, incremento: 500, invertido: true }).semanas[0].valor).toBe(26000);
  });
});

describe('lembretes de vencimento', () => {
  const lancamentos = [lanc({ tipo: 'saida', data: '2026-12-20', valor: 30000, contaId: 'c1', fatura: '2027-01' })];
  const base = { cartoes: [cartao], contas, lancamentos, pagamentos: [] as PagamentoFatura[], recorrencias: [rec({ dia: 5, inicio: '2026-12' })], hora: '09:00', incluirContasFixas: false };
  it('fatura em aberto: X dias antes e no dia, só no futuro', () => {
    const l = agendaDeLembretes({ ...base, agora: '2026-12-25T10:00', diasAntes: 3 });
    expect(l.map((x) => [x.quando, x.titulo])).toEqual([
      ['2027-01-07T09:00', 'Fatura Cartão vence em 3 dia(s)'],
      ['2027-01-10T09:00', 'Fatura Cartão vence hoje'],
      ['2027-01-11T09:00', 'Fatura Cartão venceu e está em aberto'],
    ]);
    expect(l[0].corpo).toContain('300,00');
  });
  it('fatura paga não lembra; contas fixas opcionais', () => {
    const pago: PagamentoFatura = { id: 'c1_2027-01', cartaoId: 'c1', fatura: '2027-01', contaId: 'cc', data: '2026-12-26', valor: 30000 };
    expect(agendaDeLembretes({ ...base, pagamentos: [pago], agora: '2026-12-25T10:00', diasAntes: 3 })).toEqual([]);
    const comFixas = agendaDeLembretes({ ...base, pagamentos: [pago], agora: '2026-12-25T10:00', diasAntes: 3, incluirContasFixas: true });
    expect(comFixas.map((x) => x.quando)).toEqual(['2027-01-05T09:00', '2027-02-05T09:00']);
  });
  it('IDs inteiros positivos e estáveis', () => {
    expect(idNumerico('a')).toBe(idNumerico('a'));
    expect(idNumerico('a')).toBeGreaterThan(0);
    expect(idNumerico('a')).toBeLessThan(2 ** 31);
  });
});
