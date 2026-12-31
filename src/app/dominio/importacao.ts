import { ehPagamentoParcial, faturaPaga, faturaSugerida, lancamentoParcial, resumoDasFaturas, totalDaFatura } from './cartao';
import { sugerirCategoria } from './categorias-sugeridas';
import { dataValida, montarData } from './datas';
import { lerDinheiro } from './dinheiro';
import { chaveDescricao, normalizar } from './texto';
import { saldoDaConta } from './saldo';
import { ativo, Cartao, Centavos, Conta, ContaCorrente, DataISO, idPagamentoFatura, Lancamento, MesISO, PagamentoFatura, RegraCategoria } from './tipos';

/** Transação lida de um extrato. valor com sinal: negativo = saiu dinheiro / compra. */
export interface TransacaoExtrato {
  id: string;
  data: DataISO;
  valor: Centavos;
  descricao: string;
  parcela?: number;
  totalParcelas?: number;
}

export interface ExtratoLido {
  formato: 'ofx' | 'csv' | 'pdf';
  /** OFX diz se é extrato de cartão. */
  cartao: boolean;
  transacoes: TransacaoExtrato[];
  /** Fatura em CSV: compras com valor positivo (é preciso inverter os sinais). */
  comprasPositivas?: boolean;
  /** Para conferir com o app, quando o arquivo informa. */
  periodo?: { inicio: DataISO; fim: DataISO };
  saldoInicial?: Centavos;
  saldoFinal?: Centavos;
  /** Fatura (PDF do cartão). */
  fatura?: MesISO;
  /** Soma das compras e encargos da fatura (sem adiantamentos nem sobra da anterior). */
  totalFatura?: Centavos;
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
  // Saldo que o banco informa no fim do período (só interessa o da conta).
  const saldo = cartao ? null : /<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]+)[\s\S]*?<DTASOF>(\d{8})/i.exec(texto);
  const saldoFinal = saldo ? Math.round(Number(saldo[1].trim().replace(',', '.')) * 100) : NaN;
  const datas = transacoes.map((t) => t.data).sort();
  const extra =
    saldo && Number.isFinite(saldoFinal) && datas.length
      ? { saldoFinal, periodo: { inicio: datas[0], fim: montarData(+saldo[2].slice(0, 4), +saldo[2].slice(4, 6), +saldo[2].slice(6, 8)) } }
      : {};
  return { formato: 'ofx', cartao, transacoes: marcarRepetidos(transacoes), ...extra };
}

// ---------------------------------------------------------------- CSV
const NOMES_DATA = ['data', 'date', 'data lancamento', 'data da compra', 'data de compra', 'dt'];
const NOMES_DESCRICAO = ['descricao', 'historico', 'lancamento', 'title', 'titulo', 'estabelecimento', 'description', 'memo'];
const NOMES_VALOR = ['valor', 'amount', 'valor (r$)', 'valor r$', 'quantia'];
const NOMES_ENTRADA = ['credito', 'entrada'];
const NOMES_SAIDA = ['debito', 'saida'];
/** Muitos bancos põem nome, conta e período antes da tabela. */
const LINHAS_ANTES_DO_CABECALHO = 30;
/** Linhas de saldo que alguns bancos misturam às transações. */
const LINHA_DE_SALDO = /^(s a l d o|saldo( (anterior|do dia|final|inicial|total|disponivel|em conta).*)?)$/;

interface Colunas {
  data: number;
  descricao: number;
  /** Detalhe em outra coluna (ex.: "Pix enviado" e o nome de quem recebeu). */
  detalhe: number;
  valor: number;
  entrada: number;
  saida: number;
  parcela: number;
  cartao: boolean;
}

function lerCabecalho(celulas: string[]): Colunas | null {
  const nomes = celulas.map((c) => normalizar(c.replace(/"/g, '')));
  const estrangeira = (c: string) => /us\$|cotacao/.test(c);
  const acha = (procurados: string[], fora: number[] = []) => {
    const serve = (i: number) => !fora.includes(i) && !estrangeira(nomes[i]);
    const exata = nomes.findIndex((c, i) => serve(i) && procurados.includes(c));
    return exata >= 0 ? exata : nomes.findIndex((c, i) => serve(i) && procurados.some((n) => c.includes(n)));
  };
  const data = acha(NOMES_DATA);
  if (data < 0) return null;
  const valor = acha(NOMES_VALOR, [data]);
  const entrada = valor < 0 ? acha(NOMES_ENTRADA, [data]) : -1;
  const saida = valor < 0 ? acha(NOMES_SAIDA, [data]) : -1;
  if (valor < 0 && (entrada < 0 || saida < 0)) return null;
  const descricao = acha(NOMES_DESCRICAO, [data, valor, entrada, saida]);
  const tem = (n: string) => nomes.includes(n);
  return {
    data,
    descricao,
    detalhe: nomes.findIndex((c, i) => i !== descricao && (c === 'descricao' || c === 'detalhes')),
    valor,
    entrada,
    saida,
    parcela: nomes.indexOf('parcela'),
    cartao: (tem('title') && tem('amount')) || nomes.some((c) => c.includes('final do cartao')) || (tem('lancamento') && tem('categoria') && tem('tipo')),
  };
}

function separadorDe(linha: string): string {
  return [';', '\t', ','].sort((a, b) => contar(linha, b) - contar(linha, a))[0];
}

/**
 * Lê CSV de extrato ou fatura sem depender do banco: acha a linha do cabeçalho
 * (mesmo com texto antes), o separador (; , ou tab) e as colunas de data,
 * descrição e valor, ou de crédito e débito. Sem cabeçalho, aceita
 * data;descrição;valor. Datas 25/12/2026 e 2026-12-25; valores 1.234,56 e 1234.56.
 */
export function lerCsv(texto: string): ExtratoLido {
  const linhas = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!linhas.length) throw new Error('O arquivo CSV está vazio.');
  let colunas: Colunas | null = null;
  let inicio = 0;
  for (; inicio < Math.min(linhas.length, LINHAS_ANTES_DO_CABECALHO); inicio++) {
    colunas = lerCabecalho(dividirCsv(linhas[inicio], separadorDe(linhas[inicio])));
    if (colunas) break;
  }
  const corpo = colunas ? linhas.slice(inicio + 1) : linhas;
  const separador = separadorDe(linhas[colunas ? inicio : 0]);
  const transacoes: TransacaoExtrato[] = [];
  for (const linha of corpo) {
    const c = dividirCsv(linha, separador);
    const k = colunas ?? { data: 0, descricao: 1, detalhe: -1, valor: c.length - 1, entrada: -1, saida: -1, parcela: -1, cartao: false };
    if (!colunas && c.length < 3) continue;
    const data = lerDataCsv(c[k.data] ?? '');
    const valor = k.valor >= 0 ? lerValorCsv(c[k.valor] ?? '') : Math.abs(lerValorCsv(c[k.entrada] ?? '') ?? 0) - Math.abs(lerValorCsv(c[k.saida] ?? '') ?? 0);
    if (!data || !valor) continue;
    const principal = limparDescricao(k.descricao >= 0 ? (c[k.descricao] ?? '') : '');
    if (LINHA_DE_SALDO.test(normalizar(principal))) continue;
    const detalhe = limparDescricao(k.detalhe >= 0 ? (c[k.detalhe] ?? '') : '');
    const descricao = detalhe && !normalizar(principal).includes(normalizar(detalhe)) ? limparDescricao(principal ? `${principal} - ${detalhe}` : detalhe) : principal;
    const p = /(\d{1,2}) ?(?:\/|de) ?(\d{1,2})/i.exec((k.parcela >= 0 ? c[k.parcela] : /parcela \d.*$/i.exec(principal)?.[0]) ?? '');
    const parcela = p && +p[1] >= 1 && +p[1] <= +p[2] && +p[2] > 1 ? { parcela: +p[1], totalParcelas: +p[2] } : {};
    // O ID usa só a coluna principal: é o que já foi gravado em importações antigas.
    transacoes.push({ id: idTransacao(`${data}|${valor}|${normalizar(principal)}`), data, valor, descricao, ...parcela });
  }
  if (!colunas && transacoes.length < corpo.length / 2) {
    throw new Error('Não encontrei as colunas de data e valor no cabeçalho do CSV. Se o banco oferecer OFX, prefira esse formato.');
  }
  const cartao = colunas?.cartao ?? false;
  return { formato: 'csv', cartao, transacoes: marcarRepetidos(transacoes), ...(cartao ? { comprasPositivas: comprasPositivas(transacoes) } : {}) };
}

/** Na fatura há mais compras que estornos: se a maioria é positiva, compra é positiva. */
export function comprasPositivas(transacoes: readonly TransacaoExtrato[]): boolean {
  return transacoes.filter((t) => t.valor > 0).length > transacoes.length / 2;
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

export function limparDescricao(t: string): string {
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
export function marcarRepetidos(lista: TransacaoExtrato[]): TransacaoExtrato[] {
  const vistos = new Map<string, number>();
  return lista.map((t) => {
    const n = vistos.get(t.id) ?? 0;
    vistos.set(t.id, n + 1);
    return n === 0 ? t : { ...t, id: `${t.id}#${n}`.slice(0, LIMITE_ID) };
  });
}

// ---------------------------------------------------------------- preparar
export type AcaoImportacao = 'novo' | 'duplicado' | 'conciliar' | 'fatura' | 'ignorar';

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
  /** Recorrente reconhecida com outro valor ou data: o que estava previsto. */
  previsto?: { valor: Centavos; data: DataISO; descricao: string };
  /** Pagamento de fatura a registrar (acao = fatura) ou já registrado. */
  pagamento?: { cartaoId: string; fatura: MesISO; parcial: boolean };
  /** Vale conferir antes de importar. */
  alerta?: string;
  /** Começa desmarcada (ex.: compra de fatura já paga). */
  desmarcada?: boolean;
}

const PAGAMENTO_FATURA = /pagamento (recebido|d[ea] fatura|fatura|efetuado)|pgto fatura|pag fatura|payment/i;
/** Diferença de dias aceita: entre lançado à mão e banco; e para recorrentes e faturas. */
const DIAS_CONCILIAR = 3;
const DIAS_PREVISTO = 5;
/** Abaixo disso, mesmo valor no mesmo dia em outra conta é coincidência comum. */
export const MINIMO_MESMO_VALOR = 1000;

export interface ParametrosImportacao {
  extrato: ExtratoLido;
  conta: Conta;
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
  regras: readonly RegraCategoria[];
  /** Cartões, para reconhecer o pagamento das faturas no extrato da conta. */
  cartoes?: readonly Cartao[];
  /** Inverte os sinais do arquivo (alguns bancos exportam compras como positivas). */
  inverterSinais: boolean;
  /** Fatura escolhida para todas as compras (cartão), ou null para sugerir pela data. */
  fatura: MesISO | null;
  /** Transações que o usuário disse não serem a recorrente reconhecida. */
  separadas?: ReadonlySet<string>;
}

/**
 * Decide o que fazer com cada transação do extrato:
 * - duplicado: já importada antes (mesmo ID), mesmo que esteja na lixeira;
 * - conciliar: já lançada à mão (mesma conta e valor, data até 3 dias de
 *   diferença) ou prevista por uma recorrente (salário, pensão), que recebe o
 *   valor e a data do banco;
 * - fatura: pagamento de fatura no extrato da conta: registra o pagamento, sem
 *   virar despesa;
 * - novo: será lançada, com categoria sugerida;
 * - ignorar: pagamento de fatura já registrado, ou dentro do extrato do cartão.
 * Cartão: compras são saídas e créditos são estornos (sinal invertível).
 */
export function prepararImportacao(p: ParametrosImportacao): LinhaImportacao[] {
  const ehCartao = p.conta.tipo === 'cartao';
  const importados = new Set(p.lancamentos.filter((l) => l.contaId === p.conta.id && l.importadoId).map((l) => l.importadoId!));
  const candidatos = p.lancamentos.filter((l) => ativo(l) && l.contaId === p.conta.id && !l.importadoId);
  const itens = p.extrato.transacoes.map((t) => {
    const sinal = p.inverterSinais ? -t.valor : t.valor;
    // Cartão: compra (sinal negativo) = saída; crédito = estorno (saída negativa).
    const tipo: 'entrada' | 'saida' = ehCartao ? 'saida' : sinal >= 0 ? 'entrada' : 'saida';
    const pagaFatura = PAGAMENTO_FATURA.test(t.descricao) && (ehCartao ? sinal > 0 : sinal < 0 && /fatura/i.test(t.descricao));
    return {
      t,
      sinal,
      tipo,
      valor: ehCartao ? -sinal : Math.abs(sinal),
      fatura: ehCartao ? (p.fatura ?? faturaSugerida(p.conta as Cartao, t.data, p.pagamentos)) : null,
      duplicado: importados.has(t.id),
      pagaFatura,
    };
  });
  type Item = (typeof itens)[number];

  // Primeiro as iguais (valor exato); só depois as recorrentes com outro valor,
  // para uma não ocupar o lançamento da outra.
  const usados = new Set<string>();
  const achados = new Map<Item, Lancamento>();
  const procurar = (x: Item, serve: (l: Lancamento) => boolean) => {
    if (x.duplicado || achados.has(x)) return;
    const l = candidatos
      .filter((c) => !usados.has(c.id) && c.tipo === x.tipo && serve(c))
      .sort((a, b) => Math.abs(diasEntre(a.data, x.t.data)) - Math.abs(diasEntre(b.data, x.t.data)))[0];
    if (!l) return;
    usados.add(l.id);
    achados.set(x, l);
  };
  for (const x of itens) {
    if (x.pagaFatura) continue;
    procurar(x, (l) => {
      // Com a fatura definida, outra parcela da mesma compra (mesmos dia e valor) não serve.
      if (ehCartao && p.fatura && l.fatura !== p.fatura) return false;
      return l.valor === x.valor && Math.abs(diasEntre(l.data, x.t.data)) <= (l.recorrenciaId ? DIAS_PREVISTO : DIAS_CONCILIAR);
    });
  }
  const sugestoes = new Map(itens.map((x) => [x, sugerirCategoria(x.t.descricao, x.tipo, p.regras, p.lancamentos)]));
  if (!ehCartao) {
    // Os maiores primeiro: um Pix pequeno para a mesma pessoa não vira a pensão.
    for (const x of [...itens].sort((a, b) => b.valor - a.valor)) {
      if (x.pagaFatura || p.separadas?.has(x.t.id)) continue;
      procurar(x, (l) => ehPrevista(l, x.t, x.valor, sugestoes.get(x)?.categoriaId ?? null));
    }
  }

  const pagar = reconhecerPagamentos(
    itens.filter((x) => x.pagaFatura && !ehCartao && !x.duplicado).map((x) => x.t),
    p,
  );

  return itens.map((x): LinhaImportacao => {
    const { t, tipo, valor, fatura } = x;
    const base = { transacao: t, tipo, valor, fatura, existenteId: null, categoriaId: null, origemCategoria: null };
    if (x.duplicado) return { ...base, valor: Math.abs(x.sinal), tipo: x.sinal >= 0 ? 'entrada' : 'saida', fatura: null, acao: 'duplicado', motivo: 'Já importada antes' };
    if (ehCartao && x.pagaFatura) return { ...base, valor: x.sinal, tipo: 'entrada', fatura: null, acao: 'ignorar', motivo: 'Pagamento da fatura (vem do extrato da conta)' };
    const pagamento = pagar.get(t.id);
    if (pagamento) return { ...base, ...pagamento };

    const existente = achados.get(x);
    if (existente) {
      const igual = existente.valor === valor;
      return {
        ...base,
        acao: 'conciliar',
        existenteId: existente.id,
        categoriaId: existente.categoriaId ?? null,
        motivo: existente.recorrenciaId ? `Recorrente: ${existente.descricao ?? ''}` : 'Já lançada à mão',
        ...(existente.recorrenciaId && (!igual || existente.data !== t.data)
          ? { previsto: { valor: existente.valor, data: existente.data, descricao: existente.descricao ?? '' } }
          : {}),
      };
    }
    const sugestao = sugestoes.get(x);
    const paga = ehCartao && !!fatura && faturaPaga(p.conta.id, fatura, p.pagamentos);
    const igual = tipo === 'saida' && valor >= MINIMO_MESMO_VALOR ? outraConta(t.data, valor, p.conta, p) : null;
    return {
      ...base,
      acao: 'novo',
      categoriaId: sugestao?.categoriaId ?? null,
      origemCategoria: sugestao?.origem ?? null,
      motivo: valor < 0 ? 'Estorno' : paga ? 'Fatura já paga' : '',
      ...(paga ? { desmarcada: true } : {}),
      ...(igual ? { alerta: `Mesmo valor e dia ${ehCartao ? 'na conta' : 'no cartão'}: ${igual.descricao || 'lançamento'}. É o mesmo gasto?` } : {}),
    };
  });
}

/** A transação parece ser esta ocorrência de recorrente (o valor pode variar). */
function ehPrevista(l: Lancamento, t: TransacaoExtrato, valor: Centavos, categoriaId: string | null): boolean {
  if (!l.recorrenciaId || Math.abs(diasEntre(l.data, t.data)) > DIAS_PREVISTO) return false;
  const nome = chaveDescricao(l.descricao ?? '');
  const parecida = (!!categoriaId && categoriaId === l.categoriaId) || (nome.length >= 4 && chaveDescricao(t.descricao).includes(nome));
  if (!parecida) return false;
  // Salário pode vir bem maior; conta a pagar varia pouco.
  return l.tipo === 'entrada' ? valor >= l.valor * 0.5 : Math.abs(valor - l.valor) <= l.valor * 0.2;
}

/** Gasto de mesmo valor e dia no outro lado (conta x cartão): costuma ser lançado duas vezes. */
function outraConta(data: DataISO, valor: Centavos, conta: Conta, p: ParametrosImportacao): Lancamento | null {
  const cartoes = new Set((p.cartoes ?? []).map((c) => c.id));
  const doOutroLado = (id: string) => (conta.tipo === 'cartao' ? !cartoes.has(id) && id !== conta.id : cartoes.has(id));
  return p.lancamentos.find((l) => ativo(l) && l.tipo === 'saida' && l.data === data && l.valor === valor && doOutroLado(l.contaId)) ?? null;
}

type ResultadoPagamento = Pick<LinhaImportacao, 'acao' | 'motivo' | 'pagamento' | 'desmarcada'>;

/**
 * Pagamentos de fatura no extrato da conta. Já registrados (um a um, ou vários
 * que somam o valor registrado): ignora. Senão, abate da fatura fechada que vence
 * primeiro ou, sem ela, adianta a atual; o que não couber fica para o usuário.
 */
function reconhecerPagamentos(transacoes: TransacaoExtrato[], p: ParametrosImportacao): Map<string, ResultadoPagamento> {
  const r = new Map<string, ResultadoPagamento>();
  if (!transacoes.length) return r;
  const cartoes = p.cartoes ?? [];
  const registrados = [
    ...p.pagamentos.filter((x) => ativo(x) && x.contaId === p.conta.id),
    ...p.lancamentos
      .filter((l) => ativo(l) && ehPagamentoParcial(l) && l.contaId === p.conta.id && !l.importadoId)
      .map((l) => ({ cartaoId: l.contaDestinoId!, fatura: l.fatura!, data: l.data, valor: l.valor })),
  ];
  const livres = () => transacoes.filter((t) => !r.has(t.id));
  for (const g of registrados) {
    const perto = livres().filter((t) => Math.abs(diasEntre(t.data, g.data)) <= DIAS_PREVISTO);
    const mesmo = perto.find((t) => Math.abs(t.valor) === g.valor);
    const grupo = mesmo ? [mesmo] : perto.reduce((s, t) => s + Math.abs(t.valor), 0) === g.valor ? perto : [];
    for (const t of grupo) {
      r.set(t.id, { acao: 'ignorar', motivo: 'Pagamento da fatura já registrado', pagamento: { cartaoId: g.cartaoId, fatura: g.fatura, parcial: false } });
    }
  }
  const falta = new Map<string, Centavos>();
  for (const t of [...livres()].sort((a, b) => a.data.localeCompare(b.data))) {
    const valor = Math.abs(t.valor);
    const abertas = cartoes
      .flatMap((cartao) =>
        resumoDasFaturas(cartao, p.lancamentos, p.pagamentos, t.data)
          .filter((f) => f.situacao !== 'paga')
          .map((f) => ({ cartao, fatura: f.fatura, chave: idPagamentoFatura(cartao.id, f.fatura), restante: f.restante, fechada: f.situacao === 'fechada' })),
      )
      .map((f) => ({ ...f, restante: falta.get(f.chave) ?? f.restante }))
      .filter((f) => f.restante > 0)
      .sort((a, b) => a.fatura.localeCompare(b.fatura));
    const alvo = abertas.find((f) => f.restante === valor) ?? abertas.find((f) => f.fechada && f.restante > valor) ?? abertas.find((f) => f.restante > valor);
    if (!alvo) {
      r.set(t.id, { acao: 'ignorar', motivo: 'Pagamento de fatura que não está no app: registre em Cartões' });
      continue;
    }
    falta.set(alvo.chave, alvo.restante - valor);
    const parcial = alvo.restante !== valor;
    r.set(t.id, {
      acao: 'fatura',
      motivo: parcial ? 'Pagamento parcial da fatura' : 'Pagamento da fatura',
      pagamento: { cartaoId: alvo.cartao.id, fatura: alvo.fatura, parcial },
    });
  }
  return r;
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
    parcela: linha.transacao.parcela ?? null,
    totalParcelas: linha.transacao.totalParcelas ?? null,
    fatura: linha.fatura,
    recorrenciaId: null,
    importadoId: linha.transacao.id,
  };
}

/** Uma gravação que a importação faz. */
export type GravacaoImportacao =
  | { em: 'lancamentos'; id: null; dados: Omit<Lancamento, 'id'> }
  | { em: 'lancamentos'; id: string; dados: Partial<Lancamento> }
  | { em: 'pagamentosFatura'; id: string; dados: Omit<PagamentoFatura, 'id'> };

/** O que gravar para as linhas marcadas. */
export function gravacoesDaImportacao(linhas: readonly LinhaImportacao[], conta: Conta, cartoes: readonly Cartao[]): GravacaoImportacao[] {
  return linhas.flatMap((l): GravacaoImportacao[] => {
    const t = l.transacao;
    if (l.acao === 'novo') return [{ em: 'lancamentos', id: null, dados: lancamentoImportado(l, conta.id) }];
    if (l.acao === 'conciliar' && l.existenteId) {
      return [{ em: 'lancamentos', id: l.existenteId, dados: { importadoId: t.id, ...(l.previsto ? { valor: l.valor, data: t.data } : {}) } }];
    }
    if (l.acao !== 'fatura' || !l.pagamento) return [];
    const { cartaoId, fatura, parcial } = l.pagamento;
    const cartao = cartoes.find((c) => c.id === cartaoId);
    if (!cartao) return [];
    if (parcial) {
      return [{ em: 'lancamentos', id: null, dados: { ...lancamentoParcial({ cartao, fatura, contaId: conta.id, data: t.data, valor: l.valor }), importadoId: t.id } }];
    }
    return [{ em: 'pagamentosFatura', id: idPagamentoFatura(cartaoId, fatura), dados: { cartaoId, fatura, contaId: conta.id, data: t.data, valor: l.valor } }];
  });
}

export interface ConferenciaImportacao {
  tipo: 'saldo' | 'fatura';
  /** Dia do saldo, ou a fatura. */
  quando: string;
  banco: Centavos;
  /** Como o app fica depois de importar. */
  app: Centavos;
  /** app - banco. */
  diferenca: Centavos;
  /** A diferença já existia antes do começo do extrato (saldo inicial ou mês anterior). */
  deAntes: Centavos;
  /** No app, neste período, mas não no arquivo do banco. */
  soNoApp: Lancamento[];
  /** Ajuste de saldo que explica toda a diferença: o extrato já trouxe o movimento. */
  ajusteSobrando: Lancamento | null;
}

/**
 * Compara o app, como ficará depois de importar, com o saldo (conta) ou o
 * total (fatura) do arquivo. Null se o arquivo não informa, ou se é de antes
 * do saldo inicial da conta (não muda o saldo de hoje).
 */
export function conferirImportacao(p: {
  extrato: ExtratoLido;
  conta: Conta;
  /** Todas as linhas; as marcadas em "incluir" serão gravadas. */
  linhas: readonly (LinhaImportacao & { incluir: boolean })[];
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
  cartoes: readonly Cartao[];
  fatura: MesISO | null;
}): ConferenciaImportacao | null {
  const { extrato: e, conta } = p;
  const lancamentos = new Map(p.lancamentos.map((l) => [l.id, l]));
  const pagamentos = new Map(p.pagamentos.map((x) => [x.id, x]));
  let n = 0;
  for (const g of gravacoesDaImportacao(p.linhas.filter((l) => l.incluir), conta, p.cartoes)) {
    if (g.em === 'pagamentosFatura') pagamentos.set(g.id, { ...g.dados, id: g.id });
    else if (g.id === null) lancamentos.set(`novo-${++n}`, { ...g.dados, id: `novo-${n}` });
    else lancamentos.set(g.id, { ...lancamentos.get(g.id)!, ...g.dados });
  }
  const depois = [...lancamentos.values()];
  const doBanco = new Set(e.transacoes.map((t) => t.id));
  const casados = new Set(p.linhas.map((l) => l.existenteId));
  const fora = (l: Lancamento) => ativo(l) && !casados.has(l.id) && !(l.importadoId && doBanco.has(l.importadoId));

  if (conta.tipo === 'cartao') {
    if (e.totalFatura === undefined || !p.fatura) return null;
    const app = totalDaFatura(conta, p.fatura, depois);
    return {
      tipo: 'fatura',
      quando: p.fatura,
      banco: e.totalFatura,
      app,
      diferenca: app - e.totalFatura,
      deAntes: 0,
      soNoApp: p.lancamentos.filter((l) => l.tipo === 'saida' && l.contaId === conta.id && l.fatura === p.fatura && fora(l)),
      ajusteSobrando: null,
    };
  }
  if (e.saldoFinal === undefined || !e.periodo || e.periodo.fim < conta.dataSaldo) return null;
  const { inicio, fim } = e.periodo;
  const saldoEm = (dia: DataISO) => saldoDaConta(conta as ContaCorrente, depois, [...pagamentos.values()], dia);
  const app = saldoEm(fim);
  const diferenca = app - e.saldoFinal;
  const desde = inicio > conta.dataSaldo ? inicio : conta.dataSaldo;
  const soNoApp = p.lancamentos.filter(
    (l) =>
      (l.contaId === conta.id || l.contaDestinoId === conta.id) && l.data >= desde && l.data <= fim && fora(l) &&
      // Pagamento parcial já reconhecido no extrato.
      !(ehPagamentoParcial(l) && p.linhas.some((x) => x.acao === 'ignorar' && x.pagamento?.cartaoId === l.contaDestinoId && x.pagamento?.fatura === l.fatura)),
  );
  return {
    tipo: 'saldo',
    quando: fim,
    banco: e.saldoFinal,
    app,
    diferenca,
    deAntes: e.saldoInicial !== undefined && inicio > conta.dataSaldo ? saldoEm(diaAnterior(inicio)) - e.saldoInicial : 0,
    soNoApp,
    ajusteSobrando: diferenca !== 0 ? (soNoApp.find((l) => l.tipo === 'ajuste' && l.valor === diferenca) ?? null) : null,
  };
}

function diaAnterior(data: DataISO): DataISO {
  return new Date(Date.parse(`${data}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}
