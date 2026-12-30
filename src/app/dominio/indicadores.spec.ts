import { montarAvisos } from './avisos';
import { categoriasForaDoNormal, gastoPorCategoria, mediaPorCategoria, mesComSemCategoria, ParametrosCategorias, possiveisDuplicados, saudeDoMes } from './indicadores';
import { situacaoDaMeta } from './metas';
import { preverSaldo } from './previsao';
import { Categoria, ContaCorrente, Lancamento } from './tipos';

const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta', ativa: true, saldoInicial: 0, dataSaldo: '2026-01-01' };
const cats: Categoria[] = [
  { id: 'ali', nome: 'Alimentação', tipo: 'saida', ordem: 1, ativa: true },
  { id: 'laz', nome: 'Lazer', tipo: 'saida', ordem: 2, ativa: true },
];
let n = 0;
const lanc = (x: Partial<Lancamento>): Lancamento => ({ id: `l${String(++n).padStart(3, '0')}`, tipo: 'saida', contaId: 'cc', data: '2026-12-10', valor: 100, categoriaId: 'ali', ...x });
const historico = ['2026-09', '2026-10', '2026-11'].map((m) => lanc({ data: `${m}-10`, valor: 60000 }));
const base = (lancamentos: Lancamento[], inicioUso = '2026-09-01'): ParametrosCategorias => ({ hoje: '2026-12-25', inicioUso, categorias: cats, contas: [cc], lancamentos, pagamentos: [] });

describe('comparação por categoria', () => {
  it('média dos 3 meses completos; mês sem gasto conta como zero', () => {
    expect(mediaPorCategoria('2026-12', base(historico))!.get('ali')).toBe(60000);
    expect(mediaPorCategoria('2026-12', base(historico.slice(1)))!.get('ali')).toBe(40000);
  });
  it('sem 3 meses completos de uso não compara', () => {
    expect(mediaPorCategoria('2026-12', base(historico, '2026-09-02'))).toBeNull();
    expect(gastoPorCategoria('2026-12', base(historico))).toBeNull();
    expect(gastoPorCategoria('2026-11', base(historico))!.get('ali')).toBe(60000);
  });
  it('mês futuro usa a média antes do mês atual', () => {
    expect(mediaPorCategoria('2027-03', base([...historico, lanc({ valor: 999999 })]))!.get('ali')).toBe(60000);
  });
  it('fora do normal: 30% e R$ 100 acima', () => {
    const com = (valor: number) => categoriasForaDoNormal(base([...historico, lanc({ valor })])).map((c) => c.nome);
    expect(com(78000)).toEqual([]);
    expect(com(78001)).toEqual(['Alimentação']);
    const pequeno = historico.map((l) => ({ ...l, valor: 1000 }));
    expect(categoriasForaDoNormal(base([...pequeno, lanc({ valor: 5000 })]))).toEqual([]);
    // sem histórico na categoria não há "normal"
    expect(categoriasForaDoNormal(base([...historico, lanc({ categoriaId: 'laz', valor: 90000 })]))).toEqual([]);
  });
});

describe('sem categoria e duplicados', () => {
  it('conta os do mês mais recente; ignora transferência, futuro e antigo', () => {
    const l = [
      lanc({ categoriaId: null }), lanc({ categoriaId: null, tipo: 'transferencia' }), lanc({ categoriaId: null, data: '2027-01-02' }),
      lanc({ categoriaId: null, data: '2026-11-02' }), lanc({ categoriaId: null, excluidoEm: 'x' }),
    ];
    expect(mesComSemCategoria(l, '2026-12-25')).toEqual({ mes: '2026-12', quantos: 1 });
    expect(mesComSemCategoria([lanc({ categoriaId: null, data: '2026-08-02' })], '2026-12-25')).toBeNull();
  });
  it('duplicados', () => {
    const q = (a: Partial<Lancamento>, b: Partial<Lancamento>) => possiveisDuplicados([lanc(a), lanc(b)], '2026-12-25').length;
    expect(q({ descricao: 'Padaria' }, { descricao: 'padaria ' })).toBe(1);
    expect(q({ descricao: 'Padaria' }, {})).toBe(1);
    expect(q({ descricao: 'Padaria' }, { descricao: 'Ônibus' })).toBe(0);
    expect(q({ descricao: 'Padaria' }, { descricao: 'PAG*PDR', importadoId: 'x' })).toBe(1);
    expect(q({ importadoId: 'y' }, { importadoId: 'x' })).toBe(0);
    expect(q({ grupoId: 'g' }, { grupoId: 'g' })).toBe(0);
    expect(q({}, { valor: 101 })).toBe(0);
    expect(q({}, { data: '2026-12-11' })).toBe(0);
    expect(q({ data: '2026-11-01' }, { data: '2026-11-01' })).toBe(0);
  });
});

describe('saúde do mês', () => {
  it('poupança, renda comprometida e meses de reserva', () => {
    expect(saudeDoMes({ entradas: 500000, saidas: 400000, recorrentes: 150000, parcelas: 50000, reserva: 960000, gastoMedio: 400000 })).toEqual({
      poupanca: 0.2, comprometida: 0.4, compromissos: 200000, mesesDeReserva: 2.4,
    });
  });
  it('sem renda ou sem gasto médio não inventa número', () => {
    expect(saudeDoMes({ entradas: 0, saidas: 1, recorrentes: 0, parcelas: 0, reserva: 1, gastoMedio: 0 })).toMatchObject({ poupanca: null, comprometida: null, mesesDeReserva: null });
  });
});

describe('avisos dos indicadores', () => {
  const hoje = '2026-12-25';
  const avisos = (x: object) =>
    montarAvisos({
      hoje, faturas: [], diferencas: [], limites: [], contasNegativas: [], metas: [], configurado: true, diasDesdeCopia: 0,
      previsao: preverSaldo({ hoje, meses: 1, saldoAtual: 0, contas: [], lancamentos: [], pagamentos: [], recorrencias: [], categorias: [] }), ...x,
    }).map((a) => a.id);
  it('metas que não cabem no aporte (só as que ainda têm prazo)', () => {
    const meta = (prazo: string) => situacaoDaMeta({ id: prazo, nome: 'M', valorHoje: 1200000, guardadoInicial: 0, prazo }, 0, hoje, 0);
    expect(avisos({ metas: [meta('2027-12-25')], aporteMensal: 99999 })).toEqual(['metas-aporte']);
    expect(avisos({ metas: [meta('2027-12-25')], aporteMensal: 100000 })).toEqual([]);
    expect(avisos({ metas: [meta('2026-12-01')], aporteMensal: 100 })).toEqual(['meta-2026-12-01-2026-12-01']);
  });
  it('categoria, sem categoria e duplicados: no máximo 2 de cada', () => {
    const fora = ['a', 'b', 'c'].map((id) => ({ categoriaId: id, nome: id, valor: 2, media: 1 }));
    expect(avisos({ foraDoNormal: fora })).toEqual(['categoria-a-2026-12', 'categoria-b-2026-12']);
    expect(avisos({ semCategoria: { mes: '2026-12', quantos: 2 }, duplicados: [[lanc({ id: 'x' }), lanc({ id: 'y' })]] })).toEqual(['duplicado-x-y', 'sem-categoria-2026-12']);
  });
});
