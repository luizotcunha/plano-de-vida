import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, max, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { Cartao, ResumoFatura } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { DinheiroPipe, MesPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

export interface DadosPagamento {
  cartao: Cartao;
  fatura: ResumoFatura;
}
export interface ResultadoPagamento {
  contaId: string;
  data: string;
  /** Menor que o que falta = pagamento parcial. */
  valor: number;
}

@Component({
  selector: 'app-pagar-fatura',
  imports: [FormField, MatDialogModule, MatButtonModule, MatInputModule, MatSelectModule, CampoDinheiro, DinheiroPipe, MesPipe],
  template: `
    <h2 mat-dialog-title>Pagar fatura {{ d.fatura.fatura | mes }}</h2>
    <form (submit)="confirmar(); $event.preventDefault()">
      <mat-dialog-content>
        <p>{{ d.cartao.nome }} · total <strong>{{ d.fatura.total | dinheiro }}</strong></p>
        @if (d.fatura.parcial) { <p>Já pago: {{ d.fatura.parcial | dinheiro }} · falta <strong>{{ d.fatura.restante | dinheiro }}</strong></p> }
        <p class="ajuda">O pagamento tira o dinheiro da conta, mas não é uma nova despesa: as despesas são as compras.</p>
        <mat-form-field>
          <mat-label>Valor pago (R$)</mat-label>
          <input matInput appDinheiro [formField]="f.valor" />
          @if (f.valor().invalid()) { <mat-error>Informe até {{ d.fatura.restante | dinheiro }}.</mat-error> }
        </mat-form-field>
        @if (parcial()) { <p class="aviso">Pagamento parcial: a fatura continua em aberto, faltando {{ d.fatura.restante - modelo().valor | dinheiro }}. O banco costuma cobrar juros sobre o que ficar depois do vencimento.</p> }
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
        <button mat-flat-button type="submit" [disabled]="f().invalid()">{{ parcial() ? 'Pagar uma parte' : 'Pagar' }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `mat-form-field { width: 100%; } .ajuda { color: var(--mat-sys-on-surface-variant); font: var(--mat-sys-body-small); } .aviso { background: var(--mat-sys-tertiary-container); color: var(--mat-sys-on-tertiary-container); padding: 8px 12px; border-radius: 8px; }`,
})
export class PagarFatura {
  protected readonly d = inject<DadosPagamento>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PagarFatura, ResultadoPagamento>);
  private readonly dadosSvc = inject(Dados);
  protected readonly contas = computed(() => this.dadosSvc.contasAtivas().filter((c) => c.tipo === 'conta'));
  protected readonly modelo = signal({
    valor: this.d.fatura.restante,
    contaId: this.dadosSvc.contasAtivas().find((c) => c.tipo === 'conta')?.id ?? '',
    data: inject(Relogio).hoje(),
  });
  protected readonly parcial = computed(() => this.modelo().valor > 0 && this.modelo().valor < this.d.fatura.restante);
  protected readonly f = form(this.modelo, (s) => {
    numeroValido(s.valor);
    min(s.valor, 1);
    max(s.valor, this.d.fatura.restante);
    required(s.contaId, { message: 'Escolha a conta.' });
    required(s.data, { message: 'Informe a data.' });
  });

  protected confirmar(): void {
    void submit(this.f, async () => this.ref.close(this.modelo()));
  }
}
