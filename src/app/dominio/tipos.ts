/**
 * Tipos do domínio (seção 5 do plano). Sem Angular nem Firebase.
 *
 * Convenções:
 * - Dinheiro em centavos, inteiro (R$ 10,50 = 1050).
 * - Percentuais em pontos-base, inteiro (4% = 400).
 * - Datas como texto AAAA-MM-DD e meses como AAAA-MM.
 */

/** Data no formato AAAA-MM-DD. */
export type DataISO = string;
/** Mês no formato AAAA-MM. */
export type MesISO = string;
/** Valor em centavos (inteiro). */
export type Centavos = number;
/** Percentual em pontos-base (inteiro; 100% = 10000). */
export type PontosBase = number;

/** Campos comuns a todos os documentos. */
export interface DocumentoBase {
  id: string;
  /** Data/hora do aparelho (ISO 8601). */
  criadoEm?: string;
  /** Horário do servidor; o domínio não usa este campo. */
  atualizadoEm?: unknown;
  /** Data/hora do aparelho em que foi para a lixeira, ou nulo. */
  excluidoEm?: string | null;
}

export interface Cenario {
  inflacao: PontosBase;
  ajuste: PontosBase;
}

export interface ClasseInvestimento {
  nome: string;
  percentual: PontosBase;
  rendimento: PontosBase;
}

export type NomeCenario = 'pessimista' | 'base' | 'otimista';

export interface Perfil extends DocumentoBase {
  versaoDados: number;
  idade: number;
  anoBase: number;
  idadeAlvo: number;
  aporteMensal: Centavos;
  crescimentoAporte: PontosBase;
  rendaDesejada: Centavos;
  taxaRetirada: PontosBase;
  mesesReserva: number;
  pctReserva: PontosBase;
  gastoMedioManual: Centavos;
  /** Data em que o app começou a ser usado (para o gasto médio). */
  inicioUso: DataISO;
  ultimaCopia: DataISO | null;
  /** Progresso da configuração inicial (pode parar e continuar). */
  configuracao: { passo: number; concluida: boolean };
  cenarios: Record<NomeCenario, Cenario>;
  classes: ClasseInvestimento[];
}

export interface ContaCorrente extends DocumentoBase {
  tipo: 'conta';
  nome: string;
  ativa: boolean;
  saldoInicial: Centavos;
  dataSaldo: DataISO;
}

export interface Cartao extends DocumentoBase {
  tipo: 'cartao';
  nome: string;
  ativa: boolean;
  diaFechamento: number;
  diaVencimento: number;
  /** Valor da fatura já em andamento quando o app começou a ser usado. */
  faturaInicial: Centavos;
  /** Fatura (mês do vencimento) em que faturaInicial entra. */
  faturaInicialMes: MesISO | null;
}

export type Conta = ContaCorrente | Cartao;

export interface Categoria extends DocumentoBase {
  nome: string;
  tipo: 'entrada' | 'saida';
  ordem: number;
  ativa: boolean;
}

export type TipoLancamento = 'entrada' | 'saida' | 'aporte' | 'transferencia';
export type DestinoAporte = 'reserva' | 'meta' | 'longoPrazo';

export interface Lancamento extends DocumentoBase {
  tipo: TipoLancamento;
  data: DataISO;
  /** Positivo; negativo só para estorno em cartão. */
  valor: Centavos;
  contaId: string;
  contaDestinoId?: string | null;
  categoriaId?: string | null;
  destinoAporte?: DestinoAporte | null;
  metaId?: string | null;
  descricao?: string;
  grupoId?: string | null;
  parcela?: number | null;
  totalParcelas?: number | null;
  /** Fatura (AAAA-MM do vencimento), só em compras de cartão. */
  fatura?: MesISO | null;
}

export interface PagamentoFatura extends DocumentoBase {
  cartaoId: string;
  fatura: MesISO;
  contaId: string;
  data: DataISO;
  valor: Centavos;
}

export interface Meta extends DocumentoBase {
  nome: string;
  valorHoje: Centavos;
  guardadoInicial: Centavos;
  prazo: DataISO;
}

export type TipoItemPatrimonio = 'reserva' | 'investimento' | 'bem' | 'divida';

export interface ItemPatrimonio {
  id: string;
  nome: string;
  tipo: TipoItemPatrimonio;
  /** Dívidas têm saldo positivo; o sinal é dado pelo tipo. */
  saldo: Centavos;
  dataSaldo: DataISO;
}

/** Documento está ativo (fora da lixeira). */
export function ativo(doc: { excluidoEm?: string | null }): boolean {
  return doc.excluidoEm == null;
}

/** ID do documento de pagamento de fatura (fixo, evita duplicidade offline). */
export function idPagamentoFatura(cartaoId: string, fatura: MesISO): string {
  return `${cartaoId}_${fatura}`;
}
