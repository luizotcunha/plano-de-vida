import { Component, computed, signal } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatInputModule } from '@angular/material/input';
import { cdbEquivalente, compararInvestimentos } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { PercentualPipe } from '../../ui/formatos';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';

/** CDB x LCI/LCA x poupança, com IR regressivo. */
@Component({
  selector: 'app-calc-investimentos',
  imports: [FormField, MatInputModule, CampoDinheiro, CampoPercentual, PercentualPipe, Valor],
  styleUrl: './calc.scss',
  styles: `
    .cartoes { display: none; gap: 8px; margin-top: 12px; }
    @media (max-width: 599px) { .cartoes { display: grid; } .tabela { display: none; } }
  `,
  template: `
    <p class="ajuda">Informe o CDI e a Selic atuais (veja no site do Banco Central ou da sua corretora). O CDB paga IR pela tabela regressiva; LCI/LCA e poupança são isentas.</p>
    <div class="campos">
      <mat-form-field subscriptSizing="dynamic"><mat-label>Valor aplicado (R$)</mat-label><input matInput appDinheiro [formField]="f.valor" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Prazo (meses)</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.meses" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>CDI ao ano (%)</mat-label><input matInput appPercentual [formField]="f.cdi" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Selic ao ano (%)</mat-label><input matInput appPercentual [formField]="f.selic" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>CDB: % do CDI</mat-label><input matInput appPercentual [formField]="f.cdb" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>LCI/LCA: % do CDI</mat-label><input matInput appPercentual [formField]="f.lci" /></mat-form-field>
    </div>
    @if (r(); as r) {
      <div class="cartoes">
        @for (x of r.lista; track x.nome; let primeiro = $first) {
          <div class="numero" [class.destaque]="primeiro">
            <span class="rotulo">{{ x.nome }}@if (primeiro) { · melhor }</span>
            <strong><app-valor [centavos]="x.liquido" /></strong>
            <span class="sub">líquido · ganho de {{ pct(x.rentabilidade) }}@if (x.ir) { · IR <app-valor [centavos]="x.ir" /> }</span>
          </div>
        }
      </div>
      <table class="tabela">
        <thead><tr><th>Investimento</th><th class="num">Bruto</th><th class="num">IR</th><th class="num">Líquido</th><th class="num">Ganho</th></tr></thead>
        <tbody>
          @for (x of r.lista; track x.nome; let primeiro = $first) {
            <tr>
              <td>@if (primeiro) { <strong>{{ x.nome }}</strong> · melhor } @else { {{ x.nome }} }</td>
              <td class="num"><app-valor [centavos]="x.bruto" /></td>
              <td class="num"><app-valor [centavos]="x.ir" /></td>
              <td class="num"><strong><app-valor [centavos]="x.liquido" /></strong></td>
              <td class="num">{{ pct(x.rentabilidade) }}</td>
            </tr>
          }
        </tbody>
      </table>
      <p class="nota">Para este prazo, um CDB precisa pagar pelo menos <strong>{{ r.equivalente | percentual }} do CDI</strong> para empatar com a LCI/LCA de {{ m().lci | percentual }}. Estimativa sem taxas; a TR da poupança é considerada zero.</p>
    }
  `,
})
export class CalcInvestimentos {
  protected readonly m = signal({ valor: 1000000, meses: 24, cdi: 1000, selic: 1000, cdb: 11000, lci: 9000 });
  protected readonly f = form(this.m, (s) => {
    numeroValido(s.valor);
    min(s.valor, 1);
    for (const c of [s.cdi, s.selic, s.cdb, s.lci]) numeroValido(c, 'Percentual inválido');
    min(s.meses, 1);
    max(s.meses, 600);
  });
  protected readonly r = computed(() => {
    if (this.f().invalid()) return null;
    const v = this.m();
    const meses = Math.trunc(v.meses);
    return {
      lista: compararInvestimentos({ valor: v.valor, meses, cdiAnual: v.cdi, selicAnual: v.selic, cdbPercentualCdi: v.cdb, lciPercentualCdi: v.lci }),
      equivalente: cdbEquivalente(v.lci, meses),
    };
  });
  protected pct(f: number): string {
    return `${(f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  }
}
