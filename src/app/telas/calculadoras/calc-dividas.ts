import { Component, computed, inject, linkedSignal, untracked } from '@angular/core';
import { applyEach, form, FormField, min, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Dados } from '../../dados/dados';
import { simularDividas } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { Valor } from '../../ui/valor';
import { numeroValido } from '../../ui/validacoes';
import { textoTempo } from './tempo';

interface LinhaDivida {
  nome: string;
  saldo: number;
  jurosMensal: number;
  parcelaMinima: number;
}

/** Quitar dívidas: avalanche x bola de neve. */
@Component({
  selector: 'app-calc-dividas',
  imports: [FormField, MatButtonModule, MatIconModule, MatInputModule, CampoDinheiro, CampoPercentual, Valor],
  styleUrl: './calc.scss',
  template: `
    <p class="ajuda">
      <strong>Avalanche</strong>: paga primeiro a dívida de juros maiores (gasta menos com juros).
      <strong>Bola de neve</strong>: paga primeiro a menor dívida (quita uma logo e anima a continuar).
      O valor extra e as parcelas das dívidas já quitadas vão para a próxima da fila.
    </p>
    @for (l of f.linhas; track $index; let i = $index) {
      <div class="campos">
        <mat-form-field subscriptSizing="dynamic"><mat-label>Dívida</mat-label><input matInput [formField]="l.nome" /></mat-form-field>
        <mat-form-field subscriptSizing="dynamic"><mat-label>Saldo devedor (R$)</mat-label><input matInput appDinheiro [formField]="l.saldo" /></mat-form-field>
        <mat-form-field subscriptSizing="dynamic"><mat-label>Juros ao mês (%)</mat-label><input matInput appPercentual [formField]="l.jurosMensal" /></mat-form-field>
        <mat-form-field subscriptSizing="dynamic"><mat-label>Parcela mínima (R$)</mat-label><input matInput appDinheiro [formField]="l.parcelaMinima" /></mat-form-field>
        <button mat-icon-button class="remover" type="button" (click)="remover(i)" aria-label="Remover dívida"><mat-icon>delete</mat-icon></button>
      </div>
    }
    <div class="campos">
      <button mat-stroked-button type="button" (click)="adicionar()"><mat-icon>add</mat-icon> Dívida</button>
      <mat-form-field subscriptSizing="dynamic"><mat-label>Valor extra por mês (R$)</mat-label><input matInput appDinheiro [formField]="f.extra" /></mat-form-field>
    </div>
    @if (r(); as r) {
      <div class="comparacao">
        @for (x of r.lista; track x.estrategia) {
          <div class="bloco">
            <h3>{{ x.estrategia === 'avalanche' ? 'Avalanche' : 'Bola de neve' }}</h3>
            <p>Quita em <strong>{{ tempo(x.meses) }}</strong></p>
            @if (x.quita) {
              <p>Juros pagos: <strong><app-valor [centavos]="x.jurosTotal" /></strong> · total pago <app-valor [centavos]="x.totalPago" /></p>
              <ol>@for (o of x.ordem; track o.nome) { <li>{{ o.nome }} — mês {{ o.mes }}</li> }</ol>
            }
          </div>
        }
      </div>
      @if (r.economia > 0) { <p class="veredito">A avalanche economiza <app-valor [centavos]="r.economia" /> em juros.</p> }
    } @else {
      <p class="nota">Preencha saldo, juros e parcela mínima de pelo menos uma dívida.</p>
    }
  `,
})
export class CalcDividas {
  private readonly dados = inject(Dados);
  protected readonly m = linkedSignal({
    source: this.dados.carregado,
    computation: () =>
      untracked(() => {
        const linhas: LinhaDivida[] = this.dados
          .patrimonio()
          .filter((i) => i.tipo === 'divida')
          .map((i) => ({ nome: i.nome, saldo: i.saldo, jurosMensal: 0, parcelaMinima: 0 }));
        return { extra: 0, linhas: linhas.length ? linhas : [{ nome: 'Dívida 1', saldo: 0, jurosMensal: 0, parcelaMinima: 0 }] };
      }),
  });
  protected readonly f = form(this.m, (s) => {
    numeroValido(s.extra);
    min(s.extra, 0);
    applyEach(s.linhas, (l) => {
      required(l.nome);
      numeroValido(l.saldo);
      min(l.saldo, 0);
      numeroValido(l.jurosMensal, 'Percentual inválido');
      min(l.jurosMensal, 0);
      numeroValido(l.parcelaMinima);
      min(l.parcelaMinima, 0);
    });
  });
  protected readonly r = computed(() => {
    if (this.f().invalid()) return null;
    const { linhas, extra } = this.m();
    if (!linhas.some((l) => l.saldo > 0)) return null;
    const av = simularDividas(linhas, extra, 'avalanche');
    const bn = simularDividas(linhas, extra, 'bolaDeNeve');
    return { lista: [av, bn], economia: av.quita && bn.quita ? bn.jurosTotal - av.jurosTotal : 0 };
  });
  protected tempo(meses: number): string {
    return Number.isFinite(meses) ? textoTempo(meses) : 'nunca (a parcela não cobre os juros)';
  }
  protected adicionar(): void {
    this.m.update((d) => ({ ...d, linhas: [...d.linhas, { nome: `Dívida ${d.linhas.length + 1}`, saldo: 0, jurosMensal: 0, parcelaMinima: 0 }] }));
  }
  protected remover(i: number): void {
    this.m.update((d) => ({ ...d, linhas: d.linhas.filter((_, j) => j !== i) }));
  }
}
