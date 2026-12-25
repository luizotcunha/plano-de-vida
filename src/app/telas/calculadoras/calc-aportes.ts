import { Component, computed, inject, linkedSignal, signal, untracked } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { aporteNecessario, mesesParaObjetivo, simularAportes, somarMesesData } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { DinheiroPipe } from '../../ui/formatos';
import { GraficoLinhas, SerieGrafico } from '../../ui/grafico-linhas';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';
import { textoTempo } from './tempo';

type Modo = 'quantoTerei' | 'quantoAportar' | 'quantoTempo';

/** Calculadora de aportes mensais (juros compostos). */
@Component({
  selector: 'app-calc-aportes',
  imports: [FormField, MatButtonModule, MatButtonToggleModule, MatInputModule, CampoDinheiro, CampoPercentual, DinheiroPipe, GraficoLinhas, Valor],
  styleUrl: './calc.scss',
  template: `
    <p class="ajuda">Juros compostos com aporte no fim de cada mês. Começa com os seus números do perfil; mude à vontade.</p>
    <mat-button-toggle-group class="modos" [value]="modo()" (change)="modo.set($event.value)" aria-label="Pergunta" [hideSingleSelectionIndicator]="true">
      <mat-button-toggle value="quantoTerei">Quanto vou ter</mat-button-toggle>
      <mat-button-toggle value="quantoAportar">Quanto aportar</mat-button-toggle>
      <mat-button-toggle value="quantoTempo">Em quanto tempo</mat-button-toggle>
    </mat-button-toggle-group>

    <div class="campos">
      <mat-form-field subscriptSizing="dynamic"><mat-label>Valor inicial (R$)</mat-label><input matInput appDinheiro [formField]="f.inicial" /></mat-form-field>
      @if (modo() !== 'quantoAportar') {
        <mat-form-field subscriptSizing="dynamic"><mat-label>Aporte por mês (R$)</mat-label><input matInput appDinheiro [formField]="f.aporte" /></mat-form-field>
      }
      @if (modo() !== 'quantoTerei') {
        <mat-form-field subscriptSizing="dynamic"><mat-label>Quero chegar a (R$)</mat-label><input matInput appDinheiro [formField]="f.objetivo" /></mat-form-field>
      }
      <mat-form-field subscriptSizing="dynamic"><mat-label>Rendimento ao ano (%)</mat-label><input matInput appPercentual [formField]="f.rendimento" /></mat-form-field>
      @if (modo() !== 'quantoTempo') {
        <mat-form-field subscriptSizing="dynamic"><mat-label>Prazo (anos)</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.anos" /></mat-form-field>
      }
      @if (modo() === 'quantoTerei') {
        <mat-form-field subscriptSizing="dynamic"><mat-label>Aumento do aporte por ano (%)</mat-label><input matInput appPercentual [formField]="f.aumento" /></mat-form-field>
      }
      <mat-form-field subscriptSizing="dynamic"><mat-label>Inflação ao ano (%)</mat-label><input matInput appPercentual [formField]="f.inflacao" /></mat-form-field>
    </div>

    @if (resultado(); as r) {
      <div class="resultado">
        @switch (modo()) {
          @case ('quantoAportar') {
            <div class="numero destaque"><span class="rotulo">Aporte necessário por mês</span><strong><app-valor [centavos]="r.aporte" /></strong><span class="sub">por {{ m().anos }} ano(s)</span></div>
          }
          @case ('quantoTempo') {
            <div class="numero destaque"><span class="rotulo">Tempo até chegar</span><strong>{{ tempo(r.meses) }}</strong></div>
          }
        }
        <div class="numero" [class.destaque]="modo() === 'quantoTerei'"><span class="rotulo">Valor final</span><strong><app-valor [centavos]="r.final.saldo" /></strong><span class="sub">em valores de hoje: {{ r.final.saldoReal | dinheiro }}</span></div>
        <div class="numero"><span class="rotulo">Total investido</span><strong><app-valor [centavos]="r.final.aportado" /></strong></div>
        <div class="numero"><span class="rotulo">Juros ganhos</span><strong><app-valor [centavos]="r.final.juros" sinal="entrada" /></strong><span class="sub">{{ pctJuros(r.final) }} do valor final</span></div>
      </div>
      @if (modo() !== 'quantoTerei') {
        <button mat-stroked-button (click)="criarMeta(r.meses)">Criar meta com este objetivo</button>
      }
      @if (r.anos.length > 1) {
        <div class="bloco" style="margin-top: 16px">
          <app-grafico-linhas titulo="Evolução ano a ano" [rotulosX]="r.rotulos" [series]="r.series" [referencia]="modo() !== 'quantoTerei' ? { nome: 'Objetivo', valor: m().objetivo } : null" prefixoX="Ano " />
        </div>
      }
    } @else if (impossivel()) {
      <p class="veredito">Com esse aporte e rendimento, não chega ao objetivo em 100 anos.</p>
    }
    <p class="nota">Rendimento e inflação são hipóteses; o resultado é uma estimativa, sem impostos e taxas.</p>
  `,
})
export class CalcAportes {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  private readonly relogio = inject(Relogio);
  private readonly snack = inject(MatSnackBar);
  protected readonly modo = signal<Modo>('quantoTerei');

  protected readonly m = linkedSignal({
    source: this.dados.perfilPronto,
    computation: () =>
      untracked(() => {
        const p = this.dados.perfil();
        const soma = p?.classes.reduce((s, c) => s + c.percentual, 0) ?? 0;
        const rend = p && soma ? Math.round(p.classes.reduce((s, c) => s + c.percentual * c.rendimento, 0) / soma) : 1000;
        return {
          inicial: this.visao.investimentos(),
          aporte: p?.aporteMensal || 100000,
          objetivo: 100000000,
          rendimento: rend,
          anos: 10,
          aumento: p?.crescimentoAporte ?? 0,
          inflacao: p?.cenarios.base.inflacao ?? 450,
        };
      }),
  });
  protected readonly f = form(this.m, (s) => {
    for (const c of [s.inicial, s.aporte, s.objetivo]) {
      numeroValido(c);
      min(c, 0);
    }
    for (const c of [s.rendimento, s.aumento, s.inflacao]) numeroValido(c, 'Percentual inválido');
    min(s.anos, 1);
    max(s.anos, 100);
  });

  private readonly calculo = computed(() => {
    if (this.f().invalid()) return null;
    const v = this.m();
    const modo = this.modo();
    let meses = Math.trunc(v.anos) * 12;
    let aporte = v.aporte;
    if (modo === 'quantoAportar') aporte = aporteNecessario({ objetivo: v.objetivo, inicial: v.inicial, rendimentoAnual: v.rendimento, meses });
    if (modo === 'quantoTempo') meses = mesesParaObjetivo({ objetivo: v.objetivo, inicial: v.inicial, aporteMensal: v.aporte, rendimentoAnual: v.rendimento });
    if (!Number.isFinite(meses)) return { impossivel: true as const };
    const pontos = simularAportes({
      inicial: v.inicial,
      aporteMensal: aporte,
      rendimentoAnual: v.rendimento,
      meses: Math.max(meses, 1),
      aumentoAnualAporte: modo === 'quantoTerei' ? v.aumento : 0,
      inflacaoAnual: v.inflacao,
    });
    const final = pontos[pontos.length - 1];
    const anos = pontos.filter((pt) => pt.mes % 12 === 0 || pt.mes === pontos.length);
    const series: SerieGrafico[] = [
      { nome: 'Saldo', cor: 1, valores: anos.map((a) => a.saldo) },
      { nome: 'Total investido', cor: 2, valores: anos.map((a) => a.aportado) },
      { nome: 'Em valores de hoje', cor: 3, valores: anos.map((a) => a.saldoReal) },
    ];
    return { impossivel: false as const, aporte, meses, final, anos, rotulos: anos.map((a) => Math.ceil(a.mes / 12)), series };
  });
  protected readonly resultado = computed(() => {
    const c = this.calculo();
    return c && !c.impossivel ? c : null;
  });
  protected readonly impossivel = computed(() => !!this.calculo()?.impossivel);

  protected tempo = textoTempo;
  protected pctJuros(p: { saldo: number; juros: number }): string {
    return p.saldo > 0 ? `${Math.round((p.juros / p.saldo) * 100)}%` : '0%';
  }

  protected criarMeta(meses: number): void {
    const v = this.m();
    this.dados.criar('metas', {
      nome: 'Objetivo da calculadora',
      valorHoje: v.objetivo,
      guardadoInicial: Math.min(v.inicial, v.objetivo),
      prazo: somarMesesData(this.relogio.hoje(), Math.max(1, meses)),
    });
    this.snack.open('Meta criada. Renomeie em Metas.', undefined, { duration: 4000 });
  }
}
