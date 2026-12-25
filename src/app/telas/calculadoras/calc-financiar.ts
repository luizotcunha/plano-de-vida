import { Component, computed, signal } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatInputModule } from '@angular/material/input';
import { financiarOuJuntar } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';
import { textoTempo } from './tempo';

/** Financiar um bem ou juntar o dinheiro antes. */
@Component({
  selector: 'app-calc-financiar',
  imports: [FormField, MatInputModule, CampoDinheiro, CampoPercentual, Valor],
  styleUrl: './calc.scss',
  template: `
    <p class="ajuda">Compara financiar um bem com guardar a mesma parcela todo mês até ter o dinheiro. O preço do bem é considerado fixo (valores de hoje).</p>
    <div class="campos">
      <mat-form-field subscriptSizing="dynamic"><mat-label>Valor do bem (R$)</mat-label><input matInput appDinheiro [formField]="f.valorBem" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Entrada (R$)</mat-label><input matInput appDinheiro [formField]="f.entrada" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Juros do financiamento ao mês (%)</mat-label><input matInput appPercentual [formField]="f.jurosFinanciamento" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Prazo (meses)</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.prazoMeses" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Rendimento da aplicação ao mês (%)</mat-label><input matInput appPercentual [formField]="f.rendimentoMensal" /></mat-form-field>
    </div>
    @if (r(); as r) {
      <div class="comparacao">
        <div class="bloco">
          <h3>Financiando</h3>
          <p>Parcela: <strong><app-valor [centavos]="r.parcela" /></strong></p>
          <p>Total pago: <app-valor [centavos]="r.totalFinanciado" /></p>
          <p>Juros: <strong><app-valor [centavos]="r.jurosFinanciamento" /></strong></p>
        </div>
        <div class="bloco">
          <h3>Juntando a mesma parcela</h3>
          <p>Compra em <strong>{{ tempo(r.mesesJuntando) }}</strong></p>
          <p>Total guardado: <app-valor [centavos]="r.totalJuntado" /></p>
          <p>Rendimento ganho: <strong><app-valor [centavos]="r.rendimentoJuntando" sinal="entrada" /></strong></p>
        </div>
      </div>
    }
  `,
})
export class CalcFinanciar {
  private readonly m = signal({ valorBem: 5000000, entrada: 1000000, jurosFinanciamento: 150, prazoMeses: 48, rendimentoMensal: 80 });
  protected readonly f = form(this.m, (s) => {
    for (const c of [s.valorBem, s.entrada]) {
      numeroValido(c);
      min(c, 0);
    }
    numeroValido(s.jurosFinanciamento, 'Percentual inválido');
    numeroValido(s.rendimentoMensal, 'Percentual inválido');
    min(s.prazoMeses, 1);
    max(s.prazoMeses, 480);
  });
  protected readonly r = computed(() => {
    if (this.f().invalid()) return null;
    const v = this.m();
    if (v.valorBem <= v.entrada) return null;
    return financiarOuJuntar({ ...v, prazoMeses: Math.trunc(v.prazoMeses) });
  });
  protected tempo = textoTempo;
}
