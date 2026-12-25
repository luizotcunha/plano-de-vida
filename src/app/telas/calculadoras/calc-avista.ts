import { Component, computed, signal } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatInputModule } from '@angular/material/input';
import { avistaOuParcelado } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';

/** À vista com desconto ou parcelado com o dinheiro aplicado? */
@Component({
  selector: 'app-calc-avista',
  imports: [FormField, MatInputModule, MatCheckboxModule, CampoDinheiro, CampoPercentual, Valor],
  styleUrl: './calc.scss',
  template: `
    <p class="ajuda">Compara pagar à vista com pagar parcelado deixando o dinheiro rendendo até cada parcela vencer.</p>
    <div class="campos">
      <mat-form-field subscriptSizing="dynamic"><mat-label>Preço à vista (R$)</mat-label><input matInput appDinheiro [formField]="f.avista" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Número de parcelas</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.parcelas" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Valor de cada parcela (R$)</mat-label><input matInput appDinheiro [formField]="f.parcela" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Rendimento da aplicação ao ano (%)</mat-label><input matInput appPercentual [formField]="f.rendimento" /></mat-form-field>
      <mat-checkbox [formField]="f.primeiraHoje">Primeira parcela hoje (entrada)</mat-checkbox>
    </div>
    @if (r(); as r) {
      <p class="veredito">
        @switch (r.melhor) {
          @case ('avista') { Melhor <strong>à vista</strong>: você economiza <app-valor [centavos]="r.vantagemAvista" /> em valores de hoje. }
          @case ('parcelado') { Melhor <strong>parcelado</strong> (com o dinheiro aplicado): vantagem de <app-valor [centavos]="-r.vantagemAvista" /> em valores de hoje. }
          @default { Tanto faz: a diferença é pequena. }
        }
      </p>
      <div class="resultado">
        <div class="numero"><span class="rotulo">Total parcelado</span><strong><app-valor [centavos]="r.totalParcelado" /></strong></div>
        <div class="numero"><span class="rotulo">Parcelas em valores de hoje</span><strong><app-valor [centavos]="r.valorPresenteParcelas" /></strong><span class="sub">descontado o rendimento</span></div>
        <div class="numero"><span class="rotulo">Juros embutidos no parcelado</span><strong>{{ juros(r.jurosEmbutidosMensal) }}</strong><span class="sub">ao mês, sobre o preço à vista</span></div>
      </div>
    }
  `,
})
export class CalcAvista {
  private readonly m = signal({ avista: 90000, parcelas: 10, parcela: 10000, rendimento: 1000, primeiraHoje: false });
  protected readonly f = form(this.m, (s) => {
    for (const c of [s.avista, s.parcela]) {
      numeroValido(c);
      min(c, 1);
    }
    numeroValido(s.rendimento, 'Percentual inválido');
    min(s.parcelas, 1);
    max(s.parcelas, 120);
  });
  protected readonly r = computed(() => {
    if (this.f().invalid()) return null;
    const v = this.m();
    return avistaOuParcelado({ precoAvista: v.avista, valorParcela: v.parcela, parcelas: Math.trunc(v.parcelas), rendimentoAnual: v.rendimento, primeiraHoje: v.primeiraHoje });
  });
  protected juros(f: number): string {
    return `${(f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  }
}
