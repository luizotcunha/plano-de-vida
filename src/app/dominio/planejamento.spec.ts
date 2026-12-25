import { lerCopia, montarCopia } from './copia';
import { patrimonioLiquidoHoje, realizadoPorCategoria, resumoDoMes, saldosDasContas } from './planejamento';
import { Cartao, Categoria, Conta, ContaCorrente, Lancamento, PagamentoFatura } from './tipos';

const cc: ContaCorrente = { id: 'cc', tipo: 'conta', nome: 'Conta corrente', ativa: true, saldoInicial: 100000, dataSaldo: '2026-12-01' };
const cartao: Cartao = {
  id: 'c1', tipo: 'cartao', nome: 'Cartão', ativa: true, diaFechamento: 3, diaVencimento: 10, faturaInicial: 20000, faturaInicialMes: '2026-12',
};
const contas: Conta[] = [cc, cartao];
const categorias: Categoria[] = [
  { id: 'sal', nome: 'Salário', tipo: 'entrada', ordem: 1, ativa: true },
  { id: 'ali', nome: 'Alimentação', tipo: 'saida', ordem: 2, ativa: true },
  { id: 'lzr', nome: 'Lazer', tipo: 'saida', ordem: 3, ativa: true },
  { id: 'old', nome: 'Antiga', tipo: 'saida', ordem: 4, ativa: false },
];
const lancs: Lancamento[] = [
  { id: '1', tipo: 'entrada', data: '2026-12-05', valor: 500000, contaId: 'cc', categoriaId: 'sal' },
  { id: '2', tipo: 'saida', data: '2026-12-06', valor: 30000, contaId: 'cc', categoriaId: 'ali' },
  { id: '3', tipo: 'saida', data: '2026-11-20', valor: 15000, contaId: 'c1', categoriaId: 'ali', fatura: '2026-12' },
  { id: '4', tipo: 'saida', data: '2026-12-20', valor: 99999, contaId: 'c1', categoriaId: 'lzr', fatura: '2027-01' },
  { id: '5', tipo: 'aporte', data: '2026-12-07', valor: 150000, contaId: 'cc', destinoAporte: 'longoPrazo' },
  { id: '6', tipo: 'saida', data: '2026-12-08', valor: 1000, contaId: 'cc', categoriaId: 'old' },
];
const pag: PagamentoFatura[] = [{ id: 'c1_2026-12', cartaoId: 'c1', fatura: '2026-12', contaId: 'cc', data: '2026-12-10', valor: 35000 }];

describe('resumo do mês', () => {
  it('entradas, saídas (cartão pelo pagamento), aportes e sobra', () => {
    expect(resumoDoMes('2026-12', contas, lancs, pag)).toEqual({
      mes: '2026-12',
      entradas: 500000,
      saidas: 30000 + 15000 + 20000 + 1000,
      aportes: 150000,
      sobra: 500000 - 66000,
    });
  });
});

describe('cópia antiga com orçamento', () => {
  it('restaura ignorando a coleção removida', () => {
    const texto = JSON.stringify({ app: 'plano-de-vida', versaoDados: 2, dataCopia: '2026-12-01', colecoes: { contas: [{ id: 'cc' }], orcamentos: [{ id: '2026' }] } });
    const r = lerCopia(texto, 2, ['contas']);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.keys(r.copia.colecoes)).toEqual(['contas']);
      expect(r.total).toBe(1);
    }
  });
});

describe('realizado por categoria', () => {
  it('por categoria, com sem categoria (fatura inicial) e categoria inativa usada', () => {
    const r = realizadoPorCategoria('2026-12', categorias, contas, lancs, pag);
    expect(r.map((l) => [l.nome, l.realizado])).toEqual([
      ['Salário', 500000],
      ['Alimentação', 45000],
      ['Antiga', 1000],
      ['Sem categoria', 20000],
    ]);
  });
  it('compra em fatura em aberto conta no mês do vencimento', () => {
    const r = realizadoPorCategoria('2027-01', categorias, contas, lancs, pag);
    expect(r.find((l) => l.nome === 'Lazer')?.realizado).toBe(99999);
  });
});

describe('saldos e patrimônio', () => {
  it('saldo das contas (sem cartões)', () => {
    const s = saldosDasContas(contas, lancs, pag, '2026-12-25');
    expect(s).toHaveLength(1);
    expect(s[0].saldo).toBe(100000 + 500000 - 30000 - 150000 - 1000 - 35000);
  });
  it('patrimônio líquido de hoje', () => {
    expect(
      patrimonioLiquidoHoje({
        itens: [
          { id: 'a', nome: 'Carro', tipo: 'bem', saldo: 3000000, dataSaldo: '2026-12-01' },
          { id: 'b', nome: 'Financiamento', tipo: 'divida', saldo: 1000000, dataSaldo: '2026-12-01' },
          { id: 'c', nome: 'Reserva', tipo: 'reserva', saldo: 1, dataSaldo: '2026-12-01' },
        ],
        reservaAtual: 300000,
        investimentosAtuais: 500000,
        saldosContas: 384000,
        faturasEmAberto: 99999,
      }),
    ).toBe(3000000 - 1000000 + 300000 + 500000 + 384000 - 99999);
  });
});

describe('cópia dos dados', () => {
  const colecoes = {
    contas: [{ ...cc, atualizadoEm: { seconds: 1 }, criadoEm: '2026-12-01T00:00:00Z', excluidoEm: null }],
    lancamentos: lancs.map((l) => ({ ...l, atualizadoEm: 'x', descricao: undefined })),
  };
  it('monta sem atualizadoEm e sem campos indefinidos; lê de volta igual', () => {
    const copia = montarCopia(1, '2026-12-25T10:00:00Z', colecoes);
    expect(copia.colecoes['contas'][0]).not.toHaveProperty('atualizadoEm');
    expect(copia.colecoes['lancamentos'][0]).not.toHaveProperty('descricao');
    const r = lerCopia(JSON.stringify(copia), 1, ['contas', 'lancamentos']);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.total).toBe(7);
      expect(r.copia).toEqual(copia);
    }
  });
  it('recusa arquivo inválido, de outro app, de versão mais nova ou coleção desconhecida', () => {
    expect(lerCopia('{', 1, []).ok).toBe(false);
    expect(lerCopia(JSON.stringify({ app: 'outro', colecoes: {} }), 1, []).ok).toBe(false);
    expect(lerCopia(JSON.stringify({ app: 'plano-de-vida', versaoDados: 2, colecoes: {} }), 1, []).ok).toBe(false);
    expect(lerCopia(JSON.stringify({ app: 'plano-de-vida', versaoDados: 1, colecoes: { x: [] } }), 1, ['contas']).ok).toBe(false);
    expect(lerCopia(JSON.stringify({ app: 'plano-de-vida', versaoDados: 1, colecoes: { contas: [{ semId: 1 }] } }), 1, ['contas']).ok).toBe(false);
  });
});
