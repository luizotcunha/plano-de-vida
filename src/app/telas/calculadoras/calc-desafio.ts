import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, min, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { desafio52Semanas } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { DataPipe } from '../../ui/formatos';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';

/** Desafio das 52 semanas. */
@Component({
  selector: 'app-calc-desafio',
  imports: [FormField, MatButtonModule, MatCheckboxModule, MatInputModule, CampoDinheiro, DataPipe, Valor],
  styleUrl: './calc.scss',
  styles: `
    .semanas { display: grid; gap: 4px 16px; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); margin-top: 12px; }
    .semana { display: flex; gap: 8px; justify-content: space-between; border-bottom: 1px solid var(--mat-sys-outline-variant); padding: 4px 0; font: var(--mat-sys-body-small); }
    .acum { color: var(--mat-sys-on-surface-variant); }
  `,
  template: `
    <p class="ajuda">Guarde um valor que cresce toda semana. No formato clássico (R$ 5 + R$ 5 por semana), junta R$ 6.890 em um ano.</p>
    <div class="campos">
      <mat-form-field subscriptSizing="dynamic"><mat-label>Valor da 1ª semana (R$)</mat-label><input matInput appDinheiro [formField]="f.valorInicial" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Aumento por semana (R$)</mat-label><input matInput appDinheiro [formField]="f.incremento" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Começa em</mat-label><input matInput type="date" [formField]="f.inicio" /></mat-form-field>
      <mat-checkbox [formField]="f.invertido">Começar pelo maior valor</mat-checkbox>
    </div>
    @if (r(); as r) {
      <div class="resultado">
        <div class="numero destaque total"><span class="rotulo">Total em 52 semanas</span><strong><app-valor [centavos]="r.total" /></strong></div>
      </div>
      <button mat-flat-button (click)="criarMeta()">Criar meta com este valor</button>
      <div class="semanas">
        @for (s of r.semanas; track s.semana) {
          <div class="semana"><span>Sem. {{ s.semana }} · {{ s.data | data: true }}</span><strong><app-valor [centavos]="s.valor" /></strong><span class="acum"><app-valor [centavos]="s.acumulado" /></span></div>
        }
      </div>
    }
  `,
})
export class CalcDesafio {
  private readonly dados = inject(Dados);
  private readonly snack = inject(MatSnackBar);
  private readonly m = signal({ valorInicial: 500, incremento: 500, invertido: false, inicio: inject(Relogio).hoje() });
  protected readonly f = form(this.m, (s) => {
    numeroValido(s.valorInicial);
    min(s.valorInicial, 1);
    numeroValido(s.incremento);
    min(s.incremento, 0);
    required(s.inicio);
  });
  protected readonly r = computed(() => (this.f().invalid() ? null : desafio52Semanas(this.m())));
  protected criarMeta(): void {
    const r = this.r();
    if (!r) return;
    this.dados.criar('metas', { nome: 'Desafio 52 semanas', valorHoje: r.total, guardadoInicial: 0, prazo: r.semanas[51].data });
    this.snack.open('Meta "Desafio 52 semanas" criada. Registre cada semana como aporte para a meta.', undefined, { duration: 5000 });
  }
}
