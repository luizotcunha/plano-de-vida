import { DiferencaFatura, ResumoFatura } from './cartao';
import { formatarDinheiro } from './dinheiro';
import { CustoCredito } from './gastos';
import { CategoriaFora } from './indicadores';
import { SituacaoMeta } from './metas';
import { ContaNegativa, Previsao } from './previsao';
import { Cartao, Centavos, DataISO, Lancamento, MesISO } from './tipos';

export type NivelAviso = 'grave' | 'atencao' | 'info';

export interface Aviso {
  /** Estável enquanto o motivo for o mesmo (é a chave para adiar). */
  id: string;
  nivel: NivelAviso;
  icone: string;
  texto: string;
  acao: { rotulo: string; rota?: string; parametros?: Record<string, string>; copia?: true };
  /** Por quantos dias "Lembrar depois" esconde. Avisos graves não têm. */
  adiarDias?: number;
}

export interface ParametrosAvisos {
  hoje: DataISO;
  faturas: readonly (ResumoFatura & { cartao: Cartao })[];
  diferencas: readonly DiferencaFatura[];
  limites: readonly { cartao: Cartao; limite: Centavos; usado: Centavos }[];
  previsao: Previsao;
  contasNegativas: readonly ContaNegativa[];
  metas: readonly SituacaoMeta[];
  configurado: boolean;
  diasDesdeCopia: number | null;
  aporteMensal?: Centavos;
  foraDoNormal?: readonly CategoriaFora[];
  semCategoria?: { mes: MesISO; quantos: number } | null;
  duplicados?: readonly (readonly [Lancamento, Lancamento])[];
  /** Cobranças mensais que não são recorrentes. */
  assinaturas?: { quantas: number; total: Centavos };
  /** Custo do crédito no mês atual. */
  credito?: CustoCredito;
}

const DIAS_VENCENDO = 5;
const DIAS_PADRAO = 7;
/** Saldo negativo dentro deste prazo é grave; mais longe, só atenção. */
const DIAS_NEGATIVO_GRAVE = 60;
const LIMITE_ALERTA = 0.8;
/** Pix no crédito a partir deste valor no mês é avisado; juros e taxas, sempre. */
const MINIMO_PIX_CREDITO = 5000;
/** Dos avisos que podem ser muitos, só os primeiros. */
const MAX_POR_TIPO = 2;
const ORDEM: Record<NivelAviso, number> = { grave: 0, atencao: 1, info: 2 };

/** Lista "Atenção": só o que pede ação, do mais grave para o informativo. */
export function montarAvisos(p: ParametrosAvisos): Aviso[] {
  const lista: Aviso[] = [
    ...avisosDeFaturas(p),
    ...avisosDeSaldo(p),
    ...avisosDeLimite(p),
    ...avisosDeMetas(p),
    ...avisosDeLancamentos(p),
  ];
  if (p.configurado && (p.diasDesdeCopia === null || p.diasDesdeCopia > 30)) {
    lista.push({
      id: 'copia',
      nivel: 'info',
      icone: 'backup',
      texto: p.diasDesdeCopia === null ? 'Você ainda não baixou nenhuma cópia dos dados.' : `Sua última cópia foi há ${p.diasDesdeCopia} dias.`,
      acao: { rotulo: 'Baixar cópia agora', copia: true },
      adiarDias: DIAS_PADRAO,
    });
  }
  return lista.sort((a, b) => ORDEM[a.nivel] - ORDEM[b.nivel]); // estável: mantém a ordem dentro do nível
}

function avisosDeFaturas(p: ParametrosAvisos): Aviso[] {
  const lista: Aviso[] = [];
  const abertas = p.faturas.filter((f) => f.situacao !== 'paga' && f.restante > 0).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  for (const f of abertas) {
    const dias = diasEntre(p.hoje, f.vencimento);
    const chave = `${f.cartao.id}-${f.fatura}`;
    const valor = formatarDinheiro(f.restante);
    if (dias < 0) {
      lista.push({
        id: `vencida-${chave}`,
        nivel: 'grave',
        icone: 'warning',
        texto: `Fatura ${f.cartao.nome} de ${valor} venceu há ${plural(-dias, 'dia')} (${br(f.vencimento)}). Se já pagou, marque como paga.`,
        acao: { rotulo: 'Pagar', rota: '/cartoes' },
      });
    } else if (dias <= DIAS_VENCENDO) {
      lista.push({
        id: `fatura-${chave}`,
        nivel: dias === 0 ? 'grave' : 'atencao',
        icone: 'credit_card',
        texto: `Fatura ${f.cartao.nome} de ${valor} vence ${dias === 0 ? 'hoje' : `em ${plural(dias, 'dia')}`} (${br(f.vencimento)})`,
        acao: { rotulo: 'Pagar', rota: '/cartoes' },
        adiarDias: dias === 0 ? undefined : 2,
      });
    } else if (f.situacao === 'fechada') {
      lista.push({
        id: `fechou-${chave}`,
        nivel: 'info',
        icone: 'credit_card',
        texto: `Fatura ${f.cartao.nome} fechou em ${valor}. Confira com o banco e ajuste se for diferente.`,
        acao: { rotulo: 'Conferir', rota: '/cartoes' },
        adiarDias: 30,
      });
    }
  }
  for (const d of p.diferencas) {
    lista.push({
      id: `dif-${d.cartaoId}-${d.fatura}`,
      nivel: 'grave',
      icone: 'warning',
      texto: 'Fatura paga com diferença de compras chegadas depois',
      acao: { rotulo: 'Resolver', rota: '/cartoes' },
    });
  }
  return lista;
}

function avisosDeSaldo(p: ParametrosAvisos): Aviso[] {
  const lista: Aviso[] = [];
  const { seguroParaGastar: seguro, primeiroNegativo: negativo } = p.previsao;
  const acao = { rotulo: 'Ver previsão', rota: '/previsao' };
  if (seguro.valor < 0) {
    // Já inclui o primeiro dia negativo: um aviso só.
    lista.push({
      id: `seguro-${seguro.ate}`,
      nivel: 'grave',
      icone: 'trending_down',
      texto: `Faltam ${formatarDinheiro(-seguro.valor)} para os compromissos até ${br(seguro.ate)}${seguro.temEntrada ? ', a próxima entrada' : ''}.`,
      acao,
    });
  } else if (negativo) {
    const grave = diasEntre(p.hoje, negativo.data) <= DIAS_NEGATIVO_GRAVE;
    lista.push({
      id: `neg-${negativo.data.slice(0, 7)}`,
      nivel: grave ? 'grave' : 'atencao',
      icone: 'trending_down',
      texto: `Saldo previsto fica negativo em ${br(negativo.data)} (${formatarDinheiro(negativo.saldo)})`,
      acao,
      adiarDias: grave ? undefined : DIAS_PADRAO,
    });
  }
  const totalNegativoEm = seguro.valor < 0 ? (negativo?.data ?? p.hoje) : negativo?.data;
  for (const c of p.contasNegativas) {
    // Com o total também negativo não há de onde transferir: vale o aviso acima.
    if (totalNegativoEm && totalNegativoEm <= c.data) continue;
    lista.push({
      id: `conta-${c.conta.id}-${c.data.slice(0, 7)}`,
      nivel: 'grave',
      icone: 'compare_arrows',
      texto:
        c.data <= p.hoje
          ? `${c.conta.nome} está negativa (${formatarDinheiro(c.saldo)}). Há saldo em outra conta para transferir.`
          : `${c.conta.nome} fica negativa em ${br(c.data)} (${formatarDinheiro(c.saldo)}). Transfira de outra conta antes.`,
      acao: { rotulo: 'Lançar', rota: '/lancar' },
    });
  }
  return lista;
}

function avisosDeLimite(p: ParametrosAvisos): Aviso[] {
  const lista: Aviso[] = [];
  for (const { cartao, limite, usado } of p.limites) {
    if (limite <= 0 || usado < limite * LIMITE_ALERTA) continue;
    const estourou = usado > limite;
    lista.push({
      id: `limite-${cartao.id}-${estourou ? 'estourou' : 'perto'}`,
      nivel: estourou ? 'grave' : 'atencao',
      icone: 'credit_card',
      texto: estourou
        ? `${cartao.nome} passou do limite em ${formatarDinheiro(usado - limite)} (conta as parcelas futuras)`
        : `${cartao.nome} usou ${Math.floor((usado / limite) * 100)}% do limite; restam ${formatarDinheiro(limite - usado)}`,
      acao: { rotulo: 'Ver cartão', rota: '/cartoes' },
      adiarDias: estourou ? undefined : DIAS_PADRAO,
    });
  }
  return lista;
}

function avisosDeMetas(p: ParametrosAvisos): Aviso[] {
  const lista: Aviso[] = p.metas
    .filter((m) => m.vencida && m.falta > 0)
    .map((m) => ({
      id: `meta-${m.meta.id}-${m.meta.prazo}`,
      nivel: 'atencao',
      icone: 'flag',
      texto: `O prazo da meta ${m.meta.nome} passou (${br(m.meta.prazo)}) e faltam ${formatarDinheiro(m.falta)}. Escolha um novo prazo.`,
      acao: { rotulo: 'Rever meta', rota: '/metas' },
      adiarDias: DIAS_PADRAO,
    }));
  const aporte = p.aporteMensal ?? 0;
  const porMes = Math.round(p.metas.filter((m) => !m.vencida).reduce((s, m) => s + m.porMes, 0));
  if (aporte > 0 && porMes > aporte) {
    lista.push({
      id: 'metas-aporte',
      nivel: 'atencao',
      icone: 'flag',
      texto: `As metas pedem ${formatarDinheiro(porMes)} por mês e o aporte é de ${formatarDinheiro(aporte)}. Aumente o prazo de alguma ou o aporte.`,
      acao: { rotulo: 'Ver metas', rota: '/metas' },
      adiarDias: 30,
    });
  }
  return lista;
}

function avisosDeLancamentos(p: ParametrosAvisos): Aviso[] {
  const mes = p.hoje.slice(0, 7);
  const lista: Aviso[] = (p.foraDoNormal ?? []).slice(0, MAX_POR_TIPO).map((c) => ({
    id: `categoria-${c.categoriaId}-${mes}`,
    nivel: 'atencao',
    icone: 'trending_up',
    texto: `${c.nome}: ${formatarDinheiro(c.valor)} neste mês, ${Math.round((c.valor / c.media - 1) * 100)}% acima da sua média (${formatarDinheiro(c.media)})`,
    acao: { rotulo: 'Ver gastos', rota: '/extrato', parametros: { mes, categoria: c.categoriaId } },
    adiarDias: 31,
  }));
  for (const [a, b] of (p.duplicados ?? []).slice(0, MAX_POR_TIPO)) {
    lista.push({
      id: `duplicado-${a.id}-${b.id}`,
      nivel: 'atencao',
      icone: 'content_copy',
      texto: `${a.contaId === b.contaId ? 'Lançado duas vezes?' : 'O mesmo gasto na conta e no cartão?'} ${a.descricao || b.descricao || 'Lançamento'} de ${formatarDinheiro(Math.abs(a.valor))} em ${br(a.data)}`,
      acao: { rotulo: 'Conferir', rota: '/extrato', parametros: { mes: a.data.slice(0, 7) } },
      adiarDias: 365,
    });
  }
  const c = p.credito;
  if (c && (c.encargos > 0 || c.pixNoCredito >= MINIMO_PIX_CREDITO)) {
    const partes = [
      ...(c.encargos > 0 ? [`${formatarDinheiro(c.encargos)} em juros e taxas do cartão`] : []),
      ...(c.pixNoCredito > 0 ? [`${formatarDinheiro(c.pixNoCredito)} em Pix no crédito`] : []),
    ];
    lista.push({
      id: `credito-${c.mes}`,
      nivel: 'atencao',
      icone: 'credit_card',
      texto: `Este mês: ${partes.join(' e ')}. ${partes.length > 1 ? 'Os dois encarecem' : 'Isso encarece'} suas compras.`,
      acao: { rotulo: 'Ver custo', rota: '/gastos' },
      adiarDias: 31,
    });
  }
  if (p.assinaturas?.quantas) {
    const { quantas, total } = p.assinaturas;
    lista.push({
      id: 'assinaturas',
      nivel: 'info',
      icone: 'subscriptions',
      texto: `${quantas === 1 ? '1 cobrança mensal' : `${quantas} cobranças mensais`} (${formatarDinheiro(total)}) não ${quantas === 1 ? 'está' : 'estão'} na previsão.`,
      acao: { rotulo: 'Ver assinaturas', rota: '/gastos' },
      adiarDias: 31,
    });
  }
  if (p.semCategoria) {
    const { mes: mesSem, quantos } = p.semCategoria;
    lista.push({
      id: `sem-categoria-${mesSem}`,
      nivel: 'info',
      icone: 'rule',
      texto: `${plural(quantos, 'lançamento')} sem categoria em ${mesSem.split('-').reverse().join('/')}`,
      acao: { rotulo: 'Classificar', rota: '/extrato', parametros: { mes: mesSem, categoria: 'sem' } },
      adiarDias: DIAS_PADRAO,
    });
  }
  return lista;
}

export function diasEntre(de: DataISO, ate: DataISO): number {
  return Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);
}
function br(data: DataISO): string {
  return data.split('-').reverse().join('/');
}
function plural(n: number, palavra: string): string {
  return `${n} ${palavra}${n === 1 ? '' : 's'}`;
}
