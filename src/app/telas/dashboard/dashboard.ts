import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { gastoPorCategoria, mediaPorCategoria, mesCompletoDeUso, mesDaData, saudeDoMes, somarMeses, totalMensalRecorrencias } from '../../dominio';
import { IconeCategoria } from '../../ui/categoria-visual';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';
import { GraficoLinhas } from '../../ui/grafico-linhas';
import { Info } from '../../ui/info';
import { ListaAvisos } from '../../ui/lista-avisos';
import { SeletorMes } from '../../ui/seletor-mes';
import { Valor } from '../../ui/valor';

const MAX_COMPROMISSOS = 5;
const MAX_CATEGORIAS = 8;
const MESES_HISTORICO = 6;

/** Visão completa, com o mês à escolha. O Início mostra só o essencial. */
@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, MatButtonModule, MatProgressBarModule, DataPipe, DinheiroPipe, MesPipe, SeletorMes, Valor, IconeCategoria, GraficoLinhas, Info, ListaAvisos],
  templateUrl: './dashboard.html',
  styleUrls: ['../painel/blocos.scss', './dashboard.scss'],
})
export class Dashboard {
  private readonly dados = inject(Dados);
  protected readonly visao = inject(Visao);
  private readonly hoje = this.visao.hoje();
  protected readonly mes = signal(mesDaData(this.hoje));
  protected readonly perfil = this.dados.perfil;
  protected readonly previsao = this.visao.previsao;

  private readonly mesAtual = mesDaData(this.hoje);
  protected readonly situacaoMes = computed(() => (this.mes() < this.mesAtual ? 'passado' : this.mes() > this.mesAtual ? 'futuro' : 'atual'));
  protected readonly resumo = computed(() => this.visao.previstoNoMes(this.mes()));
  /** O que ainda entra ou sai no mês escolhido (até 12 meses à frente). */
  private readonly eventosDoMes = computed(() => this.previsao().eventos.filter((e) => mesDaData(e.data) === this.mes()));
  protected readonly compromissos = computed(() => this.eventosDoMes().slice(0, MAX_COMPROMISSOS));
  protected readonly maisCompromissos = computed(() => Math.max(0, this.eventosDoMes().length - MAX_COMPROMISSOS));
  /** Quanto deve haver nas contas no fim do mês escolhido. */
  protected readonly saldoFim = computed(() => this.previsao().meses.find((m) => m.mes === this.mes())?.saldoFim ?? null);
  protected readonly proximosMeses = computed(() =>
    [1, 2, 3].map((n) => {
      const mes = somarMeses(this.mesAtual, n);
      return { ...this.visao.previstoNoMes(mes), saldoFim: this.previsao().meses.find((m) => m.mes === mes)?.saldoFim ?? 0 };
    }),
  );

  /** Maiores gastos do mês, com o mês anterior e a média. */
  protected readonly categorias = computed(() => {
    const p = this.visao.parametrosCategorias();
    const anterior = gastoPorCategoria(somarMeses(this.mes(), -1), p);
    const media = mediaPorCategoria(this.mes(), p);
    return this.visao.maioresCategorias(this.mes(), MAX_CATEGORIAS).map((l) => {
      const id = l.categoriaId ?? '';
      const daMedia = media?.get(id) ?? 0;
      return {
        ...l,
        anterior: anterior ? (anterior.get(id) ?? 0) : null,
        media: media ? daMedia : null,
        variacao: daMedia > 0 ? Math.round((l.realizado / daMedia - 1) * 100) : null,
      };
    });
  });

  /** Entradas e saídas dos últimos meses, desde o início do uso (ao menos 2). */
  protected readonly historico = computed(() => {
    const inicio = mesDaData(this.perfil()?.inicioUso ?? this.hoje);
    const meses = Array.from({ length: MESES_HISTORICO }, (_, i) => somarMeses(this.mesAtual, i + 1 - MESES_HISTORICO)).filter((m) => m >= inicio);
    if (meses.length < 2) return null;
    const r = meses.map((m) => this.visao.previstoNoMes(m));
    return {
      meses: meses.map((m) => new MesPipe().transform(m)),
      series: [
        { nome: 'Entrou', cor: 1 as const, valores: r.map((x) => x.entradas) },
        { nome: 'Saiu', cor: 2 as const, valores: r.map((x) => x.saidas) },
      ],
    };
  });

  /** As partes que somam o patrimônio líquido (só as que têm valor). */
  protected readonly patrimonio = computed(() => {
    const soma = (tipo: string) => this.dados.patrimonio().filter((i) => i.tipo === tipo).reduce((s, i) => s + i.saldo, 0);
    return [
      { nome: 'Contas', valor: this.visao.totalContas() },
      { nome: 'Reserva', valor: this.visao.reserva() },
      { nome: 'Investimentos', valor: this.visao.investimentos() },
      { nome: 'Bens', valor: soma('bem') },
      { nome: 'Dívidas', valor: -soma('divida') },
      { nome: 'Cartão a pagar, com parcelas', valor: -this.visao.faturasEmAberto().reduce((s, f) => s + f.restante, 0) },
    ].filter((x) => x.valor !== 0);
  });

  /** Indicadores do mês escolhido (com as previstas, como o resumo). */
  protected readonly saude = computed(() => {
    const r = this.resumo();
    return saudeDoMes({
      entradas: r.entradas,
      saidas: r.saidas,
      recorrentes: totalMensalRecorrencias(this.dados.recorrencias(), this.mes()).saida,
      parcelas: r.parcelas,
      reserva: this.visao.reserva(),
      gastoMedio: this.visao.gastoMedio().valor,
    });
  });
  /** Quanto o gasto do mês escolhido muda em relação ao mês anterior (se ele foi usado por inteiro). */
  protected readonly contraAnterior = computed(() => {
    const anterior = somarMeses(this.mes(), -1);
    if (!mesCompletoDeUso(anterior, this.hoje, this.perfil()?.inicioUso ?? this.hoje)) return null;
    const gasto = this.visao.despesasPorMes().get(anterior) ?? 0;
    return { mes: anterior, gasto, diferenca: this.resumo().saidas - gasto };
  });

  protected readonly evolucao = computed(() => {
    const e = this.visao.evolucaoPatrimonio();
    if (e.length < 2) return null;
    return {
      meses: e.map((x) => new MesPipe().transform(x.mes)),
      series: [{ nome: 'Patrimônio', cor: 1 as const, valores: e.map((x) => x.valor) }],
      diferenca: e[e.length - 1].valor - e[0].valor,
      desde: e[0].mes,
    };
  });
  protected pct(v: number): string {
    return `${Math.round(v * 100)}%`;
  }
  protected meses(v: number): string {
    return v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  }

  protected readonly faturas = computed(() =>
    this.visao.faturasEmAberto().sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, 3),
  );
  protected readonly metas = computed(() =>
    this.visao.metas().slice(0, 3).map((m) => ({ ...m, pct: m.corrigido > 0 ? Math.min(100, (m.guardado / m.corrigido) * 100) : 0 })),
  );
  protected readonly reservaPct = computed(() => {
    const ideal = this.visao.reservaIdeal();
    return ideal > 0 ? Math.min(100, (this.visao.reserva() / ideal) * 100) : 0;
  });

  protected readonly variacaoPatrimonio = computed(() => {
    const anterior = this.dados.todos('historicoPatrimonio').find((h) => h.id === somarMeses(mesDaData(this.hoje), -1)) as
      | { valor?: number }
      | undefined;
    return anterior?.valor === undefined ? null : this.visao.patrimonioLiquido() - anterior.valor;
  });
}
