import { faturaSugerida } from './cartao';
import { sugerirCategoria } from './categorias-sugeridas';
import { dataValida, montarData } from './datas';
import { lerDinheiro } from './dinheiro';
import { normalizar } from './texto';
import { ativo, Cartao, Centavos, Conta, DataISO, Lancamento, MesISO, PagamentoFatura, RegraCategoria } from './tipos';

/** Transação lida de um extrato. valor com sinal: negativo = saiu dinheiro / compra. */
export interface TransacaoExtrato {
  id: string;
  data: DataISO;
  valor: Centavos;
  descricao: string;
}

export interface ExtratoLido {
  formato: 'ofx' | 'csv';
  /** OFX diz se é extrato de cartão. */
  cartao: boolean;
  transacoes: TransacaoExtrato[];
}

const LIMITE_ID = 100;

// ---------------------------------------------------------------- OFX
/** Lê OFX (SGML 1.x ou XML 2.x) de banco ou cartão. */
export function lerOfx(texto: string): ExtratoLido {
  const cartao = /<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(texto);
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  const transacoes: TransacaoExtrato[] = [];
  for (const bruto of blocos) {
    const bloco = bruto.split(/<\/STMTTRN>/i)[0];
    const campo = (nome: string) => {
      const m = new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i').exec(bloco);
      return m ? m[1].trim() : '';
    };
    const dt = campo('DTPOSTED');
    const data = /^\d{8}/.test(dt) ? montarData(+dt.slice(0, 4), +dt.slice(4, 6), +dt.slice(6, 8)) : '';
    const valorTexto = campo('TRNAMT').replace(',', '.');
    const valor = Math.round(Number(valorTexto) * 100);
    if (!dataValida(data) || !Number.isFinite(valor) || valorTexto === '') continue;
    const descricao = limparDescricao(campo('MEMO') || campo('NAME') || campo('PAYEE'));
    const fitid = campo('FITID');
    transacoes.push({ id: idTransacao(fitid || `${data}|${valor}|${descricao}`), data, valor, descricao });
  }
  return { formato: 'ofx', cartao, transacoes: marcarRepetidos(transacoes) };
}

// ---------------------------------------------------------------- CSV
const NOMES_DATA = ['data', 'date', 'data lancamento', 'data da compra', 'dt'];
const NOMES_DESCRICAO = ['descricao', 'historico', 'lancamento', 'title', 'titulo', 'estabelecimento', 'description', 'memo'];
const NOMES_VALOR = ['valor', 'amount', 'valor (r$)', 'valor r$', 'quantia'];

/**
 * Lê CSV de extrato ou fatura: detecta separador (; , ou tab) e as colunas
 * de data, descrição e valor pelo cabeçalho. Aceita 25/12/2026 e 2026-12-25;
 * valores 1.234,56 e 1234.56.
 */
export function lerCsv(texto: string): ExtratoLido {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (linhas.length < 2) throw new Error('O arquivo CSV está vazio.');
  const separador = [';', '\t', ','].sort((a, b) => contar(linhas[0], b) - contar(linhas[0], a))[0];
  const cabecalho = dividirCsv(linhas[0], separador).map((c) => normalizar(c.replace(/"/g, '')));
  const acha = (nomes: string[]) => cabecalho.findIndex((c) => nomes.includes(c)) >= 0
    ? cabecalho.findIndex((c) => nomes.includes(c))
    : cabecalho.findIndex((c) => nomes.some((n) => c.includes(n)));
  const iData = acha(NOMES_DATA);
  const iDesc = acha(NOMES_DESCRICAO);
  const iValor = acha(NOMES_VALOR);
  if (iData < 0 || iValor < 0) {
    throw new Error('Não encontrei as colunas de data e valor no cabeçalho do CSV.');
  }
  const transacoes: TransacaoExtrato[] = [];
  for (const linha of linhas.slice(1)) {
    const c = dividirCsv(linha, separador);
    const data = lerDataCsv(c[iData] ?? '');
    const valor = lerValorCsv(c[iValor] ?? '');
    if (!data || valor === null) continue;
    const descricao = limparDescricao(iDesc >= 0 ? (c[iDesc] ?? '') : '');
    transacoes.push({ id: idTransacao(`${data}|${valor}|${normalizar(descricao)}`), data, valor, descricao });
  }
  return { formato: 'csv', cartao: false, transacoes: marcarRepetidos(transacoes) };
}

/** Lê OFX ou CSV pelo conteúdo. */
export function lerExtrato(texto: string): ExtratoLido {
  return /<OFX>|OFXHEADER/i.test(texto) ? lerOfx(texto) : lerCsv(texto);
}

function contar(texto: string, c: string): number {
  return texto.split(c).length - 1;
}

function dividirCsv(linha: string, sep: string): string[] {
  const partes: string[] = [];
  let atual = '';
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') {
      if (aspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else aspas = !aspas;
    } else if (ch === sep && !aspas) {
      partes.push(atual.trim());
      atual = '';
    } else atual += ch;
  }
  partes.push(atual.trim());
  return partes;
}

function lerDataCsv(t: string): DataISO | null {
  const s = t.replace(/"/g, '').trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
  if (m) {
    const ano = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    const d = montarData(ano, +m[2], +m[1]);
    return dataValida(d) ? d : null;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {
    const d = montarData(+m[1], +m[2], +m[3]);
    return dataValida(d) ? d : null;
  }
  return null;
}

function lerValorCsv(t: string): Centavos | null {
  let s = t.replace(/"/g, '').replace(/R\$/gi, '').replace(/\s/g, '');
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith('-')) {
    negativo = !negativo;
    s = s.slice(1);
  }
  if (s.startsWith('+')) s = s.slice(1);
  let v = lerDinheiro(s);
  if (v === null && /^\d+\.\d+$/.test(s)) v = Math.round(Number(s) * 100);
  if (v === null && /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) v = Math.round(Number(s.replace(/,/g, '')) * 100);
  if (v === null) return null;
  return negativo ? -v : v;
}

function limparDescricao(t: string): string {
  return t.replace(/"/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** ID curto e estável para a transação (cabe nas regras do Firestore). */
export function idTransacao(base: string): string {
  const limpo = base.replace(/[^A-Za-z0-9_.:-]/g, '');
  if (limpo.length > 0 && limpo.length <= 60 && limpo === base) return `x:${limpo}`;
  let h1 = 0x811c9dc5;
  let h2 = 0;
  for (let i = 0; i < base.length; i++) {
    h1 = Math.imul(h1 ^ base.charCodeAt(i), 16777619) >>> 0;
    h2 = (Math.imul(h2, 31) + base.charCodeAt(i)) >>> 0;
  }
  return `h:${h1.toString(36)}${h2.toString(36)}`.slice(0, LIMITE_ID);
}

/** Duas transações iguais no mesmo arquivo (ex.: dois cafés no mesmo dia) ganham IDs diferentes. */
function marcarRepetidos(lista: TransacaoExtrato[]): TransacaoExtrato[] {
  const vistos = new Map<string, number>();
  return lista.map((t) => {
    const n = vistos.get(t.id) ?? 0;
    vistos.set(t.id, n + 1);
    return n === 0 ? t : { ...t, id: `${t.id}#${n}`.slice(0, LIMITE_ID) };
  });
}

// ---------------------------------------------------------------- preparar
export type AcaoImportacao = 'novo' | 'duplicado' | 'conciliar' | 'ignorar';

export interface LinhaImportacao {
  transacao: TransacaoExtrato;
  acao: AcaoImportacao;
  tipo: 'entrada' | 'saida';
  /** Valor positivo a lançar (estorno no cartão vira negativo). */
  valor: Centavos;
  categoriaId: string | null;
  origemCategoria: 'regra' | 'historico' | null;
  /** Lançamento existente que corresponde a esta transação. */
  existenteId: string | null;
  fatura: MesISO | null;
  motivo: string;
}

const PAGAMENTO_FATURA = /pagamento (recebido|de fatura|fatura|efetuado)|pgto fatura|pag fatura|payment/i;

/**
 * Decide o que fazer com cada transação do extrato:
 * - duplicado: já importada antes (mesmo ID), mesmo que esteja na lixeira;
 * - conciliar: já lançada à mão (mesma conta e valor, data até 3 dias de
 *   diferença): só marca como importada;
 * - novo: será lançada, com categoria sugerida;
 * - ignorar: pagamento da fatura dentro do extrato do cartão.
 * Cartão: compras são saídas e créditos são estornos (sinal invertível).
 */
export function prepararImportacao(p: {
  extrato: ExtratoLido;
  conta: Conta;
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
  regras: readonly RegraCategoria[];
  /** Inverte os sinais do arquivo (alguns bancos exportam compras como positivas). */
  inverterSinais: boolean;
  /** Fatura escolhida para todas as compras (cartão), ou null para sugerir pela data. */
  fatura: MesISO | null;
}): LinhaImportacao[] {
  const ehCartao = p.conta.tipo === 'cartao';
  const importados = new Set(p.lancamentos.filter((l) => l.contaId === p.conta.id && l.importadoId).map((l) => l.importadoId!));
  const usados = new Set<string>();
  const candidatos = p.lancamentos.filter((l) => ativo(l) && l.contaId === p.conta.id && !l.importadoId);
  return p.extrato.transacoes.map((t) => {
    const sinal = p.inverterSinais ? -t.valor : t.valor;
    const base = { transacao: t, existenteId: null, categoriaId: null, origemCategoria: null, fatura: null } as const;
    if (importados.has(t.id)) {
      return { ...base, acao: 'duplicado', tipo: sinal >= 0 ? 'entrada' : 'saida', valor: Math.abs(sinal), motivo: 'Já importada antes' };
    }
    if (ehCartao && sinal > 0 && PAGAMENTO_FATURA.test(t.descricao)) {
      return { ...base, acao: 'ignorar', tipo: 'entrada', valor: sinal, motivo: 'Pagamento da fatura (registre na tela Cartões)' };
    }
    // Cartão: compra (sinal negativo) = saída; crédito = estorno (saída negativa).
    const tipo: 'entrada' | 'saida' = ehCartao ? 'saida' : sinal >= 0 ? 'entrada' : 'saida';
    const valor = ehCartao ? -sinal : Math.abs(sinal);
    const fatura = ehCartao ? (p.fatura ?? faturaSugerida(p.conta as Cartao, t.data, p.pagamentos)) : null;
    const existente = candidatos.find(
      (l) =>
        !usados.has(l.id) &&
        l.tipo === tipo &&
        l.valor === valor &&
        Math.abs(diasEntre(l.data, t.data)) <= 3,
    );
    if (existente) {
      usados.add(existente.id);
      return { ...base, acao: 'conciliar', tipo, valor, fatura, existenteId: existente.id, categoriaId: existente.categoriaId ?? null, motivo: 'Já lançada à mão' };
    }
    const sugestao = sugerirCategoria(t.descricao, tipo, p.regras, p.lancamentos);
    return {
      ...base,
      acao: 'novo',
      tipo,
      valor,
      fatura,
      categoriaId: sugestao?.categoriaId ?? null,
      origemCategoria: sugestao?.origem ?? null,
      motivo: valor < 0 ? 'Estorno' : '',
    };
  });
}

function diasEntre(a: DataISO, b: DataISO): number {
  return (Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;
}

/** Lançamento a criar a partir de uma linha "novo". */
export function lancamentoImportado(linha: LinhaImportacao, contaId: string): Omit<Lancamento, 'id'> {
  return {
    tipo: linha.tipo,
    data: linha.transacao.data,
    valor: linha.valor,
    contaId,
    contaDestinoId: null,
    categoriaId: linha.categoriaId,
    destinoAporte: null,
    metaId: null,
    descricao: linha.transacao.descricao,
    grupoId: null,
    parcela: null,
    totalParcelas: null,
    fatura: linha.fatura,
    recorrenciaId: null,
    importadoId: linha.transacao.id,
  };
}
