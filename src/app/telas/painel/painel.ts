import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { ConferirSaldo, DadosConferencia } from './conferir-saldo';
import { RouterLink } from '@angular/router';
import { Exportacao } from '../../core/exportacao';
import { Android } from '../../core/android';
import { VERSAO_APP } from '../../versao';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { ContaCorrente, lancamentoDeAjuste, mesDaData, previstoRealizado, resumoDoMes, somarMeses } from '../../dominio';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';
import { SeletorMes } from '../../ui/seletor-mes';

@Component({
  selector: 'app-painel',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, DinheiroPipe, MesPipe, DataPipe, SeletorMes],
  templateUrl: './painel.html',
  styleUrl: './painel.scss',
})
export class Painel {
  private readonly dados = inject(Dados);
  protected readonly visao = inject(Visao);
  private readonly exportacao = inject(Exportacao);

  protected readonly mes = signal(mesDaData(this.visao.hoje()));
  protected readonly perfil = this.dados.perfil;
  protected readonly configurado = this.dados.configuracaoConcluida;

  protected readonly resumo = computed(() =>
    resumoDoMes(this.mes(), this.dados.contas(), this.dados.lancamentos(), this.dados.pagamentosFatura()),
  );
  protected readonly categorias = computed(() => {
    const linhas = previstoRealizado(
      this.mes(),
      this.dados.categorias(),
      this.visao.orcamento(Number(this.mes().slice(0, 4))),
      this.dados.contas(),
      this.dados.lancamentos(),
      this.dados.pagamentosFatura(),
    );
    return {
      grupos: [
        { nome: 'Entradas', linhas: linhas.filter((l) => l.tipo === 'entrada') },
        { nome: 'Saídas', linhas: linhas.filter((l) => l.tipo === 'saida') },
      ].filter((g) => g.linhas.length),
      temOrcamento: linhas.some((l) => l.previsto > 0),
    };
  });
  protected readonly proximasFaturas = computed(() =>
    this.visao.faturasEmAberto().sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, 4),
  );
  protected readonly reservaPct = computed(() => {
    const ideal = this.visao.reservaIdeal();
    return ideal > 0 ? Math.min(100, (this.visao.reserva() / ideal) * 100) : 0;
  });
  protected readonly metas = computed(() =>
    this.visao.metas().map((m) => ({ ...m, pct: m.corrigido > 0 ? Math.min(100, (m.guardado / m.corrigido) * 100) : 0 })),
  );
  private readonly android = inject(Android);
  /** Versão mais nova do APK já instalada em algum aparelho (config/app). */
  private readonly versaoAndroidConhecida = computed(
    () => (this.dados.config().find((d) => d.id === 'app') as { versaoAndroid?: string } | undefined)?.versaoAndroid ?? null,
  );
  protected readonly apkDesatualizado = computed(() => {
    const conhecida = this.versaoAndroidConhecida();
    return this.android.nativo && !!conhecida && compararVersao(conhecida, VERSAO_APP) > 0 ? conhecida : null;
  });

  protected readonly copiaAtrasada = computed(() => {
    const dias = this.visao.diasDesdeCopia();
    return this.configurado() && (dias === null || dias > 30);
  });
  protected readonly variacaoPatrimonio = computed(() => {
    const anterior = this.dados
      .todos('historicoPatrimonio')
      .find((h) => h.id === somarMeses(mesDaData(this.visao.hoje()), -1)) as { valor?: number } | undefined;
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
        if (!conhecida || compararVersao(VERSAO_APP, conhecida) > 0) {
          void this.dados.definir('config', 'app', { versaoAndroid: VERSAO_APP });
        }
      });
    });
    // Histórico mensal do patrimônio líquido: grava o valor do mês atual
    // (uma vez por visita ao painel, só se mudou).
    let gravou = false;
    effect(() => {
      if (gravou || !this.dados.carregado() || !this.configurado() || this.dados.versaoMaisNova()) return;
      const valor = this.visao.patrimonioLiquido();
      untracked(() => {
        const mes = mesDaData(this.visao.hoje());
        const atual = this.dados.todos('historicoPatrimonio').find((h) => h.id === mes) as { valor?: number } | undefined;
        gravou = true;
        if (atual?.valor !== valor) this.dados.definir('historicoPatrimonio', mes, { mes, valor });
      });
    });
  }

  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  protected readonly previsao = this.visao.previsao;
  protected readonly proximosMeses = computed(() => this.previsao().meses.slice(0, 3));

  /** Conferir o saldo com o banco e criar o ajuste da diferença. */
  protected async conferir(conta: ContaCorrente, saldoApp: number): Promise<void> {
    const ref = this.dialog.open<ConferirSaldo, DadosConferencia, number>(ConferirSaldo, {
      data: { nome: conta.nome, saldoApp },
      maxWidth: '480px',
      width: '100%',
    });
    const saldoBanco = await firstValueFrom(ref.afterClosed());
    if (saldoBanco === undefined) return;
    const ajuste = lancamentoDeAjuste(conta.id, saldoApp, saldoBanco, this.visao.hoje());
    if (!ajuste) return;
    const { noAparelho } = this.dados.loteSalvoNoAparelho([{ tipo: 'criar', colecao: 'lancamentos', dados: { ...ajuste } }]);
    await noAparelho;
    this.snack.open(`Saldo de ${conta.nome} ajustado.`, undefined, { duration: 3000 });
  }

  protected baixarCopia(): void {
    void this.exportacao.baixarCopia();
  }

  protected largura(realizado: number, previsto: number): number {
    if (previsto <= 0) return realizado > 0 ? 100 : 0;
    return Math.min(100, (realizado / previsto) * 100);
  }
}

/** Compara versões "1.2.3": positivo se a > b. */
function compararVersao(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
