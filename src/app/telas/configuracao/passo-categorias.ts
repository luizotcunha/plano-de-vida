import { Component, inject, linkedSignal, output, untracked } from '@angular/core';
import { applyEach, form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Dados } from '../../dados/dados';
import { CATEGORIAS_PADRAO } from '../../dominio';

interface LinhaCategoria {
  id: string;
  nome: string;
  tipo: 'entrada' | 'saida';
  ativa: boolean;
}

@Component({
  selector: 'app-passo-categorias',
  imports: [FormField, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule, MatCheckboxModule],
  styleUrl: './estilos.scss',
  template: `
    <form (submit)="salvar(); $event.preventDefault()">
      <p class="ajuda">Categorias com lançamentos não devem ser apagadas: desmarque "Ativa" para escondê-las. O orçamento por categoria entra na Etapa 3.</p>
      @for (linha of f.linhas; track linha.id().value(); let i = $index) {
        <div class="linha">
          <mat-form-field><mat-label>Nome</mat-label><input matInput [formField]="linha.nome" /></mat-form-field>
          <mat-form-field>
            <mat-label>Tipo</mat-label>
            <mat-select [formField]="linha.tipo">
              <mat-option value="saida">Saída</mat-option>
              <mat-option value="entrada">Entrada</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-checkbox [formField]="linha.ativa">Ativa</mat-checkbox>
          <button mat-icon-button type="button" class="remover" (click)="remover(i)" aria-label="Remover"><mat-icon>delete</mat-icon></button>
        </div>
      }
      @if (f().invalid() && f().touched()) { <p class="erro">Toda categoria precisa de nome.</p> }
      <div class="acoes">
        <button mat-stroked-button type="button" (click)="adicionar()"><mat-icon>add</mat-icon> Categoria</button>
        <button mat-flat-button type="submit">Salvar e continuar</button>
      </div>
    </form>
  `,
})
export class PassoCategorias {
  private readonly dados = inject(Dados);
  readonly salvo = output<void>();

  protected readonly modelo = linkedSignal({
    source: () => this.dados.carregado(),
    computation: () => untracked(() => {
      // Categorias com ordem 999 são registros de teste (Etapa 1): ficam fora.
      const cats = this.dados.categorias().filter((c) => c.ordem < 999).sort((a, b) => a.ordem - b.ordem);
      const lista = cats.length ? cats : CATEGORIAS_PADRAO.map((c) => ({ ...c, ativa: true, id: undefined }));
      return {
        linhas: lista.map((c): LinhaCategoria => ({ id: c.id ?? this.dados.novoId('categorias'), nome: c.nome, tipo: c.tipo, ativa: c.ativa })),
      };
    }),
  });

  protected readonly f = form(this.modelo, (s) => {
    applyEach(s.linhas, (l) => {
      required(l.nome);
      maxLength(l.nome, 80);
    });
  });

  protected adicionar(): void {
    const nova: LinhaCategoria = { id: this.dados.novoId('categorias'), nome: '', tipo: 'saida', ativa: true };
    this.modelo.update((m) => ({ linhas: [...m.linhas, nova] }));
  }

  protected remover(i: number): void {
    this.modelo.update((m) => ({ linhas: m.linhas.filter((_, j) => j !== i) }));
  }

  protected salvar(): void {
    void submit(this.f, async () => {
      const linhas = this.modelo().linhas.map((v, i) => ({
        id: v.id,
        dados: { nome: v.nome.trim(), tipo: v.tipo, ativa: v.ativa, ordem: i + 1 },
      }));
      // Registros de teste não entram na lista, então não podem ser excluídos por ela.
      const teste = this.dados.categorias().filter((c) => c.ordem >= 999);
      this.dados.salvarLista('categorias', [
        ...linhas,
        ...teste.map((c) => ({ id: c.id, dados: { nome: c.nome, tipo: c.tipo, ativa: c.ativa, ordem: c.ordem } })),
      ]);
      this.salvo.emit();
    });
  }
}
