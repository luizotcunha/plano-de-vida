import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { CampoDinheiro } from '../../ui/campos';
import { DinheiroPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

export interface DadosConferencia {
  nome: string;
  saldoApp: number;
}

/** Conferir o saldo da conta com o banco e criar o ajuste da diferença. */
@Component({
  selector: 'app-conferir-saldo',
  imports: [FormField, MatDialogModule, MatButtonModule, MatInputModule, CampoDinheiro, DinheiroPipe],
  template: `
    <h2 mat-dialog-title>Conferir saldo: {{ d.nome }}</h2>
    <form (submit)="confirmar(); $event.preventDefault()">
      <mat-dialog-content>
        <p>Saldo no app hoje: <strong>{{ d.saldoApp | dinheiro }}</strong></p>
        <mat-form-field style="width: 100%">
          <mat-label>Saldo que o banco mostra hoje (R$)</mat-label>
          <input matInput appDinheiro [permitirNegativo]="true" [formField]="f.saldoBanco" />
        </mat-form-field>
        @if (diferenca() !== 0) {
          <p>Diferença: <strong>{{ diferenca() | dinheiro }}</strong>. Será criado um lançamento de "Ajuste de saldo" com esse valor
            (não conta como entrada nem saída nos relatórios).</p>
          <p class="ajuda">Antes, vale procurar o lançamento esquecido no extrato do banco: o ajuste resolve o saldo, mas não diz o que foi.</p>
        } @else {
          <p>O saldo bate. Nada a ajustar.</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="diferenca() === 0 || f().invalid()">Criar ajuste</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `.ajuda { color: var(--mat-sys-on-surface-variant); font: var(--mat-sys-body-small); }`,
})
export class ConferirSaldo {
  protected readonly d = inject<DadosConferencia>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ConferirSaldo, number>);
  private readonly modelo = signal({ saldoBanco: this.d.saldoApp });
  protected readonly f = form(this.modelo, (s) => numeroValido(s.saldoBanco));
  protected readonly diferenca = computed(() => {
    const v = this.modelo().saldoBanco;
    return Number.isNaN(v) ? 0 : v - this.d.saldoApp;
  });

  protected confirmar(): void {
    void submit(this.f, async () => this.ref.close(this.modelo().saldoBanco));
  }
}
