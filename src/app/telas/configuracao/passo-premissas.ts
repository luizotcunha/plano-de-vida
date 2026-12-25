import { Component, computed, inject, input, linkedSignal, output, untracked } from '@angular/core';
import { applyEach, form, FormField, max, min, maxLength, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Dados } from '../../dados/dados';
import { CENARIOS_EXEMPLO, ClasseInvestimento, NomeCenario } from '../../dominio';
import { CampoPercentual } from '../../ui/campos';
import { PercentualPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

@Component({
  selector: 'app-passo-premissas',
  imports: [FormField, MatInputModule, MatButtonModule, MatIconModule, CampoPercentual, PercentualPipe],
  styleUrl: './estilos.scss',
  template: `
    <form (submit)="salvar(); $event.preventDefault()">
      <p class="aviso">Os rendimentos, a inflação e a divisão entre classes são hipóteses de exemplo, não recomendação de investimento.</p>
      <h3>Cenários</h3>
      @for (c of nomesCenarios; track c.chave) {
        <div class="linha">
          <strong style="align-self:center">{{ c.rotulo }}</strong>
          <mat-form-field><mat-label>Inflação anual (%)</mat-label><input matInput appPercentual [formField]="f.cenarios[c.chave].inflacao" /></mat-form-field>
          <mat-form-field><mat-label>Ajuste no rendimento (pontos %)</mat-label><input matInput appPercentual [formField]="f.cenarios[c.chave].ajuste" /></mat-form-field>
        </div>
      }
      <h3>Classes de investimento (longo prazo)</h3>
      @for (classe of f.classes; track $index; let i = $index) {
        <div class="linha">
          <mat-form-field><mat-label>Nome</mat-label><input matInput [formField]="classe.nome" /></mat-form-field>
          <mat-form-field><mat-label>Parte do longo prazo (%)</mat-label><input matInput appPercentual [formField]="classe.percentual" /></mat-form-field>
          <mat-form-field><mat-label>Rendimento anual (%)</mat-label><input matInput appPercentual [formField]="classe.rendimento" /></mat-form-field>
          <button mat-icon-button type="button" class="remover" (click)="remover(i)" [disabled]="f.classes.length === 1" aria-label="Remover classe"><mat-icon>delete</mat-icon></button>
        </div>
      }
      <p [class.erro]="soma() !== 10000">Soma das partes: {{ soma() | percentual }} (deve ser 100%)</p>
      @if (f().invalid() && f().touched()) { <p class="erro">Confira os campos destacados.</p> }
      <div class="acoes">
        <button mat-stroked-button type="button" (click)="adicionar()"><mat-icon>add</mat-icon> Classe</button>
        <button mat-flat-button type="submit" [disabled]="soma() !== 10000">{{ rotuloSalvar() }}</button>
      </div>
    </form>
  `,
})
export class PassoPremissas {
  private readonly dados = inject(Dados);
  readonly salvo = output<void>();
  readonly rotuloSalvar = input('Salvar e continuar');

  protected readonly nomesCenarios: { chave: NomeCenario; rotulo: string }[] = [
    { chave: 'pessimista', rotulo: 'Pessimista' },
    { chave: 'base', rotulo: 'Base' },
    { chave: 'otimista', rotulo: 'Otimista' },
  ];

  protected readonly modelo = linkedSignal({
    source: this.dados.perfilPronto,
    computation: () => untracked(() => {
      const p = this.dados.perfil();
      return {
        cenarios: structuredClone(p?.cenarios ?? CENARIOS_EXEMPLO),
        classes: structuredClone(p?.classes ?? [{ nome: 'Carteira', percentual: 10000, rendimento: 900 }]) as ClasseInvestimento[],
      };
    }),
  });

  protected readonly f = form(this.modelo, (s) => {
    for (const c of ['pessimista', 'base', 'otimista'] as const) {
      numeroValido(s.cenarios[c].inflacao, 'Percentual inválido');
      numeroValido(s.cenarios[c].ajuste, 'Percentual inválido');
    }
    applyEach(s.classes, (classe) => {
      required(classe.nome);
      maxLength(classe.nome, 80);
      numeroValido(classe.percentual, 'Percentual inválido');
      min(classe.percentual, 0);
      max(classe.percentual, 10000);
      numeroValido(classe.rendimento, 'Percentual inválido');
    });
  });

  protected readonly soma = computed(() => this.modelo().classes.reduce((s, c) => s + (c.percentual || 0), 0));

  protected adicionar(): void {
    this.modelo.update((m) => ({ ...m, classes: [...m.classes, { nome: '', percentual: 0, rendimento: 900 }] }));
  }

  protected remover(i: number): void {
    this.modelo.update((m) => ({ ...m, classes: m.classes.filter((_, j) => j !== i) }));
  }

  protected salvar(): void {
    void submit(this.f, async () => {
      if (this.soma() !== 10000 || !this.dados.perfil()) return;
      const v = this.modelo();
      this.dados.atualizar('config', 'perfil', { cenarios: v.cenarios, classes: v.classes });
      this.salvo.emit();
    });
  }
}
