import { Component, computed, inject, linkedSignal, untracked } from '@angular/core';
import { applyEach, form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Dados } from '../../dados/dados';

interface Linha {
  id: string;
  contem: string;
  tipo: 'entrada' | 'saida';
  categoriaId: string;
}

@Component({
  selector: 'app-regras',
  imports: [FormField, MatButtonModule, MatIconModule, MatInputModule, MatSelectModule],
  styleUrl: '../configuracao/estilos.scss',
  template: `
    <h1>Regras de categoria</h1>
    <p class="ajuda">
      Quando a descrição de um lançamento (ou de um extrato importado) contém o texto, a categoria é escolhida sozinha.
      Sem regra, o app sugere pela categoria que você mais usou para a mesma descrição. Maiúsculas e acentos não importam.
    </p>
    <form (submit)="salvar(); $event.preventDefault()">
      @for (linha of f.linhas; track $index; let i = $index) {
        <div class="linha">
          <mat-form-field><mat-label>Descrição contém</mat-label><input matInput [formField]="linha.contem" placeholder="ex.: uber" /></mat-form-field>
          <mat-form-field>
            <mat-label>Tipo</mat-label>
            <mat-select [formField]="linha.tipo">
              <mat-option value="saida">Saída</mat-option>
              <mat-option value="entrada">Entrada</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Categoria</mat-label>
            <mat-select [formField]="linha.categoriaId">
              @for (c of categoriasPorTipo()[linha.tipo().value()]; track c.id) { <mat-option [value]="c.id">{{ c.nome }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <button mat-icon-button type="button" class="remover" (click)="remover(i)" aria-label="Remover"><mat-icon>delete</mat-icon></button>
        </div>
      } @empty {
        <p class="ajuda">Nenhuma regra ainda.</p>
      }
      @if (f().invalid() && f().touched()) { <p class="erro">Toda regra precisa de texto e categoria.</p> }
      <div class="acoes">
        <button mat-stroked-button type="button" (click)="adicionar()"><mat-icon>add</mat-icon> Regra</button>
        <button mat-flat-button type="submit">Salvar</button>
      </div>
    </form>
  `,
})
export class Regras {
  private readonly dados = inject(Dados);
  private readonly snack = inject(MatSnackBar);

  protected readonly modelo = linkedSignal({
    source: this.dados.carregado,
    computation: () =>
      untracked(() => ({
        linhas: this.dados.regras().map((r): Linha => ({ id: r.id, contem: r.contem, tipo: r.tipo, categoriaId: r.categoriaId })),
      })),
  });

  protected readonly f = form(this.modelo, (s) => {
    applyEach(s.linhas, (l) => {
      required(l.contem);
      maxLength(l.contem, 80);
      required(l.categoriaId);
    });
  });

  /** Categorias por tipo (calculado uma vez, não no template). */
  protected readonly categoriasPorTipo = computed(() => ({
    entrada: this.dados.categoriasAtivas().filter((c) => c.tipo === 'entrada'),
    saida: this.dados.categoriasAtivas().filter((c) => c.tipo === 'saida'),
  }));

  protected adicionar(): void {
    const nova: Linha = { id: this.dados.novoId('regras'), contem: '', tipo: 'saida', categoriaId: '' };
    this.modelo.update((m) => ({ linhas: [...m.linhas, nova] }));
  }

  protected remover(i: number): void {
    this.modelo.update((m) => ({ linhas: m.linhas.filter((_, j) => j !== i) }));
  }

  protected salvar(): void {
    void submit(this.f, async () => {
      await this.dados.salvarLista(
        'regras',
        this.modelo().linhas.map((v) => ({ id: v.id, dados: { contem: v.contem.trim(), tipo: v.tipo, categoriaId: v.categoriaId } })),
      );
      this.snack.open('Regras salvas.', undefined, { duration: 2500 });
    });
  }
}
