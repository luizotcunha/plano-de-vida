import { Component, inject, input, linkedSignal, output, untracked } from '@angular/core';
import { applyEach, form, FormField, maxLength, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Dados } from '../../dados/dados';
import { CampoDinheiro } from '../../ui/campos';
import { numeroValido } from '../../ui/validacoes';

interface LinhaMeta {
  id: string;
  nome: string;
  valorHoje: number;
  guardadoInicial: number;
  prazo: string;
}

@Component({
  selector: 'app-passo-metas',
  imports: [FormField, MatInputModule, MatButtonModule, MatIconModule, CampoDinheiro],
  styleUrl: './estilos.scss',
  template: `
    <form (submit)="salvar(); $event.preventDefault()">
      <p class="ajuda">Objetivos com prazo (viagem, carro, entrada de imóvel...). O valor é em valores de hoje; o app corrige pela inflação.</p>
      @for (linha of f.linhas; track $index; let i = $index) {
        <div class="linha">
          <mat-form-field><mat-label>Nome</mat-label><input matInput [formField]="linha.nome" /></mat-form-field>
          <mat-form-field><mat-label>Valor hoje (R$)</mat-label><input matInput appDinheiro [formField]="linha.valorHoje" /></mat-form-field>
          <mat-form-field><mat-label>Já guardado (R$)</mat-label><input matInput appDinheiro [formField]="linha.guardadoInicial" /></mat-form-field>
          <mat-form-field><mat-label>Prazo</mat-label><input matInput type="date" [formField]="linha.prazo" /></mat-form-field>
          <button mat-icon-button type="button" class="remover" (click)="remover(i)" aria-label="Remover"><mat-icon>delete</mat-icon></button>
        </div>
      } @empty {
        <p class="ajuda">Nenhuma meta. Você pode adicionar depois.</p>
      }
      @if (f().invalid() && f().touched()) { <p class="erro">Confira os campos destacados.</p> }
      <div class="acoes">
        <button mat-stroked-button type="button" (click)="adicionar()"><mat-icon>add</mat-icon> Meta</button>
        <button mat-flat-button type="submit">{{ rotuloSalvar() }}</button>
      </div>
    </form>
  `,
})
export class PassoMetas {
  private readonly dados = inject(Dados);
  readonly salvo = output<void>();
  readonly rotuloSalvar = input('Salvar e continuar');

  protected readonly modelo = linkedSignal({
    source: this.dados.carregado,
    computation: () => untracked(() => ({
      linhas: this.dados.metas().map(
        (m): LinhaMeta => ({ id: m.id, nome: m.nome, valorHoje: m.valorHoje, guardadoInicial: m.guardadoInicial, prazo: m.prazo }),
      ),
    })),
  });

  protected readonly f = form(this.modelo, (s) => {
    applyEach(s.linhas, (l) => {
      required(l.nome);
      maxLength(l.nome, 80);
      numeroValido(l.valorHoje);
      min(l.valorHoje, 1, { message: 'Informe o valor da meta' });
      numeroValido(l.guardadoInicial);
      min(l.guardadoInicial, 0);
      required(l.prazo);
    });
  });

  protected adicionar(): void {
    const nova: LinhaMeta = { id: this.dados.novoId('metas'), nome: '', valorHoje: 0, guardadoInicial: 0, prazo: '' };
    this.modelo.update((m) => ({ linhas: [...m.linhas, nova] }));
  }

  protected remover(i: number): void {
    this.modelo.update((m) => ({ linhas: m.linhas.filter((_, j) => j !== i) }));
  }

  protected salvar(): void {
    void submit(this.f, async () => {
      await this.dados.salvarLista(
        'metas',
        this.modelo().linhas.map((v) => ({
          id: v.id,
          dados: { nome: v.nome.trim(), valorHoje: v.valorHoje, guardadoInicial: v.guardadoInicial, prazo: v.prazo },
        })),
      );
      this.salvo.emit();
    });
  }
}
