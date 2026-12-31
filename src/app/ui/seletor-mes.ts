import { Component, model } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { somarMeses } from '../dominio';
import { MesPipe } from './formatos';

@Component({
  selector: 'app-seletor-mes',
  imports: [MatButtonModule, MatIconModule, MesPipe],
  template: `
    <div class="seletor">
      <button mat-icon-button (click)="mes.set(anterior())" aria-label="Mês anterior"><mat-icon>chevron_left</mat-icon></button>
      <span class="rotulo">{{ mes() | mes: true }}</span>
      <button mat-icon-button (click)="mes.set(proximo())" aria-label="Próximo mês"><mat-icon>chevron_right</mat-icon></button>
    </div>
  `,
  styles: `
    .seletor { display: inline-flex; align-items: center; gap: 4px; }
    .rotulo { font: var(--mat-sys-title-medium); min-width: min(160px, 34vw); text-align: center; }
  `,
})
export class SeletorMes {
  readonly mes = model.required<string>();
  protected anterior(): string {
    return somarMeses(this.mes(), -1);
  }
  protected proximo(): string {
    return somarMeses(this.mes(), 1);
  }
}
