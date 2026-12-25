import { resumoDasFaturas } from './cartao';
import { mesDaData, somarMeses } from './datas';
import { formatarDinheiro } from './dinheiro';
import { dataDaOcorrencia, valeNoMes } from './recorrencias';
import { Cartao, Conta, DataISO, Lancamento, PagamentoFatura, Recorrencia } from './tipos';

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
 * - faturas em aberto: X dias antes e no dia do vencimento;
 * - opcional: contas fixas (recorrências de saída em conta) no dia.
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
}): Lembrete[] {
  const hoje = p.agora.slice(0, 10);
  const limite = somarDias(hoje, HORIZONTE_DIAS);
  const lista: Lembrete[] = [];
  const adicionar = (chave: string, dia: DataISO, titulo: string, corpo: string) => {
    const quando = `${dia}T${p.hora}`;
    if (quando > p.agora && dia <= limite) lista.push({ id: idNumerico(chave), quando, titulo, corpo });
  };
  for (const c of p.cartoes) {
    for (const f of resumoDasFaturas(c, p.lancamentos, p.pagamentos, hoje)) {
      if (f.situacao === 'paga' || f.total <= 0 || f.vencimento < hoje) continue;
      const valor = formatarDinheiro(f.total);
      if (p.diasAntes > 0) {
        adicionar(
          `${c.id}|${f.fatura}|antes`,
          somarDias(f.vencimento, -p.diasAntes),
          `Fatura ${c.nome} vence em ${p.diasAntes} dia(s)`,
          `${valor} · vencimento ${br(f.vencimento)}`,
        );
      }
      adicionar(`${c.id}|${f.fatura}|dia`, f.vencimento, `Fatura ${c.nome} vence hoje`, `${valor} · marque como paga no app`);
    }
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
