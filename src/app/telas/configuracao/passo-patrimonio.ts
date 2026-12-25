import { Component, inject, linkedSignal, output, untracked } from '@angular/core';
import { applyEach, form, FormField, maxLength, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { ItemPatrimonio, TipoItemPatrimonio } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { numeroValido } from '../../ui/validacoes';

interface LinhaItem {
  id: string;
  nome: string;
  tipo: TipoItemPatrimonio;
  saldo: number;
  dataSaldo: string;
}

@Component({
  selector: 'app-passo-patrimonio',
  imports: [FormField, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule, CampoDinheiro],
  styleUrl: './estilos.scss',
  template: `
    <form (submit)="salvar(); $event.preventDefault()">
      <p class="ajuda">Reserva de emergência, investimentos, bens e dívidas, com o saldo em uma data. Dívidas com valor positivo.</p>
      @for (linha of f.linhas; track linha.id().value(); let i = $index) {
        <div class="linha">
          <mat-form-field><mat-label>Nome</mat-label><input matInput [formField]="linha.nome" /></mat-form-field>
          <mat-form-field>
            <mat-label>Tipo</mat-label>
            <mat-select [formField]="linha.tipo">
              <mat-option value="reserva">Reserva de emergência</mat-option>
              <mat-option value="investimento">Investimento (longo prazo)</mat-option>
              <mat-option value="bem">Bem</mat-option>
              <mat-option value="divida">Dívida</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field><mat-label>Saldo (R$)</mat-label><input matInput appDinheiro [formField]="linha.saldo" /></mat-form-field>
          <mat-form-field><mat-label>Data do saldo</mat-label><input matInput type="date" [formField]="linha.dataSaldo" /></mat-form-field>
          <button mat-icon-button type="button" class="remover" (click)="remover(i)" aria-label="Remover"><mat-icon>delete</mat-icon></button>
        </div>
      }
      @if (f().invalid() && f().touched()) { <p class="erro">Confira os campos destacados.</p> }
      <div class="acoes">
        <button mat-stroked-button type="button" (click)="adicionar()"><mat-icon>add</mat-icon> Item</button>
        <button mat-flat-button type="submit">Salvar e continuar</button>
      </div>
    </form>
  `,
})
export class PassoPatrimonio {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  readonly salvo = output<void>();

  protected readonly modelo = linkedSignal({
    source: () => this.dados.carregado(),
    computation: () => untracked(() => {
      const itens = this.dados.patrimonio();
      const lista: Partial<ItemPatrimonio>[] = itens.length
        ? itens
        : [
            { nome: 'Reserva de emergência', tipo: 'reserva' },
            { nome: 'Investimentos', tipo: 'investimento' },
          ];
      return { linhas: lista.map((c) => this.linha(c)) };
    }),
  });

  protected readonly f = form(this.modelo, (s) => {
    applyEach(s.linhas, (l) => {
      required(l.nome);
      maxLength(l.nome, 80);
      numeroValido(l.saldo);
      min(l.saldo, 0);
      required(l.dataSaldo);
    });
  });

  private linha(c: Partial<ItemPatrimonio>): LinhaItem {
    return {
      id: c.id ?? this.dados.novoId('patrimonio'),
      nome: c.nome ?? '',
      tipo: c.tipo ?? 'bem',
      saldo: c.saldo ?? 0,
      dataSaldo: c.dataSaldo ?? this.relogio.hoje(),
    };
  }

  protected adicionar(): void {
    const novo = this.linha({});
    this.modelo.update((m) => ({ linhas: [...m.linhas, novo] }));
  }

  protected remover(i: number): void {
    this.modelo.update((m) => ({ linhas: m.linhas.filter((_, j) => j !== i) }));
  }

  protected salvar(): void {
    void submit(this.f, async () => {
      this.dados.salvarLista(
        'patrimonio',
        this.modelo().linhas.map((v) => ({
          id: v.id,
          dados: { nome: v.nome.trim(), tipo: v.tipo, saldo: v.saldo, dataSaldo: v.dataSaldo },
        })),
      );
      this.salvo.emit();
    });
  }
}
