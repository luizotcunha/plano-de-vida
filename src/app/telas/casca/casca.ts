import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Dados } from '../../dados/dados';
import { IndicadorSincronizacao } from '../../ui/indicador-sincronizacao';

interface ItemMenu {
  rota: string;
  rotulo: string;
  icone: string;
}

/** Estrutura das telas: menu lateral no computador, menu inferior no celular. */
@Component({
  selector: 'app-casca',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    IndicadorSincronizacao,
  ],
  templateUrl: './casca.html',
  styleUrl: './casca.scss',
})
export class Casca {
  private readonly dados = inject(Dados);
  protected readonly celular = toSignal(
    inject(BreakpointObserver).observe('(max-width: 839px)').pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  protected readonly carregado = computed(() => this.dados.carregado());
  protected readonly versaoMaisNova = this.dados.versaoMaisNova;
  protected readonly configuracaoConcluida = this.dados.configuracaoConcluida;
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly naConfiguracao = computed(() => this.url().startsWith('/configuracao'));
  protected readonly naTelaLancar = computed(() => this.url().startsWith('/lancar'));

  protected readonly menu: ItemMenu[] = [
    { rota: '/painel', rotulo: 'Painel', icone: 'dashboard' },
    { rota: '/extrato', rotulo: 'Extrato', icone: 'receipt_long' },
    { rota: '/cartoes', rotulo: 'Cartões', icone: 'credit_card' },
    { rota: '/projecao', rotulo: 'Projeção', icone: 'trending_up' },
    { rota: '/ajustes', rotulo: 'Ajustes', icone: 'settings' },
  ];
}
