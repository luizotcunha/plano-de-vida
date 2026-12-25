import { Component, computed, inject, linkedSignal, untracked } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatInputModule } from '@angular/material/input';
import { Dados } from '../../dados/dados';
import { poderDeCompra } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';

/** Efeito da inflação no poder de compra. */
@Component({
  selector: 'app-calc-poder',
  imports: [FormField, MatInputModule, CampoDinheiro, CampoPercentual, Valor],
  styleUrl: './calc.scss',
  template: `
    <p class="ajuda">Quanto vai custar no futuro o que hoje custa esse valor, e quanto esse mesmo dinheiro vai valer se ficar parado.</p>
    <div class="campos">
      <mat-form-field subscriptSizing="dynamic"><mat-label>Valor hoje (R$)</mat-label><input matInput appDinheiro [formField]="f.valor" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Inflação ao ano (%)</mat-label><input matInput appPercentual [formField]="f.inflacao" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Daqui a (anos)</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.anos" /></mat-form-field>
    </div>
    @if (r(); as r) {
      <div class="resultado">
        <div class="numero destaque"><span class="rotulo">Vai custar</span><strong><app-valor [centavos]="r.precoFuturo" /></strong><span class="sub">o que hoje custa <app-valor [centavos]="m().valor" /></span></div>
        <div class="numero"><span class="rotulo">Dinheiro parado vale</span><strong><app-valor [centavos]="r.valorReal" /></strong><span class="sub">em valores de hoje</span></div>
        <div class="numero"><span class="rotulo">Perda de poder de compra</span><strong>{{ pct(r.perda) }}</strong></div>
      </div>
    }
  `,
})
export class CalcPoder {
  private readonly dados = inject(Dados);
  protected readonly m = linkedSignal({
    source: this.dados.perfilPronto,
    computation: () => untracked(() => ({ valor: 10000000, inflacao: this.dados.perfil()?.cenarios.base.inflacao ?? 450, anos: 10 })),
  });
  protected readonly f = form(this.m, (s) => {
    numeroValido(s.valor);
    min(s.valor, 1);
    numeroValido(s.inflacao, 'Percentual inválido');
    min(s.anos, 0);
    max(s.anos, 100);
  });
  protected readonly r = computed(() => (this.f().invalid() ? null : poderDeCompra({ valor: this.m().valor, inflacaoAnual: this.m().inflacao, anos: this.m().anos })));
  protected pct(f: number): string {
    return `${(f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  }
}
