import { gastoPorDia, montarAvisos, ParametrosAvisos } from './avisos';
import { resumoDasFaturas } from './cartao';
import { agendaDeLembretes } from './lembretes';
import { EventoPrevisto, Previsao } from './previsao';
import { MesTipico } from './tipico';
import { Cartao, ContaCorrente, Lancamento, Recorrencia } from './tipos';

const cartao: Cartao = { id: 'c1', tipo: 'cartao', nome: 'Visa', ativa: true, diaFechamento: 29, diaVencimento: 4, faturaInicial: 0, faturaInicialMes: null };
const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta', ativa: true, saldoInicial: 0, dataSaldo: '2026-01-01' };
const prev = (valor: number, ate = '2027-01-15', eventos: EventoPrevisto[] = []): Previsao => ({ meses: [], eventos, primeiroNegativo: null, seguroParaGastar: { valor, ate, temEntrada: true } });
const tipico = (x: Partial<MesTipico>): MesTipico => ({ meses: [], linhas: [], gasto: 0, diaADia: 0, entradas: 0, entradasCalculadas: 0, origemEntradas: 'historico', sobra: 0, ...x });
const avisos = (x: Partial<ParametrosAvisos> = {}) =>
  montarAvisos({ hoje: '2026-12-31', faturas: [], diferencas: [], limites: [], previsao: prev(1000000), contasNegativas: [], metas: [], configurado: true, diasDesdeCopia: 0, ...x }).map((a) => [a.id, a.nivel, a.texto.replace(/\s/g, ' ')]);

describe('avisos do ritmo de gastos', () => {
  it('quanto dá por dia contra o ritmo; mês típico no vermelho', () => {
    const t = tipico({ diaADia: 300000, sobra: -447606 });
    expect(gastoPorDia(prev(22500), t, '2026-12-31')).toEqual({ possivel: 1500, ritmo: 10000, ate: '2027-01-15' });
    expect(avisos({ previsao: prev(22500), tipico: t })).toEqual([
      ['diario-2027-01-15', 'atencao', 'Até 15/01/2027 dá para gastar R$ 15,00 por dia. Seu ritmo é de uns R$ 100.'],
      ['ritmo-2026-12', 'atencao', 'No seu mês típico saem R$ 4.476 a mais do que entram. Veja o que cortar ou corrigir.'],
    ]);
    expect(avisos({ previsao: prev(1000000), tipico: tipico({ diaADia: 300000, sobra: 1 }) })).toEqual([]);
    expect(gastoPorDia(prev(-1), t, '2026-12-31')).toBeNull();
  });
  it('contas dos próximos 3 dias e entrada a conferir', () => {
    const e = (data: string, tipo: EventoPrevisto['tipo'] = 'saida'): EventoPrevisto => ({ data, valor: -300000, tipo, descricao: 'Aluguel' });
    const sal: Lancamento = { id: 's_1', tipo: 'entrada', data: '2026-12-30', valor: 165000, contaId: 'cc', descricao: 'Salário' };
    expect(avisos({ previsao: prev(1, '2027-01-15', [e('2027-01-01'), e('2027-01-03'), e('2027-01-04'), e('2027-01-01', 'fatura')]), entradasParaConferir: [sal] }).map((a) => [a[0], a[1]])).toEqual([
      ['sai-2027-01-01-Aluguel', 'atencao'],
      ['sai-2027-01-03-Aluguel', 'info'],
      ['entrada-s_1', 'info'],
    ]);
  });
  it('fatura aberta: alta para a média; perto do fechamento, avisa a data', () => {
    const compra: Lancamento = { id: 'x', tipo: 'saida', data: '2027-01-02', valor: 90000, contaId: 'c1', fatura: '2027-02' };
    const em = (hoje: string, media?: number) => avisos({ hoje, faturas: resumoDasFaturas(cartao, [compra], [], hoje).map((f) => ({ cartao, ...f })), mediaFaturas: media ? { c1: media } : {} });
    expect(em('2027-01-10', 100000)[0].slice(0, 2)).toEqual(['alta-c1-2027-02', 'atencao']);
    expect(em('2027-01-10', 100000)[0][2]).toContain('90% da sua média, e faltam 19 dias');
    expect(em('2027-01-10', 200000)).toEqual([]);
    expect(em('2027-01-10')).toEqual([]);
    expect(em('2027-01-28')[0][2]).toContain('fecha em 1 dia com R$ 900,00. Compras a partir de 29/01/2027');
  });
  it('rotina: mês fechado, tempo sem lançar, reserva e notificações', () => {
    const l = avisos({ fechouMes: { mes: '2026-12', entradas: 844035, saidas: 1083152, saidasAntes: 1273431 }, diasSemLancar: 8, mesesDeReserva: 0, notificacoesDesligadas: true });
    expect(l.map((a) => a[0])).toEqual(['fechou-mes-2026-12', 'sem-lancar', 'reserva-baixa', 'notificacoes']);
    expect(l[0][2]).toBe('Dezembro fechou: entraram R$ 8.440 e saíram R$ 10.832, R$ 1.903 a menos que no mês anterior.');
    expect(avisos({ diasSemLancar: 6, mesesDeReserva: 1, fechouMes: null })).toEqual([]);
  });
});

describe('notificações novas', () => {
  const rec: Recorrencia = { id: 'r', descricao: 'Salário', tipo: 'entrada', valor: 412080, contaId: 'cc', categoriaId: null, dia: 15, inicio: '2027-01', fim: '2027-01', ultimoMesGerado: null, ativa: true };
  const compra: Lancamento = { id: 'x', tipo: 'saida', data: '2027-01-02', valor: 90000, contaId: 'c1', fatura: '2027-02' };
  const base = { agora: '2026-12-31T10:00', cartoes: [cartao], contas: [cc, cartao], lancamentos: [compra], pagamentos: [], recorrencias: [rec], diasAntes: 0, hora: '09:00', incluirContasFixas: false };
  it('fechamento, dia de receber, valor por dia e resumos, sem repetir ID', () => {
    const l = agendaDeLembretes({ ...base, avisarFechamento: true, avisarEntradas: true, resumos: true, porDia: { valor: 22500, ate: '2027-01-15' } });
    const em = (t: string) => l.filter((x) => x.titulo.startsWith(t)).map((x) => x.quando.slice(0, 10));
    expect(em('Fatura Visa fecha amanhã')).toEqual(['2027-01-28']);
    expect(em('Dia de receber')).toEqual(['2027-01-15']);
    expect(em('Dá para gastar')).toEqual(['2027-01-06', '2027-01-13']);
    expect(l.find((x) => x.titulo.startsWith('Dá'))!.titulo.replace(/\s/g, ' ')).toBe('Dá para gastar R$ 25,00 por dia');
    expect(em('O mês fechou')).toEqual(['2027-01-01', '2027-02-01', '2027-03-01']);
    expect(em('Conferir a semana')[0]).toBe('2027-01-03');
    expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  });
  it('desligadas, ficam só as de vencimento', () => {
    expect(agendaDeLembretes(base).map((x) => x.titulo)).toEqual(['Fatura Visa vence hoje', 'Fatura Visa venceu e está em aberto']);
  });
});
