import { computed, inject, Injectable, signal } from '@angular/core';
import { Relogio } from '../core/relogio';
import {
  Cartao,
  classesSomam100,
  contasQueFicamNegativas,
  despesasPorMes,
  diferencasEmFaturasPagas,
  dividirAporte,
  mesDaData,
  MesISO,
  ParametrosCategorias,
  ParametrosMes,
  previstasQuePesamNoMes,
  realizadoPorCategoria,
  totalPrevistoDoMes,
  gastoMedioMensal,
  investimentosAtuais,
  ParametrosProjecao,
  preverSaldo,
  patrimonioLiquidoHoje,
  reservaAtual,
  resumoDasFaturas,
  saldosDasContas,
  situacaoDasMetas,
} from '../dominio';
import { Dados } from './dados';
import { MeusNumeros } from './meus-numeros';

/**
 * Valores derivados dos dados (calculados, nunca gravados), usados pelo
 * painel e pela projeção.
 */
@Injectable({ providedIn: 'root' })
export class Visao {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly numeros = inject(MeusNumeros);

  hoje(): string {
    return this.relogio.hoje();
  }

  readonly despesasPorMes = computed(() =>
    despesasPorMes(this.dados.contas(), this.dados.lancamentos(), this.dados.pagamentosFatura()),
  );

  readonly gastoMedio = computed(() => {
    const p = this.dados.perfil();
    const g = gastoMedioMensal({
      hoje: this.hoje(),
      inicioUso: p?.inicioUso ?? this.hoje(),
      gastoMedioManual: p?.gastoMedioManual ?? 0,
      despesasPorMes: this.despesasPorMes(),
    });
    // Com histórico, vale o mês típico: o mesmo número em todas as telas.
    const t = this.numeros.tipico();
    return g.origem === 'historico' && t ? { ...g, valor: t.gasto, meses: t.meses.length } : g;
  });

  readonly saldos = computed(() =>
    saldosDasContas(this.dados.contas(), this.dados.lancamentos(), this.dados.pagamentosFatura(), this.hoje()),
  );
  readonly totalContas = computed(() => this.saldos().reduce((s, x) => s + x.saldo, 0));

  readonly reserva = computed(() => reservaAtual(this.dados.patrimonio(), this.dados.lancamentos(), this.hoje()));
  readonly investimentos = computed(() =>
    investimentosAtuais(this.dados.patrimonio(), this.dados.lancamentos(), this.hoje()),
  );
  readonly reservaIdeal = computed(() => this.gastoMedio().valor * (this.dados.perfil()?.mesesReserva ?? 0));

  readonly metas = computed(() =>
    situacaoDasMetas(
      this.dados.metas(),
      this.dados.lancamentos(),
      this.hoje(),
      this.dados.perfil()?.cenarios.base.inflacao ?? 0,
    ),
  );
  readonly totalMensalMetas = computed(() => this.metas().reduce((s, m) => s + m.porMes, 0));

  readonly divisaoAporte = computed(() => {
    const p = this.dados.perfil();
    if (!p || !classesSomam100(p.classes)) return null;
    return dividirAporte({
      aporte: p.aporteMensal,
      pctReserva: p.pctReserva,
      gastoMedio: this.gastoMedio().valor,
      mesesReserva: p.mesesReserva,
      reservaAtual: this.reserva(),
      totalMensalMetas: this.totalMensalMetas(),
      classes: p.classes,
    });
  });

  /** Faturas em aberto (não pagas) de todos os cartões. */
  readonly faturasEmAberto = computed(() => {
    const hoje = this.hoje();
    return (this.dados.cartoes() as Cartao[]).flatMap((cartao) =>
      resumoDasFaturas(cartao, this.dados.lancamentos(), this.dados.pagamentosFatura(), hoje)
        .filter((f) => f.situacao !== 'paga' && f.restante !== 0)
        .map((f) => ({ cartao, ...f })),
    );
  });

  readonly diferencasFaturas = computed(() =>
    diferencasEmFaturasPagas(this.dados.cartoes() as Cartao[], this.dados.lancamentos(), this.dados.pagamentosFatura()),
  );

  readonly patrimonioLiquido = computed(() =>
    patrimonioLiquidoHoje({
      itens: this.dados.patrimonio(),
      reservaAtual: this.reserva(),
      investimentosAtuais: this.investimentos(),
      saldosContas: this.totalContas(),
      faturasEmAberto: this.faturasEmAberto().reduce((s, f) => s + f.restante, 0),
    }),
  );

  /** Parâmetros da projeção a partir do perfil e da situação atual. */
  readonly parametrosProjecao = computed<ParametrosProjecao | null>(() => {
    const p = this.dados.perfil();
    if (!p) return null;
    return {
      idade: p.idade,
      idadeAlvo: p.idadeAlvo,
      anoBase: p.anoBase,
      aporteMensal: p.aporteMensal,
      crescimentoAporte: p.crescimentoAporte,
      rendaDesejada: p.rendaDesejada,
      taxaRetirada: p.taxaRetirada,
      classes: p.classes,
      reserva: this.reserva(),
      investimentos: this.investimentos(),
      guardadoMetas: this.metas().reduce((s, m) => s + m.guardado, 0),
      metas: this.metas().map((m) => ({ prazo: m.meta.prazo, porMes: m.porMes })),
    };
  });

  private parametrosDoMes(mes: MesISO): ParametrosMes {
    return {
      mes,
      hoje: this.hoje(),
      contas: this.dados.contas(),
      lancamentos: this.dados.lancamentos(),
      pagamentos: this.dados.pagamentosFatura(),
      recorrencias: this.dados.recorrencias(),
      idsExistentes: new Set(this.dados.todos('lancamentos').map((l) => l.id)),
    };
  }

  /** Como o mês deve fechar (Início e Extrato mostram o mesmo número). */
  previstoNoMes(mes: MesISO) {
    return totalPrevistoDoMes(this.parametrosDoMes(mes));
  }

  /** Lançamentos mais as recorrentes ainda não lançadas que pesam no mês. */
  lancamentosComPrevistas(mes: MesISO) {
    return [...this.dados.lancamentos(), ...previstasQuePesamNoMes(this.parametrosDoMes(mes))];
  }

  /** Maiores gastos do mês por categoria, com as recorrentes previstas (pct em relação ao maior). */
  maioresCategorias(mes: MesISO, quantas: number) {
    const linhas = realizadoPorCategoria(mes, this.dados.categorias(), this.dados.contas(), this.lancamentosComPrevistas(mes), this.dados.pagamentosFatura())
      .filter((l) => l.tipo === 'saida' && l.realizado > 0)
      .slice(0, quantas);
    const maior = Math.max(1, ...linhas.map((l) => l.realizado));
    return linhas.map((l) => ({ ...l, pct: Math.max(2, (l.realizado / maior) * 100) }));
  }

  /** Previsão do saldo das contas nos próximos 12 meses. */
  readonly previsao = computed(() =>
    preverSaldo({
      hoje: this.hoje(),
      meses: 12,
      saldoAtual: this.totalContas(),
      contas: this.dados.contas(),
      lancamentos: this.dados.lancamentos(),
      pagamentos: this.dados.pagamentosFatura(),
      recorrencias: this.dados.recorrencias(),
      categorias: this.dados.categorias(),
    }),
  );

  /** Contas que ficam negativas nos próximos 45 dias, mesmo com o total positivo. */
  readonly contasNegativas = computed(() => {
    const hoje = this.hoje();
    return contasQueFicamNegativas({
      hoje,
      ate: new Date(Date.parse(hoje) + 45 * 86_400_000).toISOString().slice(0, 10),
      saldos: this.saldos(),
      eventos: this.previsao().eventos,
      lancamentos: this.dados.lancamentos(),
    });
  });

  readonly parametrosCategorias = computed<ParametrosCategorias>(() => ({
    hoje: this.hoje(),
    inicioUso: this.dados.perfil()?.inicioUso ?? this.hoje(),
    categorias: this.dados.categorias(),
    contas: this.dados.contas(),
    lancamentos: this.dados.lancamentos(),
    pagamentos: this.dados.pagamentosFatura(),
  }));

  /** Patrimônio líquido gravado a cada mês (últimos 24), com o valor de agora no mês atual. */
  readonly evolucaoPatrimonio = computed(() => {
    const atual = mesDaData(this.hoje());
    const passados = (this.dados.todos('historicoPatrimonio') as { id: string; mes: string; valor: number }[])
      .filter((h) => h.mes < atual)
      .map((h) => ({ mes: h.mes, valor: h.valor }))
      .sort((a, b) => a.mes.localeCompare(b.mes));
    return [...passados, { mes: atual, valor: this.patrimonioLiquido() }].slice(-24);
  });

  /** Dias desde a última cópia (null se nunca). */
  readonly diasDesdeCopia = computed(() => {
    const ultima = this.dados.perfil()?.ultimaCopia;
    if (!ultima) return null;
    return Math.floor((Date.parse(this.hoje()) - Date.parse(ultima)) / 86_400_000);
  });
}
