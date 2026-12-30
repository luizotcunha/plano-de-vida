import { dataValida, montarData, somarMeses } from './datas';
import { lerDinheiro } from './dinheiro';
import { ExtratoLido, idTransacao, limparDescricao, marcarRepetidos, TransacaoExtrato } from './importacao';
import { normalizar } from './texto';
import { Centavos, DataISO } from './tipos';

const NAO_RECONHECIDO =
  'Não reconheci este PDF. Por enquanto, leio o extrato da conta e a fatura do cartão do Mercado Pago; de outros bancos, use OFX ou CSV.';

/**
 * Lê as linhas de texto de um PDF do Mercado Pago (extrato da conta ou
 * fatura do cartão). As somas do próprio documento são conferidas: se não
 * baterem, dá erro em vez de importar pela metade.
 */
export function lerPdf(linhasBrutas: readonly string[]): ExtratoLido {
  const linhas = linhasBrutas.map((l) => l.replace(/[\s ]+/g, ' ').trim()).filter((l) => l !== '');
  if (linhas.some((l) => /^detalhe dos movimentos/i.test(l))) return lerExtratoDaConta(linhas);
  if (linhas.some((l) => /^detalhes de consumo/i.test(l))) return lerFatura(linhas);
  throw new Error(NAO_RECONHECIDO);
}

const VALOR = String.raw`(-?) ?R\$ ?(-?) ?([\d.]+,\d{2})`;

function centavos(sinal1: string, sinal2: string, numero: string): Centavos {
  const v = lerDinheiro(numero) ?? 0;
  return sinal1 || sinal2 ? -v : v;
}

function dataBr(dia: string, mes: string, ano: string): DataISO {
  return montarData(+ano, +mes, +dia);
}

// ------------------------------------------------------- extrato da conta
function lerExtratoDaConta(linhas: string[]): ExtratoLido {
  const saldo = (nome: string) => {
    const re = new RegExp(`^${nome}: ?${VALOR}`, 'i');
    const m = linhas.map((l) => re.exec(l)).find((x) => x);
    return m ? centavos(m[1], m[2], m[3]) : null;
  };
  const saldoInicial = saldo('Saldo inicial');
  const saldoFinal = saldo('Saldo final');
  const p = linhas.map((l) => /De (\d{2})-(\d{2})-(\d{4}) al? (\d{2})-(\d{2})-(\d{4})/i.exec(l)).find((x) => x);
  if (saldoInicial === null || saldoFinal === null || !p) throw new Error(NAO_RECONHECIDO);

  // Um movimento pode ocupar várias linhas: data, descrição, número da operação, valor e saldo.
  const completo = new RegExp(String.raw`^(\d{2})-(\d{2})-(\d{4}) (.*?) ?(\d{8,}) ${VALOR} ${VALOR}$`);
  const transacoes: TransacaoExtrato[] = [];
  let corrente = saldoInicial;
  let atual = '';
  for (const linha of linhas) {
    if (/^\d+\/\d+$/.test(linha) || /^data descri/i.test(linha) || /^saldo final:/i.test(linha)) continue; // cabeçalho e rodapé
    if (/^\d{2}-\d{2}-\d{4}( |$)/.test(linha)) {
      if (atual) throw incompleto(atual.slice(0, 10));
      atual = linha;
    } else if (atual) atual += ` ${linha}`;
    else continue;
    const m = completo.exec(atual);
    if (!m) continue;
    const data = dataBr(m[1], m[2], m[3]);
    const valor = centavos(m[6], m[7], m[8]);
    corrente += valor;
    if (!dataValida(data) || corrente !== centavos(m[9], m[10], m[11])) throw incompleto(atual.slice(0, 10));
    transacoes.push({ id: idTransacao(m[5]), data, valor, descricao: limparDescricao(m[4]) });
    atual = '';
  }
  if (atual || corrente !== saldoFinal) throw incompleto('o fim');
  return {
    formato: 'pdf',
    cartao: false,
    transacoes: marcarRepetidos(transacoes),
    periodo: { inicio: dataBr(p[1], p[2], p[3]), fim: dataBr(p[4], p[5], p[6]) },
    saldoInicial,
    saldoFinal,
  };
}

function incompleto(onde: string): Error {
  return new Error(`Não consegui ler o PDF inteiro (parei em ${onde}): os valores não fecham com o saldo do banco. Nada foi importado.`);
}

// ------------------------------------------------------- fatura do cartão
function lerFatura(linhas: string[]): ExtratoLido {
  const v = linhas.map((l) => /^Vencimento: (\d{2})\/(\d{2})\/(\d{4})/i.exec(l)).find((x) => x);
  const iTotal = linhas.findIndex((l) => /^total a pagar/i.test(l));
  const t = iTotal < 0 ? null : new RegExp(VALOR).exec(linhas.slice(iTotal, iTotal + 2).join(' '));
  if (!v || !t) throw new Error(NAO_RECONHECIDO);
  const vencimento = dataBr(v[1], v[2], v[3]);
  const fatura = vencimento.slice(0, 7);

  const item = new RegExp(String.raw`^(\d{2})\/(\d{2}) (.+?)(?: Parcela (\d+) de (\d+))? ${VALOR}$`, 'i');
  const subtotal = new RegExp(`^Total ${VALOR}$`, 'i');
  const transacoes: TransacaoExtrato[] = [];
  let dentro = false;
  let cartao = '';
  let soma = 0;
  for (const linha of linhas) {
    if (/^detalhes de consumo/i.test(linha)) dentro = true;
    else if (/^parcele a fatura/i.test(linha)) dentro = false;
    if (!dentro) continue;
    const c = /^cart[aã]o .*\[(.+)\]/i.exec(linha);
    if (c) {
      if (c[1] !== cartao) soma = 0;
      cartao = c[1];
      continue;
    }
    const s = subtotal.exec(linha);
    if (s) {
      if (soma !== centavos(s[1], s[2], s[3])) {
        throw new Error(`Não consegui ler a fatura inteira: as compras do cartão ${cartao.slice(-4)} não somam o total dele. Nada foi importado.`);
      }
      soma = 0;
      continue;
    }
    const m = item.exec(linha);
    if (!m) continue;
    const valor = centavos(m[6], m[7], m[8]);
    // Só dia e mês: é a última vez que essa data aconteceu até o vencimento.
    let data = dataBr(m[1], m[2], v[3]);
    if (data > vencimento) data = dataBr(m[1], m[2], String(+v[3] - 1));
    if (!dataValida(data)) continue;
    const descricao = limparDescricao(m[3]);
    const pagamento = /^pagamento/.test(normalizar(descricao));
    if (!pagamento) soma += valor;
    const parcela = m[4] ? { parcela: +m[4], totalParcelas: +m[5] } : {};
    transacoes.push({
      id: idTransacao([fatura, data, valor, descricao, m[4] ?? ''].join('|')),
      data,
      valor: pagamento ? Math.abs(valor) : -valor, // compra = negativo
      descricao,
      ...parcela,
    });
  }
  // "Total a pagar" já desconta o que foi adiantado e soma o que sobrou da fatura
  // anterior. O total das compras desta fatura é sem os dois.
  const anterior = linhas.map((l) => new RegExp(`^Total da fatura de .*?${VALOR}`, 'i').exec(l)).find((x) => x);
  const pagos = transacoes.filter((x) => /^pagamento/.test(normalizar(x.descricao))).reduce((s, x) => s + x.valor, 0);
  const acerto = anterior ? pagos - centavos(anterior[1], anterior[2], anterior[3]) : 0;
  return {
    formato: 'pdf',
    cartao: true,
    transacoes: marcarRepetidos(transacoes),
    fatura,
    totalFatura: centavos(t[1], t[2], t[3]) + acerto,
    periodo: { inicio: `${somarMeses(fatura, -1)}-01`, fim: vencimento },
  };
}
