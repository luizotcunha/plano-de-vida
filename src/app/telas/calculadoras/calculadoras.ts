import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { CalcAportes } from './calc-aportes';
import { CalcAvista } from './calc-avista';
import { CalcDesafio } from './calc-desafio';
import { CalcDividas } from './calc-dividas';
import { CalcFinanciar } from './calc-financiar';
import { CalcIndependencia } from './calc-independencia';
import { CalcInvestimentos } from './calc-investimentos';
import { CalcPoder } from './calc-poder';
import { CalcReserva } from './calc-reserva';

interface ItemCalc {
  id: string;
  titulo: string;
  descricao: string;
  icone: string;
}

const LISTA: ItemCalc[] = [
  { id: 'aportes', titulo: 'Aportes mensais', descricao: 'Quanto vou ter, quanto aportar ou em quanto tempo', icone: 'savings' },
  { id: 'investimentos', titulo: 'Comparar investimentos', descricao: 'CDB, LCI/LCA e poupança com IR', icone: 'compare_arrows' },
  { id: 'independencia', titulo: 'Independência financeira', descricao: 'Quanto preciso para viver de renda', icone: 'beach_access' },
  { id: 'reserva', titulo: 'Reserva de emergência', descricao: 'Ideal, quanto falta e em quanto tempo', icone: 'health_and_safety' },
  { id: 'avista', titulo: 'À vista ou parcelado', descricao: 'Vale o desconto ou parcelar e aplicar?', icone: 'shopping_cart' },
  { id: 'financiar', titulo: 'Financiar ou juntar', descricao: 'Juros do financiamento x guardar antes', icone: 'real_estate_agent' },
  { id: 'dividas', titulo: 'Quitar dívidas', descricao: 'Avalanche x bola de neve', icone: 'credit_score' },
  { id: 'poder', titulo: 'Poder de compra', descricao: 'O efeito da inflação no seu dinheiro', icone: 'price_change' },
  { id: 'desafio', titulo: 'Desafio 52 semanas', descricao: 'Guardar um pouco mais a cada semana', icone: 'calendar_month' },
];

/** Menu de calculadoras; ?c=<id> abre uma delas. */
@Component({
  selector: 'app-calculadoras',
  imports: [RouterLink, MatIconModule, CalcAportes, CalcAvista, CalcDesafio, CalcDividas, CalcFinanciar, CalcIndependencia, CalcInvestimentos, CalcPoder, CalcReserva],
  template: `
    <p class="dica">Contas livres, com os valores que você quiser. Para usar os seus gastos reais, veja <a routerLink="/meus-numeros">Meus números</a>.</p>
    <nav class="menu" [class.compacto]="!!atual()" aria-label="Calculadoras">
      @for (c of lista; track c.id) {
        <a class="item" [routerLink]="[]" [queryParams]="{ c: c.id }" [class.ativo]="atual()?.id === c.id" [attr.aria-current]="atual()?.id === c.id ? 'page' : null">
          <span class="icone"><mat-icon aria-hidden="true">{{ c.icone }}</mat-icon></span>
          <span class="texto"><strong>{{ c.titulo }}</strong>@if (!atual()) { <span class="descricao">{{ c.descricao }}</span> }</span>
        </a>
      }
    </nav>
    @if (atual(); as a) {
      <a class="voltar" [routerLink]="[]"><mat-icon aria-hidden="true">chevron_left</mat-icon>Todas as calculadoras</a>
      <section class="calc">
        <h2>{{ a.titulo }}</h2>
        @switch (a.id) {
          @case ('aportes') { <app-calc-aportes /> }
          @case ('investimentos') { <app-calc-investimentos /> }
          @case ('independencia') { <app-calc-independencia /> }
          @case ('reserva') { <app-calc-reserva /> }
          @case ('avista') { <app-calc-avista /> }
          @case ('financiar') { <app-calc-financiar /> }
          @case ('dividas') { <app-calc-dividas /> }
          @case ('poder') { <app-calc-poder /> }
          @case ('desafio') { <app-calc-desafio /> }
        }
      </section>
    }
  `,
  styles: `
    .dica { font: var(--mat-sys-body-medium); color: var(--mat-sys-on-surface-variant); margin: 0 0 16px; }
    .dica a { color: var(--mat-sys-primary); }
    .menu { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); margin-bottom: 16px; }
    .item { display: flex; gap: 14px; align-items: center; padding: 16px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); color: inherit; text-decoration: none; }
    .item:hover { background: var(--mat-sys-surface-container); }
    .item.ativo { background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); }
    .icone { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; flex: none; background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); }
    .texto { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .descricao { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    /* Com uma calculadora aberta, o menu vira botões pequenos; no celular, só um link de volta. */
    .menu.compacto { display: flex; flex-wrap: wrap; gap: 8px; }
    .voltar { display: none; align-items: center; min-height: 48px; margin-left: -4px; color: var(--mat-sys-primary); font: var(--mat-sys-label-large); text-decoration: none; }
    @media (max-width: 599px) { .menu.compacto { display: none; } .voltar { display: inline-flex; } }
    .menu.compacto .item { flex: none; padding: 8px 14px 8px 8px; border-radius: 999px; }
    .menu.compacto .icone { width: 32px; height: 32px; border-radius: 50%; }
    .menu.compacto strong { font: var(--mat-sys-label-large); white-space: nowrap; }
    .calc h2 { font: var(--mat-sys-title-large); margin: 20px 0 12px; }
  `,
})
export class Calculadoras {
  /** Calculadora aberta (query param ?c=). */
  readonly c = input<string>();
  protected readonly lista = LISTA;
  protected readonly atual = computed(() => LISTA.find((x) => x.id === this.c()) ?? null);
}
