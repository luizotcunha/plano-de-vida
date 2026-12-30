import { semCategoria } from './indicadores';
import { faturaPaga } from './cartao';
import { dataValida, somarMeses, somarMesesData } from './datas';
import { dividirEmPartes } from './dinheiro';
import {
  ativo,
  Cartao,
  Centavos,
  Conta,
  DataISO,
  DestinoAporte,
  Lancamento,
  MesISO,
  PagamentoFatura,
  TipoLancamento,
} from './tipos';

/** Dados do formulário "Lançar". */
export interface NovoLancamento {
  tipo: TipoLancamento;
  data: DataISO;
  /** Sempre positivo no formulário; estorno vira negativo. */
  valor: Centavos;
  contaId: string;
  contaDestinoId?: string | null;
  categoriaId?: string | null;
  destinoAporte?: DestinoAporte | null;
  metaId?: string | null;
  descricao?: string;
  /** Só em cartão: estorno (valor negativo). */
  estorno?: boolean;
  /** Só em cartão: número de parcelas (1 = à vista). */
  parcelas?: number;
  /** Parcelado: o valor informado é o de cada parcela (senão é o total da compra). */
  valorDaParcela?: boolean;
  /** Parcelado já em andamento: primeira parcela a lançar (1 = desde o começo). */
  parcelaInicial?: number;
  /** Só em cartão: fatura da primeira parcela. */
  fatura?: MesISO | null;
  /** Repetir por N meses (1 = não repete). Não combina com parcelas. */
  repetirMeses?: number;
}

export type DadosLancamento = Omit<Lancamento, 'id'>;

const MAX_PARCELAS = 120;

/** Erros de preenchimento do formulário (vazio = válido). */
export function validarNovoLancamento(n: NovoLancamento, contas: readonly Conta[]): string[] {
  const erros: string[] = [];
  const conta = contas.find((c) => c.id === n.contaId && ativo(c));
  if (!Number.isInteger(n.valor) || n.valor <= 0) erros.push('Informe um valor maior que zero.');
  if (!dataValida(n.data)) erros.push('Data inválida.');
  if (!conta) {
    erros.push('Escolha a conta.');
    return erros;
  }
  const ehCartao = conta.tipo === 'cartao';
  if (ehCartao && n.tipo !== 'saida') erros.push('Cartão só aceita compras (saídas).');
  if (n.estorno && !ehCartao) erros.push('Estorno só é permitido em cartão.');
  if ((n.tipo === 'entrada' || n.tipo === 'saida') && !n.categoriaId) erros.push('Escolha a categoria.');
  if (n.tipo === 'transferencia') {
    const destino = contas.find((c) => c.id === n.contaDestinoId && ativo(c));
    if (!destino) erros.push('Escolha a conta de destino.');
    else if (destino.tipo !== 'conta') erros.push('A conta de destino não pode ser um cartão.');
    else if (destino.id === conta.id) erros.push('A conta de destino deve ser diferente da origem.');
  }
  if (n.tipo === 'aporte') {
    if (!n.destinoAporte) erros.push('Escolha o destino do aporte.');
    if (n.destinoAporte === 'meta' && !n.metaId) erros.push('Escolha a meta.');
  }
  const parcelas = n.parcelas ?? 1;
  const repetir = n.repetirMeses ?? 1;
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > MAX_PARCELAS) erros.push('Número de parcelas inválido.');
  if (!Number.isInteger(repetir) || repetir < 1 || repetir > MAX_PARCELAS) erros.push('Número de repetições inválido.');
  if (parcelas > 1 && !ehCartao) erros.push('Parcelamento só em cartão.');
  if (parcelas > 1 && repetir > 1) erros.push('Escolha parcelar ou repetir, não os dois.');
  if (parcelas > 1 && n.estorno) erros.push('Estorno não pode ser parcelado.');
  const inicial = n.parcelaInicial ?? 1;
  if (!Number.isInteger(inicial) || inicial < 1 || inicial > parcelas) erros.push('A parcela inicial precisa estar entre 1 e o número de parcelas.');
  if (ehCartao && !n.fatura) erros.push('Escolha a fatura.');
  if (n.descricao && n.descricao.length > 200) erros.push('Descrição muito longa (máximo 200 letras).');
  return erros;
}

/**
 * Monta os lançamentos a gravar: 1 por parcela (em faturas seguidas)
 * ou 1 por mês repetido. Vários lançamentos compartilham o grupoId.
 * faturaParaData: fatura de uma compra repetida no cartão em cada data.
 */
export function montarLancamentos(
  n: NovoLancamento,
  contas: readonly Conta[],
  novoGrupoId: () => string,
  faturaParaData?: (cartao: Cartao, data: DataISO) => MesISO,
): DadosLancamento[] {
  const erros = validarNovoLancamento(n, contas);
  if (erros.length) throw new Error(erros.join(' '));
  const conta = contas.find((c) => c.id === n.contaId)!;
  const base: DadosLancamento = {
    tipo: n.tipo,
    data: n.data,
    valor: n.estorno ? -n.valor : n.valor,
    contaId: n.contaId,
    contaDestinoId: n.tipo === 'transferencia' ? (n.contaDestinoId ?? null) : null,
    categoriaId: n.tipo === 'entrada' || n.tipo === 'saida' ? (n.categoriaId ?? null) : null,
    destinoAporte: n.tipo === 'aporte' ? (n.destinoAporte ?? null) : null,
    metaId: n.tipo === 'aporte' && n.destinoAporte === 'meta' ? (n.metaId ?? null) : null,
    descricao: (n.descricao ?? '').trim(),
    grupoId: null,
    parcela: null,
    totalParcelas: null,
    fatura: conta.tipo === 'cartao' ? (n.fatura ?? null) : null,
  };
  const parcelas = n.parcelas ?? 1;
  const repetir = n.repetirMeses ?? 1;
  if (parcelas > 1) {
    const grupoId = novoGrupoId();
    return planoDeParcelas({
      valor: base.valor,
      parcelas,
      valorDaParcela: n.valorDaParcela,
      parcelaInicial: n.parcelaInicial,
      primeiraFatura: n.fatura!,
    }).map((p) => ({ ...base, valor: p.valor, grupoId, parcela: p.parcela, totalParcelas: parcelas, fatura: p.fatura }));
  }
  if (repetir > 1) {
    const grupoId = novoGrupoId();
    return Array.from({ length: repetir }, (_, i) => {
      const data = somarMesesData(n.data, i);
      const fatura =
        conta.tipo === 'cartao'
          ? i === 0
            ? n.fatura!
            : faturaParaData
              ? faturaParaData(conta, data)
              : somarMeses(n.fatura!, i)
          : null;
      return { ...base, data, grupoId, fatura };
    });
  }
  return [base];
}

/** O lançamento e os próximos do mesmo grupo (parcelas ou repetições). */
export function esteEProximos(l: Lancamento, todos: readonly Lancamento[]): Lancamento[] {
  if (!l.grupoId) return [l];
  return todos.filter(
    (x) =>
      ativo(x) &&
      x.grupoId === l.grupoId &&
      (l.parcela != null ? (x.parcela ?? 0) >= l.parcela : x.data >= l.data),
  );
}

/** Lançamentos travados (compras de fatura paga) dentro de uma lista. */
export function travados(lista: readonly Lancamento[], pagamentos: readonly PagamentoFatura[]): Lancamento[] {
  return lista.filter(
    (l) => l.tipo === 'saida' && !!l.fatura && faturaPaga(l.contaId, l.fatura, pagamentos),
  );
}

export interface FiltroExtrato {
  mes: MesISO;
  busca?: string;
  contaId?: string | null;
  categoriaId?: string | null;
  tipo?: TipoLancamento | null;
}

/** Valor do filtro de categoria para o que está sem nenhuma. */
export const FILTRO_SEM_CATEGORIA = 'sem';

function semAcento(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Lançamentos do extrato: pela data no mês escolhido, com busca na
 * descrição (e no nome da categoria/conta, se informados) e filtros.
 * Ordem: data mais recente primeiro.
 */
export function filtrarExtrato(
  lancamentos: readonly Lancamento[],
  f: FiltroExtrato,
  nomes: ReadonlyMap<string, string> = new Map(),
): Lancamento[] {
  const busca = semAcento((f.busca ?? '').trim());
  return lancamentos
    .filter((l) => ativo(l) && l.data.startsWith(f.mes))
    .filter((l) => !f.contaId || l.contaId === f.contaId || l.contaDestinoId === f.contaId)
    .filter((l) => !f.categoriaId || (f.categoriaId === FILTRO_SEM_CATEGORIA ? semCategoria(l) : l.categoriaId === f.categoriaId))
    .filter((l) => !f.tipo || l.tipo === f.tipo)
    .filter((l) => {
      if (!busca) return true;
      const texto = [l.descricao ?? '', nomes.get(l.categoriaId ?? '') ?? '', nomes.get(l.contaId) ?? '']
        .map(semAcento)
        .join(' ');
      return texto.includes(busca);
    })
    .sort((a, b) => (a.data === b.data ? (b.parcela ?? 0) - (a.parcela ?? 0) : a.data < b.data ? 1 : -1));
}

/** Totais do extrato: entradas e saídas (saídas incluem estornos). */
export function totaisExtrato(lista: readonly Lancamento[]): { entradas: Centavos; saidas: Centavos } {
  let entradas = 0;
  let saidas = 0;
  for (const l of lista) {
    if (l.tipo === 'entrada') entradas += l.valor;
    else if (l.tipo === 'saida') saidas += l.valor;
  }
  return { entradas, saidas };
}

export interface ParcelaPlanejada {
  parcela: number;
  valor: Centavos;
  fatura: MesISO;
}

/**
 * Parcelas de uma compra no cartão: uma por fatura, a partir de primeiraFatura.
 * - valor total: dividido em partes iguais (centavos que sobram nas primeiras);
 * - valorDaParcela: todas com o valor informado;
 * - parcelaInicial > 1 (compra já em andamento): lança só da parcela inicial em diante,
 *   a primeira delas em primeiraFatura.
 */
export function planoDeParcelas(p: {
  valor: Centavos;
  parcelas: number;
  valorDaParcela?: boolean;
  parcelaInicial?: number;
  primeiraFatura: MesISO;
}): ParcelaPlanejada[] {
  const valores = p.valorDaParcela ? Array.from({ length: p.parcelas }, () => p.valor) : dividirEmPartes(p.valor, p.parcelas);
  const inicio = Math.min(Math.max(1, p.parcelaInicial ?? 1), p.parcelas) - 1;
  return valores.slice(inicio).map((valor, j) => ({ parcela: inicio + j + 1, valor, fatura: somarMeses(p.primeiraFatura, j) }));
}
