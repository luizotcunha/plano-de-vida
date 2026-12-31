import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Andamento, Atividade } from '../../core/atividade';
import { Autenticacao } from '../../core/autenticacao';
import { Diretorio } from '../../core/diretorio';
import { Avisos } from '../../dados/avisos';
import { Dados } from '../../dados/dados';
import { Exemplo } from '../../dados/exemplo';
import { Visao } from '../../dados/visao';
import { mesDaData } from '../../dominio';
import { Sincronizacao } from '../../core/sincronizacao';
import { tituloDaRota } from '../../core/titulo-rota';
import { AvisoAtividade } from '../../ui/aviso-atividade';
import { esperaVisivel } from '../../ui/espera';
import { EsqueletoTela } from '../../ui/esqueleto-tela';
import { FaixaAtualizacao } from '../../ui/faixa-atualizacao';
import { PuxarAtualizar } from '../../ui/puxar-atualizar';
import { IndicadorSincronizacao } from '../../ui/indicador-sincronizacao';
import { SemaforoVersao } from '../../ui/semaforo-versao';

/** Depois disto, explica a demora e oferece tentar de novo. */
const DEMORA_MS = 8000;

interface ItemMenu {
  rota: string;
  rotulo: string;
  icone: string;
}

/** Rotas que ficam sob "Planejar" no celular. */
export const ROTAS_PLANEJAR = ['/planejar', '/dashboard', '/meus-numeros', '/gastos', '/metas', '/previsao', '/projecao', '/calculadoras', '/recorrencias', '/importar', '/regras'];

const TELAS_DE_PREENCHER = ['/lancar', '/comecar', '/configuracao', '/relatar', '/importar'];

/** Estrutura das telas: menu lateral agrupado no computador; barra inferior no celular. */
@Component({
  selector: 'app-casca',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatSidenavModule, MatIconModule, MatButtonModule, MatTooltipModule, IndicadorSincronizacao, FaixaAtualizacao, SemaforoVersao, AvisoAtividade, EsqueletoTela, PuxarAtualizar],
  templateUrl: './casca.html',
  styleUrl: './casca.scss',
})
export class Casca {
  private readonly dados = inject(Dados);
  private readonly router = inject(Router);
  private readonly visao = inject(Visao);
  protected readonly avisos = inject(Avisos);
  protected readonly celular = toSignal(
    inject(BreakpointObserver).observe('(max-width: 839px)').pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  protected readonly carregado = this.dados.carregado;
  /** Esqueleto só se os dados demorarem (do aparelho, eles vêm na hora). */
  protected readonly esqueleto = esperaVisivel(computed(() => (this.dados.carregado() ? null : true)));
  private readonly atividade = inject(Atividade);
  /** Pílula "o que está carregando". */
  protected readonly andamento = esperaVisivel(computed<Andamento | null>(() => this.atividade.atual() ?? this.dados.buscando()));
  private readonly sinc = inject(Sincronizacao);
  protected readonly online = this.sinc.online;
  private readonly demorou = signal(false);
  /** Sem dados para mostrar e sem previsão: explicar em vez de esperar calado. */
  protected readonly semResposta = computed(() => !this.dados.carregado() && (!this.online() || this.demorou()));
  protected readonly temNoAparelho = this.dados.temNoAparelho;
  private relogioDemora: ReturnType<typeof setTimeout> | undefined;

  private vigiarDemora(): void {
    clearTimeout(this.relogioDemora);
    this.demorou.set(false);
    this.relogioDemora = setTimeout(() => this.demorou.set(true), DEMORA_MS);
  }
  protected tentarDeNovo(): void {
    this.vigiarDemora();
    this.dados.buscarOQueFalta();
  }
  protected usarDoAparelho(): void {
    this.dados.usarDoAparelho();
  }

  constructor() {
    // Ficha de uso (último acesso) para a tela "Quem usa o app" do dono.
    inject(Diretorio).registrarAcesso();
    effect(() => {
      if (this.dados.carregado()) clearTimeout(this.relogioDemora);
      else this.vigiarDemora();
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.relogioDemora));
    // Patrimônio líquido do mês, para o gráfico: ao abrir o app e a cada troca de tela, se mudou.
    effect(() => {
      this.url();
      if (!this.dados.completo() || !this.configuracaoConcluida() || this.versaoMaisNova()) return;
      untracked(() => {
        const mes = mesDaData(this.visao.hoje());
        const valor = this.visao.patrimonioLiquido();
        const atual = this.dados.todos('historicoPatrimonio').find((h) => h.id === mes) as { valor?: number } | undefined;
        if (atual?.valor !== valor) void this.dados.definir('historicoPatrimonio', mes, { mes, valor });
      });
    });
  }

  protected readonly exemplo = inject(Exemplo);
  private readonly auth = inject(Autenticacao);
  protected async sairDoExemplo(): Promise<void> {
    this.exemplo.fechar();
    // A guarda não roda de novo dentro da casca: sem login, sai dela aqui.
    await this.router.navigateByUrl(this.auth.usuario() ? '/painel' : '/entrar');
  }

  protected readonly versaoMaisNova = this.dados.versaoMaisNova;
  /** Ainda sem nada: o próprio Início convida a começar. */
  protected readonly contaNova = computed(() => this.dados.contaNova() && this.url().startsWith('/painel'));
  protected readonly configuracaoConcluida = this.dados.configuracaoConcluida;

  private readonly navegacao = toSignal(this.router.events.pipe(filter((e) => e instanceof NavigationEnd)), { initialValue: null });
  protected readonly url = computed(() => (this.navegacao(), this.router.url));
  /** Título da tela atual (do "title" da rota). */
  protected readonly titulo = computed(() => {
    this.navegacao();
    return tituloDaRota(this.router.routerState.snapshot.root);
  });
  protected readonly naConfiguracao = computed(() => this.url().startsWith('/configuracao') || this.url().startsWith('/comecar'));
  /** Puxar para atualizar, menos onde há algo sendo preenchido. */
  protected readonly podePuxar = computed(() => this.carregado() && !TELAS_DE_PREENCHER.some((r) => this.url().startsWith(r)));
  protected readonly naTelaLancar = computed(() => this.url().startsWith('/lancar'));
  protected readonly emPlanejar = computed(() => ROTAS_PLANEJAR.some((r) => this.url().startsWith(r)));

  protected readonly grupos: { titulo: string; itens: ItemMenu[] }[] = [
    {
      titulo: 'Dia a dia',
      itens: [
        { rota: '/painel', rotulo: 'Início', icone: 'home' },
        { rota: '/dashboard', rotulo: 'Dashboard', icone: 'dashboard' },
        { rota: '/extrato', rotulo: 'Extrato', icone: 'receipt_long' },
        { rota: '/cartoes', rotulo: 'Cartões', icone: 'credit_card' },
        { rota: '/gastos', rotulo: 'Para onde foi', icone: 'bar_chart' },
        { rota: '/recorrencias', rotulo: 'Recorrentes', icone: 'event_repeat' },
      ],
    },
    {
      titulo: 'Planejamento',
      itens: [
        { rota: '/meus-numeros', rotulo: 'Meus números', icone: 'insights' },
        { rota: '/metas', rotulo: 'Metas', icone: 'flag' },
        { rota: '/previsao', rotulo: 'Previsão', icone: 'query_stats' },
        { rota: '/projecao', rotulo: 'Projeção', icone: 'trending_up' },
      ],
    },
    {
      titulo: 'Ferramentas',
      itens: [
        { rota: '/importar', rotulo: 'Importar extrato', icone: 'upload_file' },
        { rota: '/calculadoras', rotulo: 'Calculadoras', icone: 'calculate' },
        { rota: '/regras', rotulo: 'Regras de categoria', icone: 'rule' },
      ],
    },
  ];
}
