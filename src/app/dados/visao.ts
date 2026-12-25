import { computed, inject, Injectable, signal } from '@angular/core';
import { Relogio } from '../core/relogio';
import {
  Cartao,
  classesSomam100,
  despesasPorMes,
  diferencasEmFaturasPagas,
  dividirAporte,
  gastoMedioMensal,
  investimentosAtuais,
  ParametrosProjecao,
  preverSaldo,
  patrimonioLiquidoHoje,
  reservaAtual,
  resumoDasFaturas,
  saldosDasContas,
  situacaoDasMetas,
  ValoresOrcamento,
} from '../dominio';
import { Dados } from './dados';

/**
 * Valores derivados dos dados (calculados, nunca gravados), usados pelo
 * painel, pela projeção e pelo orçamento.
 */
@Injectable({ providedIn: 'root' })
export class Visao {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);

  hoje(): string {
    return this.relogio.hoje();
  }

  readonly despesasPorMes = computed(() =>
    despesasPorMes(this.dados.contas(), this.dados.lancamentos(), this.dados.pagamentosFatura()),
  );

  readonly gastoMedio = computed(() => {
    const p = this.dados.perfil();
    return gastoMedioMensal({
      hoje: this.hoje(),
      inicioUso: p?.inicioUso ?? this.hoje(),
      gastoMedioManual: p?.gastoMedioManual ?? 0,
      despesasPorMes: this.despesasPorMes(),
    });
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
        .filter((f) => f.situacao !== 'paga' && f.total !== 0)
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
      faturasEmAberto: this.faturasEmAberto().reduce((s, f) => s + f.total, 0),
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

  /** Orçamento do ano (categoriaId -> 12 valores). */
  orcamento(ano: number): ValoresOrcamento | undefined {
    const doc = this.dados.todos('orcamentos').find((o) => o.id === String(ano) && o.excluidoEm == null) as
      | { valores?: ValoresOrcamento }
      | undefined;
    return doc?.valores;
  }

  /** Previsão inclui o que falta gastar do orçamento (preferência da tela). */
  readonly previsaoComOrcamento = signal(true);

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
      orcamento: this.previsaoComOrcamento() ? (ano) => this.orcamento(ano) : undefined,
    }),
  );

  /** Dias desde a última cópia (null se nunca). */
  readonly diasDesdeCopia = computed(() => {
    const ultima = this.dados.perfil()?.ultimaCopia;
    if (!ultima) return null;
    return Math.floor((Date.parse(this.hoje()) - Date.parse(ultima)) / 86_400_000);
  });
}
