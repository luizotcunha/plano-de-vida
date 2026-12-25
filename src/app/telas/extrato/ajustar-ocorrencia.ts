import { Component, inject, signal } from '@angular/core';
import { form, FormField, maxLength, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { Dados } from '../../dados/dados';
import { Cartao, DadosOcorrencia, faturaSugerida } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { MesPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

export interface DadosAjuste {
  ocorrencia: DadosOcorrencia;
  /** Mês de competência (o da recorrência), ex.: "2027-01". */
  mes: string;
}

export type ResultadoAjuste = 'ajustado' | 'pulado' | null;

/**
 * Ajusta só a ocorrência de um mês de uma recorrente (ex.: salário veio maior).
 * Cria o lançamento daquele mês com o ID fixo da recorrência, então a geração
 * automática não o recria. A recorrente em si só muda no menu Recorrentes.
 */
@Component({
  selector: 'app-ajustar-ocorrencia',
  imports: [FormField, MatButtonModule, MatDialogModule, MatInputModule, CampoDinheiro, MesPipe],
  template: `
    <h2 mat-dialog-title>Ajustar só {{ dados.mes | mes: true }}</h2>
    <form mat-dialog-content id="form-ajuste" (submit)="salvar($event)">
      <p class="ajuda">{{ dados.ocorrencia.descricao }}: a mudança vale só para este mês. Para mudar todos os meses, use o menu Recorrentes.</p>
      <mat-form-field><mat-label>Valor (R$)</mat-label><input matInput appDinheiro [formField]="f.valor" /></mat-form-field>
      <mat-form-field><mat-label>Data</mat-label><input matInput type="date" [formField]="f.data" /></mat-form-field>
      <mat-form-field><mat-label>Descrição</mat-label><input matInput [formField]="f.descricao" /></mat-form-field>
    </form>
    <mat-dialog-actions>
      <button mat-button type="button" class="pular" (click)="pular()">Pular este mês</button>
      <span class="espaco"></span>
      <button mat-button type="button" mat-dialog-close>Cancelar</button>
      <button mat-flat-button type="submit" form="form-ajuste">Salvar só este mês</button>
    </mat-dialog-actions>
  `,
  styles: `
    form { display: flex; flex-direction: column; padding-top: 4px !important; }
    .ajuda { margin: 0 0 12px; color: var(--mat-sys-on-surface-variant); }
    .pular { color: var(--mat-sys-error); }
    .espaco { flex: 1; }
  `,
})
export class AjustarOcorrencia {
  protected readonly dados = inject<DadosAjuste>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<AjustarOcorrencia, ResultadoAjuste>>(MatDialogRef);
  private readonly bd = inject(Dados);

  private readonly m = signal({
    valor: this.dados.ocorrencia.valor,
    data: this.dados.ocorrencia.data,
    descricao: this.dados.ocorrencia.descricao ?? '',
  });
  protected readonly f = form(this.m, (s) => {
    numeroValido(s.valor);
    min(s.valor, 1, { message: 'Informe o valor' });
    required(s.data);
    required(s.descricao);
    maxLength(s.descricao, 200);
  });

  private documento(): Record<string, unknown> {
    const { id: _id, criadoEm: _c, ...base } = this.dados.ocorrencia;
    const v = this.m();
    const conta = this.bd.contas().find((c) => c.id === base.contaId);
    const fatura = conta?.tipo === 'cartao' ? faturaSugerida(conta as Cartao, v.data, this.bd.pagamentosFatura()) : null;
    return { ...base, valor: v.valor, data: v.data, descricao: v.descricao.trim(), fatura };
  }

  protected salvar(ev: Event): void {
    ev.preventDefault();
    void submit(this.f, async () => {
      this.bd.criar('lancamentos', this.documento(), this.dados.ocorrencia.id);
      this.ref.close('ajustado');
    });
  }

  /** Não lança neste mês: cria a ocorrência e manda para a lixeira (dá para restaurar). */
  protected pular(): void {
    const id = this.dados.ocorrencia.id;
    this.bd.criar('lancamentos', { ...this.documento(), valor: this.dados.ocorrencia.valor }, id);
    this.bd.excluir('lancamentos', id);
    this.ref.close('pulado');
  }
}
