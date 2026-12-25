import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { Cartao, ResumoFatura } from '../../dominio';
import { DinheiroPipe, MesPipe } from '../../ui/formatos';

export interface DadosPagamento {
  cartao: Cartao;
  fatura: ResumoFatura;
}
export interface ResultadoPagamento {
  contaId: string;
  data: string;
}

@Component({
  selector: 'app-pagar-fatura',
  imports: [FormField, MatDialogModule, MatButtonModule, MatInputModule, MatSelectModule, DinheiroPipe, MesPipe],
  template: `
    <h2 mat-dialog-title>Pagar fatura {{ d.fatura.fatura | mes }}</h2>
    <form (submit)="confirmar(); $event.preventDefault()">
      <mat-dialog-content>
        <p>{{ d.cartao.nome }} · total <strong>{{ d.fatura.total | dinheiro }}</strong></p>
        <p class="ajuda">O valor pago é o total da fatura (pagamento parcial não é aceito nesta versão). O pagamento tira o dinheiro da conta, mas não é uma nova despesa: as despesas são as compras.</p>
        <mat-form-field>
          <mat-label>Pagar com a conta</mat-label>
          <mat-select [formField]="f.contaId">
            @for (c of contas(); track c.id) { <mat-option [value]="c.id">{{ c.nome }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Data do pagamento</mat-label>
          <input matInput type="date" [formField]="f.data" />
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="f().invalid()">Pagar</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `mat-form-field { width: 100%; } .ajuda { color: var(--mat-sys-on-surface-variant); font: var(--mat-sys-body-small); }`,
})
export class PagarFatura {
  protected readonly d = inject<DadosPagamento>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PagarFatura, ResultadoPagamento>);
  private readonly dadosSvc = inject(Dados);
  protected readonly contas = computed(() => this.dadosSvc.contasAtivas().filter((c) => c.tipo === 'conta'));
  private readonly modelo = signal({
    contaId: this.dadosSvc.contasAtivas().find((c) => c.tipo === 'conta')?.id ?? '',
    data: inject(Relogio).hoje(),
  });
  protected readonly f = form(this.modelo, (s) => {
    required(s.contaId, { message: 'Escolha a conta.' });
    required(s.data, { message: 'Informe a data.' });
  });

  protected confirmar(): void {
    void submit(this.f, async () => this.ref.close(this.modelo()));
  }
}
