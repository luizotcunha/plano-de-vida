import { faturaSugerida } from './cartao';
import { sugerirCategoria } from './categorias-sugeridas';
import { dataLocal } from './datas';
import { lerDinheiro } from './dinheiro';
import { normalizar } from './texto';
import { ativo, Cartao, Centavos, Conta, DataISO, Lancamento, PagamentoFatura, RegraCategoria } from './tipos';

/** AvisoDoCelular de outro app, como o Android entregou. */
export interface AvisoDoCelular {
  id: number;
  app: string;
  nomeApp: string;
  titulo: string;
  texto: string;
  categoria: string;
  /** Quando chegou (ms). */
  quando: number;
}

export interface MovimentoLido {
  /** Vira o id do lançamento: tocar duas vezes não duplica. */
  id: string;
  tipo: 'entrada' | 'saida';
  valor: Centavos;
  descricao: string;
  data: DataISO;
  onde: 'cartao' | 'conta';
  /** Nome do banco, para achar a conta. */
  banco: string;
}

export const BANCOS_LIDOS: Record<string, string> = { 'com.mercadopago.wallet': 'Mercado Pago' };

const VALOR = String.raw`R\$\s*(\d[\d.]*(?:,\d{1,2})?)`;
const FRASES: { tipo: 'entrada' | 'saida'; re: RegExp }[] = [
  { tipo: 'saida', re: new RegExp(String.raw`^voc[eê] pagou ${VALOR} (?:a|para|em) (.+)$`, 'i') },
  // Ainda sem exemplo real destas três.
  { tipo: 'saida', re: new RegExp(String.raw`^voc[eê] (?:enviou|transferiu) ${VALOR} (?:a|para) (.+)$`, 'i') },
  { tipo: 'entrada', re: new RegExp(String.raw`^voc[eê] recebeu ${VALOR} de (.+)$`, 'i') },
];

/**
 * Movimento que o aviso conta, ou nulo. Só aceita frases conhecidas do começo ao
 * fim: propaganda, cashback e compra recusada também trazem valores.
 */
export function lerAviso(a: AvisoDoCelular): MovimentoLido | null {
  const banco = BANCOS_LIDOS[a.app];
  if (!banco) return null;
  const limpo = (t: string) => t.replace(/\s+/g, ' ').trim();
  for (const parte of [limpo(a.titulo), limpo(a.texto)]) {
    for (const { tipo, re } of FRASES) {
      const m = re.exec(parte);
      const valor = m && lerDinheiro(m[1]);
      if (!m || !valor || valor <= 0) continue;
      return {
        id: `aviso-${a.quando}-${a.id}`,
        tipo,
        valor,
        descricao: m[2].replace(/[.…\s]+$/, '').slice(0, 200),
        data: dataLocal(new Date(a.quando)),
        onde: tipo === 'saida' && /\bfatura\b/i.test(`${a.titulo} ${a.texto}`) ? 'cartao' : 'conta',
        banco,
      };
    }
  }
  return null;
}

/** Conta ou cartão do aviso: o que tem o nome do banco ou, senão, o primeiro do tipo. */
export function contaDoMovimento(m: MovimentoLido, contas: readonly Conta[]): Conta | null {
  const servem = contas.filter((c) => c.tipo === m.onde);
  return servem.find((c) => normalizar(c.nome).includes(normalizar(m.banco))) ?? servem[0] ?? null;
}

/** Já está no app: mesmo valor, na mesma conta, com até um dia de diferença. */
export function jaLancado(m: MovimentoLido, contaId: string, lancamentos: readonly Lancamento[]): Lancamento | null {
  const dia = Date.parse(m.data);
  return lancamentos.find((l) => ativo(l) && l.contaId === contaId && l.tipo === m.tipo && l.valor === m.valor && Math.abs(Date.parse(l.data) - dia) <= 86_400_000) ?? null;
}

export function categoriaDoMovimento(m: MovimentoLido, regras: readonly RegraCategoria[], lancamentos: readonly Lancamento[]): string | null {
  return sugerirCategoria(m.descricao, m.tipo, regras, lancamentos)?.categoriaId ?? null;
}

export function lancamentoDoMovimento(m: MovimentoLido, conta: Conta, categoriaId: string | null, pagamentos: readonly PagamentoFatura[]): Omit<Lancamento, 'id'> {
  return {
    tipo: m.tipo,
    data: m.data,
    valor: m.valor,
    contaId: conta.id,
    contaDestinoId: null,
    categoriaId,
    destinoAporte: null,
    metaId: null,
    descricao: m.descricao,
    grupoId: null,
    parcela: null,
    totalParcelas: null,
    fatura: conta.tipo === 'cartao' ? faturaSugerida(conta as Cartao, m.data, pagamentos) : null,
    recorrenciaId: null,
    importadoId: null,
  };
}

/** Códigos de acesso não saem do aparelho: troca os números por pontos. */
export function ocultarCodigos(texto: string, contexto = texto): string {
  if (!/c[oó]digo|\bcode\b|senha|password|token|\botp\b|\bpin\b|verifica[cç]|verification/i.test(contexto)) return texto;
  return texto.replace(/\d(?:[\s-]?\d){3,}/g, '••••');
}
