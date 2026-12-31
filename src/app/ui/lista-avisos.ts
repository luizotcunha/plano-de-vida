import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Exportacao } from '../core/exportacao';
import { Avisos } from '../dados/avisos';
import { Aviso, NivelAviso } from '../dominio';
import { Info } from './info';

const TITULOS: Record<NivelAviso, string> = { grave: 'Resolver agora', atencao: 'Ficar de olho', info: 'Bom saber' };

/** Bloco "Atenção": no Início, os mais graves e "Ver todos"; no Dashboard, todos por gravidade. */
@Component({
  selector: 'app-lista-avisos',
  imports: [RouterLink, MatButtonModule, MatIconModule, Info],
  template: `
    @if (avisos.lista().length) {
      <section class="bloco" aria-label="Atenção">
        <h2>Atenção <app-info termo="atencao" /></h2>
        @for (g of grupos(); track g.titulo) {
          @if (g.titulo) { <h3>{{ g.titulo }} ({{ g.avisos.length }})</h3> }
          @for (a of g.avisos; track a.id) {
            <div class="aviso" [class]="a.nivel" [attr.role]="a.nivel === 'grave' ? 'alert' : null">
              <mat-icon aria-hidden="true">{{ a.icone }}</mat-icon>
              <span class="texto">{{ a.texto }}</span>
              <span class="acoes">
                @if (a.acao.copia) { <button mat-button (click)="baixarCopia()">{{ a.acao.rotulo }}</button> }
                @else { <a mat-button [routerLink]="a.acao.rota" [queryParams]="a.acao.parametros">{{ a.acao.rotulo }}</a> }
                @if (a.adiarDias) { <button mat-icon-button (click)="avisos.adiar(a)" aria-label="Lembrar depois" [title]="'Lembrar depois (' + a.adiarDias + ' dias)'"><mat-icon>close</mat-icon></button> }
              </span>
            </div>
          }
        }
        @if (max() && avisos.lista().length > max()) {
          <button mat-button (click)="todos.set(!todos())" [attr.aria-expanded]="todos()">{{ todos() ? 'Mostrar menos' : 'Ver todos (' + avisos.lista().length + ')' }}</button>
        }
      </section>
    }
  `,
  styles: `
    .bloco { display: grid; justify-items: start; padding: 20px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
    h2 { font: var(--mat-sys-title-medium); margin: 0 0 8px; }
    h3 { font: var(--mat-sys-label-large); color: var(--mat-sys-on-surface-variant); margin: 16px 0 4px; }
    h2 + h3 { margin-top: 0; }
    .aviso + .aviso { border-top: 1px solid var(--mat-sys-outline-variant); }
    .bloco > button { margin: 8px 0 -8px -12px; }
    .aviso { box-sizing: border-box; width: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-height: 56px; padding: 10px 0; }
    .texto { flex: 1 1 200px; min-width: 0; }
    .acoes { display: flex; align-items: center; gap: 4px; margin: 0 -12px 0 auto; }
    .aviso > mat-icon { color: var(--mat-sys-on-surface-variant); }
    .atencao > mat-icon { color: light-dark(#8a5a00, #f2b84b); }
    .grave > mat-icon { color: var(--mat-sys-error); }
  `,
})
export class ListaAvisos {
  protected readonly avisos = inject(Avisos);
  private readonly exportacao = inject(Exportacao);
  /** Quantos mostrar antes de "Ver todos". 0: todos, separados por gravidade. */
  readonly max = input(0);
  protected readonly todos = signal(false);

  protected readonly grupos = computed<{ titulo: string; avisos: Aviso[] }[]>(() => {
    const lista = this.avisos.lista();
    if (this.max()) return [{ titulo: '', avisos: this.todos() ? lista : lista.slice(0, this.max()) }];
    return (['grave', 'atencao', 'info'] as const).map((n) => ({ titulo: TITULOS[n], avisos: lista.filter((a) => a.nivel === n) })).filter((g) => g.avisos.length);
  });

  protected baixarCopia(): void {
    void this.exportacao.baixarCopia();
  }
}
