import { montarAvisos, ParametrosAvisos } from './avisos';
import { resumoDasFaturas } from './cartao';
import { agendaDeLembretes } from './lembretes';
import { situacaoDaMeta } from './metas';
import { contasQueFicamNegativas, preverSaldo } from './previsao';
import { Cartao, ContaCorrente, Lancamento, PagamentoFatura } from './tipos';

const conta = (id: string, saldoInicial = 0): ContaCorrente => ({ id, tipo: 'conta', nome: `Conta ${id}`, ativa: true, saldoInicial, dataSaldo: '2026-01-01' });
const cartao: Cartao = { id: 'c1', tipo: 'cartao', nome: 'Cartão', ativa: true, diaFechamento: 3, diaVencimento: 10, faturaInicial: 0, faturaInicialMes: null };
let n = 0;
const lanc = (x: Partial<Lancamento> & Pick<Lancamento, 'tipo' | 'data' | 'valor'>): Lancamento => ({ id: `l${++n}`, contaId: 'a', ...x });
const compra = lanc({ tipo: 'saida', data: '2026-12-20', valor: 30000, contaId: 'c1', fatura: '2027-01' });

const prever = (hoje: string, saldoAtual: number, lancamentos: Lancamento[], contas = [conta('a'), cartao] as (ContaCorrente | Cartao)[], pagamentos: PagamentoFatura[] = []) =>
  preverSaldo({ hoje, meses: 12, saldoAtual, contas, lancamentos, pagamentos, recorrencias: [], categorias: [] });
const avisos = (x: Partial<ParametrosAvisos> = {}) => {
  const hoje = x.hoje ?? '2026-12-25';
  return montarAvisos({
    hoje, faturas: [], diferencas: [], limites: [], previsao: prever(hoje, 100000, []), contasNegativas: [], metas: [], configurado: true, diasDesdeCopia: 0, ...x,
  });
};
const faturasEm = (hoje: string) => resumoDasFaturas(cartao, [compra], [], hoje).map((f) => ({ cartao, ...f }));

describe('avisos de fatura', () => {
  const em = (hoje: string) => avisos({ hoje, faturas: faturasEm(hoje) }).map((a) => [a.id, a.nivel]);
  it('longe: nada; fechada: conferir; até 5 dias: atenção; no dia e vencida: grave', () => {
    expect(em('2026-12-25')).toEqual([]);
    expect(em('2027-01-04')).toEqual([['fechou-c1-2027-01', 'info']]);
    expect(em('2027-01-05')).toEqual([['fatura-c1-2027-01', 'atencao']]);
    expect(em('2027-01-10')).toEqual([['fatura-c1-2027-01', 'grave']]);
    expect(em('2027-01-11')).toEqual([['vencida-c1-2027-01', 'grave']]);
    expect(em('2027-03-01')).toEqual([['vencida-c1-2027-01', 'grave']]);
  });
  it('vencida não pode ser adiada e diz há quantos dias', () => {
    const [a] = avisos({ hoje: '2027-01-11', faturas: faturasEm('2027-01-11') });
    expect(a.adiarDias).toBeUndefined();
    expect(a.texto).toContain('venceu há 1 dia (10/01/2027)');
  });
});

describe('saldo negativo no meio do mês', () => {
  const lancs = [
    lanc({ tipo: 'saida', data: '2027-01-05', valor: 150000 }),
    lanc({ tipo: 'entrada', data: '2027-01-20', valor: 500000 }),
  ];
  it('acha o dia mesmo com o mês fechando positivo', () => {
    const r = prever('2026-12-25', 100000, lancs);
    expect(r.meses[1].saldoFim).toBe(450000);
    expect(r.primeiroNegativo).toEqual({ data: '2027-01-05', saldo: -50000 });
  });
  it('entrada no mesmo dia cobre a saída', () => {
    expect(prever('2026-12-25', 0, [lanc({ tipo: 'saida', data: '2027-01-05', valor: 100 }), lanc({ tipo: 'entrada', data: '2027-01-05', valor: 100 })]).primeiroNegativo).toBeNull();
  });
  it('um aviso só: o que falta até a próxima entrada', () => {
    expect(avisos({ previsao: prever('2026-12-25', 100000, lancs) }).map((a) => a.id)).toEqual(['seguro-2027-01-20']);
  });
  it('depois da próxima entrada: grave se perto, atenção se longe', () => {
    const com = (data: string) => avisos({ previsao: prever('2026-12-25', 0, [lanc({ tipo: 'entrada', data: '2026-12-28', valor: 100 }), lanc({ tipo: 'saida', data, valor: 200 })]) });
    expect(com('2027-01-15').map((a) => [a.id, a.nivel])).toEqual([['neg-2027-01', 'grave']]);
    expect(com('2027-08-15').map((a) => [a.id, a.nivel])).toEqual([['neg-2027-08', 'atencao']]);
  });
});

describe('conta negativa com o total positivo', () => {
  const a = conta('a');
  const b = conta('b');
  const calc = (lancamentos: Lancamento[], pagamentos: PagamentoFatura[] = []) => {
    const previsao = prever('2026-12-25', 110000, lancamentos, [a, b, cartao], pagamentos);
    const negativas = contasQueFicamNegativas({ hoje: '2026-12-25', ate: '2027-02-08', saldos: [{ conta: a, saldo: 10000 }, { conta: b, saldo: 100000 }], eventos: previsao.eventos, lancamentos });
    return { negativas, avisos: avisos({ previsao, contasNegativas: negativas }) };
  };
  const aluguel = lanc({ tipo: 'saida', data: '2027-01-05', valor: 50000 });
  it('avisa qual conta e quando', () => {
    const r = calc([aluguel]);
    expect(r.negativas).toEqual([{ conta: a, data: '2027-01-05', saldo: -40000 }]);
    expect(r.avisos.map((x) => x.id)).toEqual(['conta-a-2027-01']);
  });
  it('transferência já programada resolve', () => {
    expect(calc([aluguel, lanc({ tipo: 'transferencia', data: '2027-01-04', valor: 40000, contaId: 'b', contaDestinoId: 'a' })]).negativas).toEqual([]);
  });
  it('fatura sai da conta que pagou a última; sem saber, não acusa nenhuma', () => {
    expect(calc([compra]).negativas).toEqual([]);
    const pago: PagamentoFatura = { id: 'c1_2026-12', cartaoId: 'c1', fatura: '2026-12', contaId: 'a', data: '2026-12-10', valor: 1 };
    expect(calc([compra], [pago]).negativas.map((x) => x.conta.id)).toEqual(['a']);
  });
  it('se o total também fica negativo, vale só o aviso do total', () => {
    expect(calc([lanc({ tipo: 'saida', data: '2027-01-05', valor: 900000 })]).avisos.map((x) => x.id)).toEqual(['neg-2027-01']);
  });
});

describe('limite, metas e ordem', () => {
  it('limite: 80% atenção, acima de 100% grave', () => {
    const com = (usado: number) => avisos({ limites: [{ cartao, limite: 100000, usado }] }).map((a) => [a.id, a.nivel]);
    expect(com(79999)).toEqual([]);
    expect(com(80000)).toEqual([['limite-c1-perto', 'atencao']]);
    expect(com(100000)).toEqual([['limite-c1-perto', 'atencao']]);
    expect(com(100001)).toEqual([['limite-c1-estourou', 'grave']]);
  });
  it('meta com prazo vencido pede novo prazo, sem corrigir pela inflação; alcançada não avisa', () => {
    const meta = { id: 'm', nome: 'Viagem', valorHoje: 100000, guardadoInicial: 0, prazo: '2026-12-01' };
    const m = situacaoDaMeta(meta, 40000, '2026-12-25', 450);
    expect([m.vencida, m.falta, m.corrigido]).toEqual([true, 60000, 100000]);
    expect(avisos({ metas: [m] }).map((a) => a.id)).toEqual(['meta-m-2026-12-01']);
    expect(avisos({ metas: [situacaoDaMeta(meta, 100000, '2026-12-25', 450)] })).toEqual([]);
    expect(situacaoDaMeta({ ...meta, prazo: '2027-12-01' }, 0, '2026-12-25', 450).vencida).toBe(false);
  });
  it('graves primeiro, informativos por último', () => {
    const l = avisos({ hoje: '2027-01-11', faturas: faturasEm('2027-01-11'), limites: [{ cartao, limite: 100, usado: 90 }], diasDesdeCopia: null });
    expect(l.map((a) => a.nivel)).toEqual(['grave', 'atencao', 'info']);
  });
});

describe('lembretes de atraso e saldo', () => {
  const base = { cartoes: [cartao], contas: [cartao], lancamentos: [compra], pagamentos: [], recorrencias: [], diasAntes: 3, hora: '09:00', incluirContasFixas: false };
  it('fatura já vencida lembra no próximo horário', () => {
    expect(agendaDeLembretes({ ...base, agora: '2027-01-20T08:00' }).map((l) => l.quando)).toEqual(['2027-01-20T09:00']);
    expect(agendaDeLembretes({ ...base, agora: '2027-01-20T10:00' }).map((l) => l.quando)).toEqual(['2027-01-21T09:00']);
  });
  it('saldo negativo lembra dias antes', () => {
    const l = agendaDeLembretes({ ...base, lancamentos: [], agora: '2026-12-25T10:00', negativo: { data: '2027-01-05', saldo: -5000 } });
    expect(l.map((x) => [x.quando, x.titulo])).toEqual([['2027-01-02T09:00', 'Saldo previsto vai ficar negativo']]);
  });
});
