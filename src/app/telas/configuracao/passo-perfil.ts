import { Component, inject, linkedSignal, output, untracked } from '@angular/core';
import { form, FormField, max, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { VERSAO_DADOS } from '../../dados/colecoes';
import { perfilPadrao } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { numeroValido } from '../../ui/validacoes';

const CAMPOS = [
  'idade', 'idadeAlvo', 'inicioUso', 'aporteMensal', 'crescimentoAporte', 'rendaDesejada',
  'taxaRetirada', 'mesesReserva', 'pctReserva', 'gastoMedioManual',
] as const;

@Component({
  selector: 'app-passo-perfil',
  imports: [FormField, MatInputModule, MatButtonModule, CampoDinheiro, CampoPercentual],
  styleUrl: './estilos.scss',
  template: `
    <form (submit)="salvar(); $event.preventDefault()">
      <p class="ajuda">Dados usados no planejamento. Valores em reais (ex.: 1.500,00) e percentuais como 4,5.</p>
      <div class="grade">
        <mat-form-field><mat-label>Idade</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.idade" /></mat-form-field>
        <mat-form-field><mat-label>Idade alvo (independência)</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.idadeAlvo" /></mat-form-field>
        <mat-form-field><mat-label>Início do uso do app</mat-label><input matInput type="date" [formField]="f.inicioUso" /></mat-form-field>
        <mat-form-field><mat-label>Aporte mensal (R$)</mat-label><input matInput appDinheiro [formField]="f.aporteMensal" /></mat-form-field>
        <mat-form-field><mat-label>Crescimento anual do aporte (%)</mat-label><input matInput appPercentual [formField]="f.crescimentoAporte" /></mat-form-field>
        <mat-form-field><mat-label>Renda mensal desejada (R$, valores de hoje)</mat-label><input matInput appDinheiro [formField]="f.rendaDesejada" /></mat-form-field>
        <mat-form-field><mat-label>Taxa de retirada anual (%)</mat-label><input matInput appPercentual [formField]="f.taxaRetirada" /></mat-form-field>
        <mat-form-field><mat-label>Meses de reserva</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.mesesReserva" /></mat-form-field>
        <mat-form-field><mat-label>Parte do aporte para a reserva (%)</mat-label><input matInput appPercentual [formField]="f.pctReserva" /></mat-form-field>
        <mat-form-field>
          <mat-label>Gasto médio mensal inicial (R$)</mat-label>
          <input matInput appDinheiro [formField]="f.gastoMedioManual" />
          <mat-hint>Usado até o app ter 3 meses de histórico</mat-hint>
        </mat-form-field>
      </div>
      @if (f().invalid() && f().touched()) { <p class="erro">Confira os campos: valores inválidos ou fora do limite.</p> }
      <div class="acoes"><button mat-flat-button type="submit">Salvar e continuar</button></div>
    </form>
  `,
})
export class PassoPerfil {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  readonly salvo = output<void>();
  private readonly padrao = perfilPadrao(this.relogio.hoje(), VERSAO_DADOS);

  /** Começa com o perfil salvo (ou o padrão) quando os dados carregam; depois é editado livremente. */
  protected readonly modelo = linkedSignal({
    source: () => this.dados.carregado() && !!this.dados.perfil(),
    computation: () => untracked(() => {
      const base = this.dados.perfil() ?? this.padrao;
      return Object.fromEntries(CAMPOS.map((c) => [c, base[c]])) as Pick<typeof base, (typeof CAMPOS)[number]>;
    }),
  });

  protected readonly f = form(this.modelo, (s) => {
    for (const c of ['idade', 'idadeAlvo'] as const) {
      min(s[c], 0);
      max(s[c], 120);
    }
    required(s.inicioUso);
    for (const c of ['aporteMensal', 'rendaDesejada', 'gastoMedioManual'] as const) {
      numeroValido(s[c]);
      min(s[c], 0);
    }
    for (const c of ['crescimentoAporte', 'taxaRetirada', 'pctReserva'] as const) numeroValido(s[c], 'Percentual inválido');
    min(s.taxaRetirada, 1);
    max(s.taxaRetirada, 10000);
    min(s.pctReserva, 0);
    max(s.pctReserva, 10000);
    min(s.mesesReserva, 0);
    max(s.mesesReserva, 120);
  });

  protected salvar(): void {
    void submit(this.f, async () => {
      const v = this.modelo();
      const campos = {
        ...v,
        idade: Math.trunc(v.idade),
        idadeAlvo: Math.trunc(v.idadeAlvo),
        mesesReserva: Math.trunc(v.mesesReserva),
        anoBase: Number(this.relogio.hoje().slice(0, 4)),
      };
      if (this.dados.perfil()) this.dados.atualizar('config', 'perfil', campos);
      else this.dados.definir('config', 'perfil', { ...this.padrao, ...campos });
      this.salvo.emit();
    });
  }
}
