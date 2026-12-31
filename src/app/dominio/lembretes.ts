import { resumoDasFaturas } from './cartao';
import { mesDaData, somarMeses } from './datas';
import { formatarDinheiro } from './dinheiro';
import { dataDaOcorrencia, valeNoMes } from './recorrencias';
import { Cartao, Centavos, Conta, DataISO, Lancamento, PagamentoFatura, Recorrencia } from './tipos';

export interface Lembrete {
  /** ID numérico estável (o Android exige inteiro). */
  id: number;
  /** Data e hora local, AAAA-MM-DDTHH:mm. */
  quando: string;
  titulo: string;
  corpo: string;
}

const HORIZONTE_DIAS = 62;

/**
 * Lembretes de vencimento (notificação local, sem servidor):
 * - faturas em aberto: X dias antes, no dia do vencimento e, se passou sem
 *   pagar, no próximo horário depois dele;
 * - saldo previsto negativo: X dias antes (ou no próximo horário);
 * - opcionais: contas fixas no dia; fatura que fecha amanhã; dia de receber;
 *   quanto dá para gastar por dia (quartas); conferência da semana (domingos)
 *   e resumo do mês (dia 1º).
 * Só lembretes futuros, até ~2 meses.
 */
export function agendaDeLembretes(p: {
  agora: string; // AAAA-MM-DDTHH:mm local
  cartoes: readonly Cartao[];
  contas: readonly Conta[];
  lancamentos: readonly Lancamento[];
  pagamentos: readonly PagamentoFatura[];
  recorrencias: readonly Recorrencia[];
  diasAntes: number;
  hora: string; // HH:mm
  incluirContasFixas: boolean;
  /** Primeiro dia com saldo previsto negativo, se houver. */
  negativo?: { data: DataISO; saldo: Centavos } | null;
  avisarFechamento?: boolean;
  avisarEntradas?: boolean;
  /** Conferência semanal e resumo do mês. */
  resumos?: boolean;
  /** Seguro para gastar até a próxima entrada: vira "R$ X por dia" no meio da semana. */
  porDia?: { valor: Centavos; ate: DataISO } | null;
}): Lembrete[] {
  const hoje = p.agora.slice(0, 10);
  const limite = somarDias(hoje, HORIZONTE_DIAS);
  const lista: Lembrete[] = [];
  const adicionar = (chave: string, dia: DataISO, titulo: string, corpo: string) => {
    const quando = `${dia}T${p.hora}`;
    if (quando > p.agora && dia <= limite) lista.push({ id: idNumerico(chave), quando, titulo, corpo });
  };
  /** Primeiro dia, a partir do pedido, cujo horário ainda não passou. */
  const proximoHorario = (dia: DataISO) => (`${dia}T${p.hora}` > p.agora ? dia : `${hoje}T${p.hora}` > p.agora ? hoje : somarDias(hoje, 1));
  for (const c of p.cartoes) {
    for (const f of resumoDasFaturas(c, p.lancamentos, p.pagamentos, hoje)) {
      if (f.situacao === 'paga' || f.restante <= 0) continue;
      const valor = formatarDinheiro(f.restante);
      if (p.avisarFechamento && f.situacao === 'aberta') {
        adicionar(`${c.id}|${f.fatura}|fecha`, somarDias(f.fechamento, -1), `Fatura ${c.nome} fecha amanhã`, `Por enquanto, ${valor}. O que você comprar a partir de amanhã fica para a próxima`);
      }
      if (p.diasAntes > 0) {
        adicionar(
          `${c.id}|${f.fatura}|antes`,
          somarDias(f.vencimento, -p.diasAntes),
          `Fatura ${c.nome} vence em ${p.diasAntes} dia(s)`,
          `${valor} · vencimento ${br(f.vencimento)}`,
        );
      }
      adicionar(`${c.id}|${f.fatura}|dia`, f.vencimento, `Fatura ${c.nome} vence hoje`, `${valor} · marque como paga no app`);
      adicionar(`${c.id}|${f.fatura}|vencida`, proximoHorario(somarDias(f.vencimento, 1)), `Fatura ${c.nome} venceu e está em aberto`, `${valor} · venceu em ${br(f.vencimento)}. Se já pagou, marque no app`);
    }
  }
  if (p.negativo) {
    adicionar(
      'saldo-negativo',
      proximoHorario(somarDias(p.negativo.data, -Math.max(1, p.diasAntes))),
      'Saldo previsto vai ficar negativo',
      `${formatarDinheiro(p.negativo.saldo)} em ${br(p.negativo.data)}`,
    );
  }
  if (p.incluirContasFixas) {
    const contasCorrente = new Set(p.contas.filter((c) => c.tipo === 'conta').map((c) => c.id));
    for (const r of p.recorrencias) {
      if (r.tipo !== 'saida' || !contasCorrente.has(r.contaId)) continue;
      for (let m = mesDaData(hoje); m <= mesDaData(limite); m = somarMeses(m, 1)) {
        if (!valeNoMes(r, m)) continue;
        adicionar(`${r.id}|${m}`, dataDaOcorrencia(r, m), `Conta: ${r.descricao}`, `${formatarDinheiro(r.valor)} vence hoje`);
      }
    }
  }
  if (p.avisarEntradas) {
    const contas = new Set(p.contas.filter((c) => c.tipo === 'conta').map((c) => c.id));
    for (const r of p.recorrencias) {
      if (r.tipo !== 'entrada' || !contas.has(r.contaId)) continue;
      for (let m = mesDaData(hoje); m <= mesDaData(limite); m = somarMeses(m, 1)) {
        if (valeNoMes(r, m)) adicionar(`${r.id}|${m}`, dataDaOcorrencia(r, m), `Dia de receber: ${r.descricao}`, `Previsto ${formatarDinheiro(r.valor)}. Confira se caiu esse valor`);
      }
    }
  }
  for (let dia = hoje; dia <= limite; dia = somarDias(dia, 1)) {
    const semana = new Date(`${dia}T12:00:00Z`).getUTCDay();
    if (p.porDia && p.porDia.valor > 0 && semana === 3 && dia < p.porDia.ate) {
      const dias = Math.round((Date.parse(p.porDia.ate) - Date.parse(dia)) / 86_400_000);
      adicionar(`por-dia|${dia}`, dia, `Dá para gastar ${formatarDinheiro(Math.floor(p.porDia.valor / dias))} por dia`, `Até ${br(p.porDia.ate)}, pelo que está lançado. Abra o app para atualizar`);
    }
    if (p.resumos && semana === 0) adicionar(`semana|${dia}`, dia, 'Conferir a semana', 'Lance ou importe os gastos para seus números ficarem certos');
    if (p.resumos && dia.endsWith('-01')) adicionar(`mes|${dia}`, dia, 'O mês fechou', 'Veja no Dashboard quanto entrou, quanto saiu e o que mudou');
  }
  return lista.sort((a, b) => a.quando.localeCompare(b.quando));
}

function somarDias(data: DataISO, dias: number): DataISO {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function br(data: DataISO): string {
  return data.split('-').reverse().join('/');
}

/** Hash para inteiro positivo de 31 bits. */
export function idNumerico(chave: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < chave.length; i++) h = Math.imul(h ^ chave.charCodeAt(i), 16777619);
  return (h >>> 1) || 1;
}
