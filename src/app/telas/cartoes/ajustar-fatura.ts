import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { CampoDinheiro } from '../../ui/campos';
import { DinheiroPipe, MesPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

export interface DadosAjusteFatura {
  nome: string;
  fatura: string;
  total: number;
}

/** Informa o total que o banco mostra; a diferença vira um item "Ajuste da fatura". */
@Component({
  selector: 'app-ajustar-fatura',
  imports: [FormField, MatDialogModule, MatButtonModule, MatInputModule, CampoDinheiro, DinheiroPipe, MesPipe],
  template: `
    <h2 mat-dialog-title>Ajustar fatura {{ d.fatura | mes }}</h2>
    <form (submit)="confirmar(); $event.preventDefault()">
      <mat-dialog-content>
        <p>{{ d.nome }} · total no app <strong>{{ d.total | dinheiro }}</strong></p>
        <mat-form-field style="width: 100%">
          <mat-label>Valor certo da fatura (R$)</mat-label>
          <input matInput appDinheiro [permitirNegativo]="true" [formField]="f.total" />
        </mat-form-field>
        @if (diferenca() !== 0) {
          <p>Diferença: <strong>{{ diferenca() | dinheiro }}</strong>. Entra na fatura como "Ajuste da fatura", sem categoria, e conta nas despesas.</p>
        }
        <p class="ajuda">Para corrigir uma compra só, toque nela na lista da fatura.</p>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="diferenca() === 0 || f().invalid()">Salvar</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `.ajuda { color: var(--mat-sys-on-surface-variant); font: var(--mat-sys-body-small); }`,
})
export class AjustarFatura {
  protected readonly d = inject<DadosAjusteFatura>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AjustarFatura, number>);
  private readonly modelo = signal({ total: this.d.total });
  protected readonly f = form(this.modelo, (s) => numeroValido(s.total));
  protected readonly diferenca = computed(() => {
    const v = this.modelo().total;
    return Number.isNaN(v) ? 0 : v - this.d.total;
  });

  protected confirmar(): void {
    void submit(this.f, async () => this.ref.close(this.modelo().total));
  }
}
