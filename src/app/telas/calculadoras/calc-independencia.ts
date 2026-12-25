import { Component, computed, inject, linkedSignal, untracked } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatInputModule } from '@angular/material/input';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { independenciaFinanceira, rendimentoNominal, rendimentoReal } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';
import { textoTempo } from './tempo';

/** Quanto preciso para viver de renda e em quanto tempo chego lá. */
@Component({
  selector: 'app-calc-independencia',
  imports: [FormField, MatInputModule, CampoDinheiro, CampoPercentual, Valor],
  styleUrl: './calc.scss',
  template: `
    <p class="ajuda">Regra da retirada segura: com uma taxa de retirada de 4% ao ano, o patrimônio precisa ser 25 vezes o gasto anual. Rendimento real = acima da inflação.</p>
    <div class="campos">
      <mat-form-field subscriptSizing="dynamic"><mat-label>Renda mensal desejada (R$)</mat-label><input matInput appDinheiro [formField]="f.renda" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Taxa de retirada ao ano (%)</mat-label><input matInput appPercentual [formField]="f.retirada" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Patrimônio investido hoje (R$)</mat-label><input matInput appDinheiro [formField]="f.patrimonio" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Aporte por mês (R$)</mat-label><input matInput appDinheiro [formField]="f.aporte" /></mat-form-field>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Rendimento real ao ano (%)</mat-label><input matInput appPercentual [formField]="f.real" /></mat-form-field>
    </div>
    @if (r(); as r) {
      <div class="resultado">
        <div class="numero destaque"><span class="rotulo">Patrimônio necessário</span><strong><app-valor [centavos]="r.patrimonioNecessario" /></strong><span class="sub">valores de hoje</span></div>
        <div class="numero"><span class="rotulo">Falta</span><strong><app-valor [centavos]="r.falta" /></strong></div>
        <div class="numero"><span class="rotulo">Tempo até lá</span><strong>{{ tempo(r.meses) }}</strong>@if (idade() && r.meses !== nunca) { <span class="sub">aos {{ idadeEm(r.meses) }} anos</span> }</div>
      </div>
    }
  `,
})
export class CalcIndependencia {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  protected readonly nunca = Number.POSITIVE_INFINITY;
  protected readonly idade = computed(() => this.dados.perfil()?.idade ?? null);
  protected readonly m = linkedSignal({
    source: this.dados.perfilPronto,
    computation: () =>
      untracked(() => {
        const p = this.dados.perfil();
        const real = p ? Math.round(rendimentoReal(rendimentoNominal(p.classes, p.cenarios.base.ajuste), p.cenarios.base.inflacao) * 10000) : 400;
        return {
          renda: p?.rendaDesejada || 500000,
          retirada: p?.taxaRetirada ?? 400,
          patrimonio: this.visao.reserva() + this.visao.investimentos(),
          aporte: p?.aporteMensal || 100000,
          real,
        };
      }),
  });
  protected readonly f = form(this.m, (s) => {
    for (const c of [s.renda, s.patrimonio, s.aporte]) {
      numeroValido(c);
      min(c, 0);
    }
    numeroValido(s.retirada, 'Percentual inválido');
    min(s.retirada, 1);
    max(s.retirada, 10000);
    numeroValido(s.real, 'Percentual inválido');
  });
  protected readonly r = computed(() => {
    if (this.f().invalid()) return null;
    const v = this.m();
    return independenciaFinanceira({ rendaMensal: v.renda, taxaRetirada: v.retirada, patrimonioAtual: v.patrimonio, aporteMensal: v.aporte, rendimentoRealAnual: v.real });
  });
  protected tempo = textoTempo;
  protected idadeEm(meses: number): number {
    return (this.idade() ?? 0) + Math.ceil(meses / 12);
  }
}
