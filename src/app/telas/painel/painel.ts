import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Android } from '../../core/android';
import { Exportacao } from '../../core/exportacao';
import { Avisos } from '../../dados/avisos';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { compararVersao, ContaCorrente, lancamentoDeAjuste, mesDaData } from '../../dominio';
import { IconeCategoria } from '../../ui/categoria-visual';
import { DataPipe, MesPipe } from '../../ui/formatos';
import { Info } from '../../ui/info';
import { Valor } from '../../ui/valor';
import { VERSAO_APP } from '../../versao';
import { ConferirSaldo, DadosConferencia } from './conferir-saldo';

const MAX_PROXIMOS = 4;
const MAX_CATEGORIAS = 3;
const MAX_AVISOS = 3;

/** Início: só o essencial de hoje. Os detalhes ficam no Dashboard. */
@Component({
  selector: 'app-painel',
  imports: [RouterLink, MatButtonModule, MatIconModule, DataPipe, MesPipe, Valor, IconeCategoria, Info],
  templateUrl: './painel.html',
  styleUrls: ['./blocos.scss', './painel.scss'],
})
export class Painel {
  private readonly dados = inject(Dados);
  protected readonly visao = inject(Visao);
  private readonly exportacao = inject(Exportacao);
  private readonly android = inject(Android);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);

  private readonly hoje = this.visao.hoje();
  protected readonly mes = mesDaData(this.hoje);
  private readonly perfil = this.dados.perfil;
  protected readonly configurado = this.dados.configuracaoConcluida;
  protected readonly seguro = computed(() => this.visao.previsao().seguroParaGastar);
  protected readonly resumo = computed(() => this.visao.previstoNoMes(this.mes));
  /** % do que entra no mês que já saiu ou vai sair (null sem entradas). */
  protected readonly usado = computed(() => {
    const r = this.resumo();
    return r.entradas > 0 ? Math.round(((r.saidas + r.aportes) / r.entradas) * 100) : null;
  });
  protected readonly categorias = computed(() => this.visao.maioresCategorias(this.mes, MAX_CATEGORIAS));
  protected readonly proximos = computed(() => this.visao.previsao().eventos.slice(0, MAX_PROXIMOS));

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

  constructor() {
    // APK: registra esta versão como a mais nova conhecida (aviso nos outros aparelhos).
    let registrouVersao = false;
    effect(() => {
      if (registrouVersao || !this.android.nativo || !this.dados.completo() || this.dados.versaoMaisNova()) return;
      const conhecida = this.versaoAndroidConhecida();
      untracked(() => {
        registrouVersao = true;
        if (!conhecida || compararVersao(VERSAO_APP, conhecida) > 0) void this.dados.definir('config', 'app', { versaoAndroid: VERSAO_APP });
      });
    });
    // Histórico mensal do patrimônio líquido (uma vez por visita, se mudou).
    let gravou = false;
    effect(() => {
      if (gravou || !this.dados.completo() || !this.configurado() || this.dados.versaoMaisNova()) return;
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
