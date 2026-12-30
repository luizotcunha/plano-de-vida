import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Android } from '../../core/android';
import { Exportacao } from '../../core/exportacao';
import { Avisos } from '../../dados/avisos';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import {
  compararVersao,
  ContaCorrente,
  gastoPorCategoria,
  lancamentoDeAjuste,
  mediaPorCategoria,
  mesDaData,
  mesCompletoDeUso,
  realizadoPorCategoria,
  saudeDoMes,
  somarMeses,
  totalMensalRecorrencias,
} from '../../dominio';
import { IconeCategoria } from '../../ui/categoria-visual';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';
import { GraficoLinhas } from '../../ui/grafico-linhas';
import { SeletorMes } from '../../ui/seletor-mes';
import { Valor } from '../../ui/valor';
import { VERSAO_APP } from '../../versao';
import { ConferirSaldo, DadosConferencia } from './conferir-saldo';

const MAX_COMPROMISSOS = 5;
const MAX_AVISOS = 3;

@Component({
  selector: 'app-painel',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule, DataPipe, DinheiroPipe, MesPipe, SeletorMes, Valor, IconeCategoria, GraficoLinhas],
  templateUrl: './painel.html',
  styleUrl: './painel.scss',
})
export class Painel {
  private readonly dados = inject(Dados);
  protected readonly visao = inject(Visao);
  private readonly exportacao = inject(Exportacao);
  private readonly android = inject(Android);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);

  private readonly hoje = this.visao.hoje();
  protected readonly mes = signal(mesDaData(this.hoje));
  protected readonly perfil = this.dados.perfil;
  protected readonly configurado = this.dados.configuracaoConcluida;
  protected readonly previsao = this.visao.previsao;

  /** Usuário novo: mostra "Comece por aqui". */
  protected readonly primeirosPassos = computed(() => {
    const passos = [
      { feito: this.configurado(), texto: 'Configurar contas, cartões e categorias', rota: '/configuracao' },
      { feito: this.dados.lancamentos().length > 0, texto: 'Fazer o primeiro lançamento', rota: '/lancar' },
      { feito: this.dados.recorrencias().length > 0, texto: 'Cadastrar o que se repete todo mês (salário, aluguel…)', rota: '/recorrencias' },
      { feito: !!this.perfil()?.ultimaCopia, texto: 'Baixar a primeira cópia dos dados', rota: '/ajustes' },
    ];
    return passos.every((p) => p.feito) || this.dados.lancamentos().length > 20 ? null : passos;
  });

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

  /** Maiores gastos do mês por categoria, com as recorrentes previstas (barra em relação ao maior). */
  protected readonly categorias = computed(() => {
    const linhas = realizadoPorCategoria(
      this.mes(),
      this.dados.categorias(),
      this.dados.contas(),
      this.visao.lancamentosComPrevistas(this.mes()),
      this.dados.pagamentosFatura(),
    )
      .filter((l) => l.tipo === 'saida')
      .slice(0, 6);
    const maior = Math.max(1, ...linhas.map((l) => l.realizado));
    const p = this.visao.parametrosCategorias();
    const anterior = gastoPorCategoria(somarMeses(this.mes(), -1), p);
    const media = mediaPorCategoria(this.mes(), p);
    return linhas.map((l) => {
      const id = l.categoriaId ?? '';
      const daMedia = media?.get(id) ?? 0;
      return {
        ...l,
        pct: Math.max(2, (l.realizado / maior) * 100),
        anterior: anterior ? (anterior.get(id) ?? 0) : null,
        media: media ? daMedia : null,
        variacao: daMedia > 0 ? Math.round((l.realizado / daMedia - 1) * 100) : null,
      };
    });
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

  /** "Atenção": os mais graves primeiro; o resto em "Ver todos". */
  protected readonly avisos = inject(Avisos);
  protected readonly todosAvisos = signal(false);
  protected readonly avisosVisiveis = computed(() => (this.todosAvisos() ? this.avisos.lista() : this.avisos.lista().slice(0, MAX_AVISOS)));
  protected readonly maisAvisos = computed(() => this.avisos.lista().length > MAX_AVISOS);

  protected baixarCopia(): void {
    void this.exportacao.baixarCopia();
  }

  private readonly versaoAndroidConhecida = computed(
    () => (this.dados.config().find((d) => d.id === 'app') as { versaoAndroid?: string } | undefined)?.versaoAndroid ?? null,
  );

  protected readonly variacaoPatrimonio = computed(() => {
    const anterior = this.dados.todos('historicoPatrimonio').find((h) => h.id === somarMeses(mesDaData(this.hoje), -1)) as
      | { valor?: number }
      | undefined;
    return anterior?.valor === undefined ? null : this.visao.patrimonioLiquido() - anterior.valor;
  });

  constructor() {
    // APK: registra esta versão como a mais nova conhecida (aviso nos outros aparelhos).
    let registrouVersao = false;
    effect(() => {
      if (registrouVersao || !this.android.nativo || !this.dados.carregado() || this.dados.versaoMaisNova()) return;
      const conhecida = this.versaoAndroidConhecida();
      untracked(() => {
        registrouVersao = true;
        if (!conhecida || compararVersao(VERSAO_APP, conhecida) > 0) void this.dados.definir('config', 'app', { versaoAndroid: VERSAO_APP });
      });
    });
    // Histórico mensal do patrimônio líquido (uma vez por visita, se mudou).
    let gravou = false;
    effect(() => {
      if (gravou || !this.dados.carregado() || !this.configurado() || this.dados.versaoMaisNova()) return;
      const valor = this.visao.patrimonioLiquido();
      untracked(() => {
        const mes = mesDaData(this.hoje);
        const atual = this.dados.todos('historicoPatrimonio').find((h) => h.id === mes) as { valor?: number } | undefined;
        gravou = true;
        if (atual?.valor !== valor) void this.dados.definir('historicoPatrimonio', mes, { mes, valor });
      });
    });
  }

  /** Conferir o saldo com o banco e criar o ajuste da diferença. */
  protected async conferir(conta: ContaCorrente, saldoApp: number): Promise<void> {
    const ref = this.dialog.open<ConferirSaldo, DadosConferencia, number>(ConferirSaldo, {
      data: { nome: conta.nome, saldoApp },
      maxWidth: '480px',
      width: '100%',
    });
    const saldoBanco = await firstValueFrom(ref.afterClosed());
    if (saldoBanco === undefined) return;
    const ajuste = lancamentoDeAjuste(conta.id, saldoApp, saldoBanco, this.hoje);
    if (!ajuste) return;
    const { noAparelho } = this.dados.loteSalvoNoAparelho([{ tipo: 'criar', colecao: 'lancamentos', dados: { ...ajuste } }]);
    await noAparelho;
    this.snack.open(`Saldo de ${conta.nome} ajustado.`, undefined, { duration: 3000 });
  }
}
