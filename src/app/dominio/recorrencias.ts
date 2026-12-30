import { faturaSugerida } from './cartao';
import { dataNoMes, diferencaMeses, mesDaData, somarMeses } from './datas';
import { DESCRICAO_AJUSTE_FATURA } from './conferencia';
import { ajustarDiaUtil } from './dias-uteis';
import { chaveDescricao } from './texto';
import { ativo, Cartao, Centavos, Conta, DataISO, Lancamento, MesISO, PagamentoFatura, Recorrencia } from './tipos';

/** A recorrência vale no mês? (ativa, depois do início e até o fim). */
export function valeNoMes(r: Recorrencia, mes: MesISO): boolean {
  return ativo(r) && r.ativa && mes >= r.inicio && (r.fim == null || mes <= r.fim);
}

/**
 * Data da ocorrência do mês (último dia se o mês for menor), levada ao dia útil
 * anterior ou ao próximo se configurado. Pode cair no mês vizinho (ex.: dia 1º num
 * domingo com "dia útil anterior" vai para o fim do mês anterior).
 */
export function dataDaOcorrencia(r: Pick<Recorrencia, 'dia' | 'diaUtil'>, mes: MesISO): DataISO {
  return ajustarDiaUtil(dataNoMes(mes, r.dia), r.diaUtil);
}

/** Próxima ocorrência a partir de hoje (inclusive), ou nulo se já acabou. */
export function proximaOcorrencia(r: Recorrencia, hoje: DataISO): DataISO | null {
  let mes = somarMeses(mesDaData(hoje), -1);
  if (mes < r.inicio) mes = r.inicio;
  for (let i = 0; i < 3 && (r.fim == null || mes <= r.fim); i++, mes = somarMeses(mes, 1)) {
    const d = dataDaOcorrencia(r, mes);
    if (d >= hoje) return d;
  }
  return null;
}

/** ID fixo da ocorrência: dois aparelhos offline geram o mesmo documento. */
export function idOcorrencia(r: Recorrencia, mes: MesISO): string {
  return `${r.id}_${mes}`;
}

export type DadosOcorrencia = Omit<Lancamento, 'id'> & { id: string; criadoEm: string };

/** O lançamento que a recorrência gera no mês (ID e criadoEm fixos). */
export function dadosDaOcorrencia(r: Recorrencia, mes: MesISO, conta: Conta | undefined, pagamentos: readonly PagamentoFatura[]): DadosOcorrencia {
  const data = dataDaOcorrencia(r, mes);
  return {
    id: idOcorrencia(r, mes),
    criadoEm: `${data}T00:00:00.000Z`,
    tipo: r.tipo,
    data,
    valor: r.valor,
    contaId: r.contaId,
    contaDestinoId: null,
    categoriaId: r.tipo === 'aporte' ? null : (r.categoriaId ?? null),
    destinoAporte: r.tipo === 'aporte' ? (r.destinoAporte ?? null) : null,
    metaId: r.tipo === 'aporte' && r.destinoAporte === 'meta' ? (r.metaId ?? null) : null,
    descricao: r.descricao,
    grupoId: null,
    parcela: null,
    totalParcelas: null,
    fatura: conta?.tipo === 'cartao' ? faturaSugerida(conta as Cartao, data, pagamentos) : null,
    recorrenciaId: r.id,
    importadoId: null,
  };
}

/**
 * Lançamentos previstos das recorrências que caem no mês (pela data, já com o
 * ajuste de dia útil) e ainda não foram criados. Uma ocorrência ajustada ou
 * pulada (excluída) já existe como documento e não aparece aqui.
 */
export function previstasNoMes(params: {
  recorrencias: readonly Recorrencia[];
  mes: MesISO;
  idsExistentes: ReadonlySet<string>;
  contas: readonly Conta[];
  pagamentos: readonly PagamentoFatura[];
}): DadosOcorrencia[] {
  const lista: DadosOcorrencia[] = [];
  for (const r of params.recorrencias) {
    for (const m of [somarMeses(params.mes, -1), params.mes, somarMeses(params.mes, 1)]) {
      if (!valeNoMes(r, m) || params.idsExistentes.has(idOcorrencia(r, m))) continue;
      if (mesDaData(dataDaOcorrencia(r, m)) !== params.mes) continue;
      lista.push(dadosDaOcorrencia(r, m, params.contas.find((c) => c.id === r.contaId), params.pagamentos));
    }
  }
  return lista.sort((a, b) => a.data.localeCompare(b.data) || a.descricao!.localeCompare(b.descricao!, 'pt-BR'));
}

/**
 * Lançamentos a criar para as recorrências, do mês seguinte ao último
 * gerado até o mês atual (inclusive). Ocorrências já existentes (inclusive
 * na lixeira) não são recriadas. criadoEm é fixo, para que dois aparelhos
 * gravem exatamente o mesmo documento.
 */
export function ocorrenciasAGerar(params: {
  recorrencias: readonly Recorrencia[];
  hoje: DataISO;
  idsExistentes: ReadonlySet<string>;
  contas: readonly Conta[];
  pagamentos: readonly PagamentoFatura[];
}): { lancamentos: DadosOcorrencia[]; ultimoGerado: Map<string, MesISO> } {
  const mesAtual = mesDaData(params.hoje);
  const lancamentos: DadosOcorrencia[] = [];
  const ultimoGerado = new Map<string, MesISO>();
  for (const r of params.recorrencias) {
    if (!ativo(r) || !r.ativa) continue;
    let mes = r.ultimoMesGerado ? somarMeses(r.ultimoMesGerado, 1) : r.inicio;
    if (mes < r.inicio) mes = r.inicio;
    const conta = params.contas.find((c) => c.id === r.contaId);
    let gerou = false;
    // Com "dia útil anterior", a do mês que vem pode cair ainda neste mês.
    const proximo = somarMeses(mesAtual, 1);
    const limite = dataDaOcorrencia(r, proximo) <= params.hoje ? proximo : mesAtual;
    for (; mes <= limite && (r.fim == null || mes <= r.fim); mes = somarMeses(mes, 1)) {
      gerou = true;
      const id = idOcorrencia(r, mes);
      if (params.idsExistentes.has(id)) continue;
      lancamentos.push(dadosDaOcorrencia(r, mes, conta, params.pagamentos));
    }
    if (gerou) {
      const ultimo = r.fim != null && r.fim < limite ? r.fim : limite;
      if (!r.ultimoMesGerado || ultimo > r.ultimoMesGerado) ultimoGerado.set(r.id, ultimo);
    }
  }
  return { lancamentos, ultimoGerado };
}

/** Valor mensal das recorrências ativas por tipo (para a lista de assinaturas). */
export function totalMensalRecorrencias(recorrencias: readonly Recorrencia[], mes: MesISO): Record<'entrada' | 'saida' | 'aporte', Centavos> {
  const total = { entrada: 0, saida: 0, aporte: 0 };
  for (const r of recorrencias) if (valeNoMes(r, mes)) total[r.tipo] += r.valor;
  return total;
}

export interface SugestaoRecorrencia {
  descricao: string;
  contaId: string;
  categoriaId: string | null;
  valor: Centavos;
  dia: number;
  meses: MesISO[];
}

/**
 * Detecta saídas que se repetem todo mês e ainda não são recorrências:
 * mesma descrição (sem números) e conta, em pelo menos 3 meses seguidos
 * terminando no mês atual ou no anterior, com valor parecido (±10%).
 */
export function detectarRecorrentes(
  lancamentos: readonly Lancamento[],
  recorrencias: readonly Recorrencia[],
  hoje: DataISO,
): SugestaoRecorrencia[] {
  const mesAtual = mesDaData(hoje);
  const jaRecorrentes = new Set(recorrencias.filter(ativo).map((r) => `${r.contaId}|${chaveDescricao(r.descricao)}`));
  const grupos = new Map<string, Lancamento[]>();
  for (const l of lancamentos) {
    if (!ativo(l) || l.tipo !== 'saida' || l.recorrenciaId || l.totalParcelas || l.valor <= 0 || !l.descricao || l.descricao === DESCRICAO_AJUSTE_FATURA) continue;
    const chave = `${l.contaId}|${chaveDescricao(l.descricao)}`;
    if (!chaveDescricao(l.descricao) || jaRecorrentes.has(chave)) continue;
    const g = grupos.get(chave) ?? [];
    g.push(l);
    grupos.set(chave, g);
  }
  const sugestoes: SugestaoRecorrencia[] = [];
  for (const g of grupos.values()) {
    const porMes = new Map<MesISO, Lancamento>();
    for (const l of g.sort((a, b) => a.data.localeCompare(b.data))) porMes.set(mesDaData(l.data), l);
    const meses = [...porMes.keys()].sort();
    // sequência de meses seguidos terminando no fim
    const seq: MesISO[] = [meses[meses.length - 1]];
    for (let i = meses.length - 2; i >= 0 && diferencaMeses(meses[i], seq[0]) === 1; i--) seq.unshift(meses[i]);
    if (seq.length < 3 || diferencaMeses(seq[seq.length - 1], mesAtual) > 1) continue;
    const valores = seq.map((m) => porMes.get(m)!.valor);
    const ultimo = valores[valores.length - 1];
    if (valores.some((v) => Math.abs(v - ultimo) > ultimo * 0.1)) continue;
    const ref = porMes.get(seq[seq.length - 1])!;
    sugestoes.push({
      descricao: ref.descricao!,
      contaId: ref.contaId,
      categoriaId: ref.categoriaId ?? null,
      valor: ultimo,
      dia: Number(ref.data.slice(8, 10)),
      meses: seq,
    });
  }
  return sugestoes.sort((a, b) => b.valor - a.valor);
}
