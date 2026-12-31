import { faturaDaCompra, vencimentoDaFatura } from './cartao';
import { dataNoMes, mesDaData, somarMeses } from './datas';
import { CATEGORIAS_PADRAO, perfilPadrao } from './padroes';
import { DataISO, idPagamentoFatura, MesISO } from './tipos';

type Doc = Record<string, unknown> & { id: string };
const FECHAMENTO = 3;
const VENCIMENTO = 10;
/** Compras no cartão de um mês comum: dia, valor em centavos, categoria, descrição. */
const CARTAO: [number, number, string, string][] = [
  [2, 18640, 'Alimentação', 'Mercado do bairro'],
  [4, 5490, 'Assinaturas', 'Streaming de filmes'],
  [6, 4280, 'Alimentação', 'Padaria'],
  [9, 21370, 'Alimentação', 'Mercado do bairro'],
  [13, 15000, 'Transporte', 'Posto'],
  [16, 8990, 'Lazer', 'Restaurante'],
  [19, 12990, 'Compras', 'Loja de roupas'],
  [22, 19850, 'Alimentação', 'Mercado do bairro'],
  [25, 6730, 'Saúde', 'Farmácia'],
  [27, 7400, 'Transporte', 'Aplicativo de transporte'],
];
/** Variação do mês, para os gráficos não ficarem retos (mais antigo primeiro). */
const VARIACAO = [1.08, 0.94, 1.15, 1];

/** Conta fictícia com 3 meses de história, para experimentar o app sem lançar nada. */
export function dadosDeExemplo(hoje: DataISO, versaoDados: number) {
  const atual = mesDaData(hoje);
  const primeiro = somarMeses(atual, -3);
  const base = { criadoEm: `${dataNoMes(primeiro, 1)}T12:00:00.000Z`, excluidoEm: null };
  const categorias: Doc[] = CATEGORIAS_PADRAO.map((c, i) => ({ ...base, id: `ex-cat-${i}`, ...c, ordem: i + 1, ativa: true }));
  const cat = (nome: string, tipo = 'saida') => categorias.find((c) => c['nome'] === nome && c['tipo'] === tipo)!.id;
  const contas: Doc[] = [
    { ...base, id: 'ex-conta', tipo: 'conta', nome: 'Conta corrente', ativa: true, saldoInicial: 180000, dataSaldo: dataNoMes(primeiro, 1) },
    { ...base, id: 'ex-cartao', tipo: 'cartao', nome: 'Cartão', ativa: true, diaFechamento: FECHAMENTO, diaVencimento: VENCIMENTO, faturaInicial: 0, faturaInicialMes: null, limite: 500000 },
  ];
  const fixa = (id: string, descricao: string, tipo: string, valor: number, dia: number, categoriaId: string): Doc => ({
    ...base, id, descricao, tipo, valor, dia, categoriaId, contaId: 'ex-conta', diaUtil: null, inicio: primeiro, fim: null, ultimoMesGerado: null, ativa: true,
  });
  // O app gera sozinho os lançamentos das recorrentes.
  const recorrencias = [
    fixa('ex-salario', 'Salário', 'entrada', 480000, 5, cat('Salário', 'entrada')),
    fixa('ex-aluguel', 'Aluguel', 'saida', 135000, 8, cat('Moradia')),
    fixa('ex-internet', 'Internet', 'saida', 9990, 12, cat('Moradia')),
  ];

  const lancamentos: Doc[] = [];
  const faturas = new Map<MesISO, number>();
  VARIACAO.forEach((fator, i) => {
    const mes = somarMeses(primeiro, i);
    CARTAO.forEach(([dia, valor, categoria, descricao], j) => {
      const data = dataNoMes(mes, dia);
      if (data > hoje) return;
      const v = categoria === 'Assinaturas' ? valor : Math.round(valor * fator);
      const fatura = faturaDaCompra(data, FECHAMENTO, VENCIMENTO);
      faturas.set(fatura, (faturas.get(fatura) ?? 0) + v);
      lancamentos.push({ ...base, id: `ex-c-${i}-${j}`, tipo: 'saida', data, valor: v, contaId: 'ex-cartao', categoriaId: cat(categoria), descricao, fatura });
    });
    const conta: [number, number, string, string][] = [[15, Math.round(16500 * fator), 'Moradia', 'Energia'], [18, 12000, 'Educação', 'Curso de inglês']];
    conta.forEach(([dia, valor, categoria, descricao], j) => {
      const data = dataNoMes(mes, dia);
      if (data <= hoje) lancamentos.push({ ...base, id: `ex-d-${i}-${j}`, tipo: 'saida', data, valor, contaId: 'ex-conta', categoriaId: cat(categoria), descricao });
    });
    const guardar = dataNoMes(mes, 6);
    if (guardar <= hoje) lancamentos.push({ ...base, id: `ex-a-${i}`, tipo: 'aporte', data: guardar, valor: 40000, contaId: 'ex-conta', destinoAporte: 'reserva', descricao: 'Guardar para a reserva' });
  });
  const pagamentosFatura: Doc[] = [...faturas]
    .map(([fatura, valor]) => ({ ...base, id: idPagamentoFatura('ex-cartao', fatura), cartaoId: 'ex-cartao', fatura, contaId: 'ex-conta', data: vencimentoDaFatura(fatura, VENCIMENTO), valor }))
    .filter((p) => p.data <= hoje);

  const perfil = { ...perfilPadrao(hoje, versaoDados), inicioUso: dataNoMes(primeiro, 1), aporteMensal: 40000, rendaDesejada: 400000, ultimaCopia: hoje, configuracao: { passo: 6, concluida: true } };
  return {
    config: [{ ...base, ...perfil, id: 'perfil' }],
    contas,
    categorias,
    lancamentos,
    pagamentosFatura,
    recorrencias,
    metas: [{ ...base, id: 'ex-meta', nome: 'Viagem de férias', valorHoje: 600000, guardadoInicial: 150000, prazo: dataNoMes(somarMeses(atual, 14), 1) }],
    patrimonio: [{ ...base, id: 'ex-reserva', nome: 'Reserva de emergência', tipo: 'reserva', saldo: 520000, dataSaldo: dataNoMes(primeiro, 1) }],
  };
}
