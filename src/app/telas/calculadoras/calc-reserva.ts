import { Component, computed, inject, linkedSignal, untracked } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { reservaEmergencia } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';
import { textoTempo } from './tempo';

/** Reserva de emergência: ideal, quanto falta e em quanto tempo completa. */
@Component({
  selector: 'app-calc-reserva',
  imports: [FormField, MatInputModule, MatProgressBarModule, CampoDinheiro, CampoPercentual, Valor],
  styleUrl: './calc.scss',
  template: `
    <p class="ajuda">Costuma-se guardar de 3 a 6 meses de gastos (mais se a renda for variável), em aplicação de liquidez diária.</p>
    <div class="campos">
      <mat-form-field subscriptSizing="dynamic"><mat-label>Gasto mensal (R$)</mat-label><input matInput appDinheiro [formField]="f.gasto" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Meses de reserva</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.meses" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Reserva atual (R$)</mat-label><input matInput appDinheiro [formField]="f.atual" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Quanto guardar por mês (R$)</mat-label><input matInput appDinheiro [formField]="f.aporte" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Rendimento ao ano (%)</mat-label><input matInput appPercentual [formField]="f.rendimento" /></mat-form-field>
    </div>
    @if (r(); as r) {
      <div class="resultado">
        <div class="numero destaque"><span class="rotulo">Reserva ideal</span><strong><app-valor [centavos]="r.ideal" /></strong></div>
        <div class="numero"><span class="rotulo">Falta</span><strong><app-valor [centavos]="r.falta" /></strong><span class="sub">hoje cobre {{ cobertura(r.cobertura) }} de gastos</span></div>
        <div class="numero"><span class="rotulo">Completa em</span><strong>{{ r.falta === 0 ? 'já está completa' : tempo(r.meses) }}</strong></div>
      </div>
      <mat-progress-bar mode="determinate" [value]="r.ideal ? (m().atual / r.ideal) * 100 : 0" aria-label="Reserva atual em relação à ideal" />
    }
  `,
})
export class CalcReserva {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  protected readonly m = linkedSignal({
    source: this.dados.perfilPronto,
    computation: () =>
      untracked(() => ({
        gasto: Math.round(this.visao.gastoMedio().valor) || 400000,
        meses: this.dados.perfil()?.mesesReserva ?? 6,
        atual: this.visao.reserva(),
        aporte: this.visao.divisaoAporte()?.reserva || 50000,
        rendimento: 1000,
      })),
  });
  protected readonly f = form(this.m, (s) => {
    for (const c of [s.gasto, s.atual, s.aporte]) {
      numeroValido(c);
      min(c, 0);
    }
    numeroValido(s.rendimento, 'Percentual inválido');
    min(s.meses, 1);
    max(s.meses, 36);
  });
  protected readonly r = computed(() => {
    if (this.f().invalid()) return null;
    const v = this.m();
    return reservaEmergencia({ gastoMensal: v.gasto, meses: Math.trunc(v.meses), reservaAtual: v.atual, aporteMensal: v.aporte, rendimentoAnual: v.rendimento });
  });
  protected tempo = textoTempo;
  protected cobertura(meses: number): string {
    return `${meses.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mês(es)`;
  }
}
