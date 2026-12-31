import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, max, maxLength, min, required, submit, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { dataDaOcorrencia, mesDaData, Recorrencia, somarMeses } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { DataPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

export interface DadosEditorRecorrencia {
  recorrencia: Recorrencia | null;
  tipo: 'entrada' | 'saida' | 'aporte';
  /** Valores iniciais para uma nova (ex.: vindo de uma sugestão). */
  inicial?: Partial<Recorrencia>;
}

export type ResultadoEditor = 'salvo' | 'excluido' | null;

/** Criar/editar uma recorrente (entrada, saída ou aporte). */
@Component({
  selector: 'app-editor-recorrencia',
  imports: [FormField, MatButtonModule, MatButtonToggleModule, MatDialogModule, MatInputModule, MatSelectModule, MatSlideToggleModule, CampoDinheiro, DataPipe],
  template: `
    <h2 mat-dialog-title>{{ existente ? 'Editar recorrente' : 'Nova recorrente' }}</h2>
    <form mat-dialog-content (submit)="salvar($event)" id="form-recorrencia">
      <mat-button-toggle-group [value]="m().tipo" (change)="trocarTipo($event.value)" aria-label="Tipo" [hideSingleSelectionIndicator]="true">
        <mat-button-toggle value="saida">Saída</mat-button-toggle>
        <mat-button-toggle value="entrada">Entrada</mat-button-toggle>
        <mat-button-toggle value="aporte">Aporte</mat-button-toggle>
      </mat-button-toggle-group>

      <mat-form-field><mat-label>Descrição</mat-label><input matInput [formField]="f.descricao" placeholder="Ex.: Aluguel, Salário, Pensão" /></mat-form-field>
      <div class="dupla">
        <mat-form-field><mat-label>Valor (R$)</mat-label><input matInput appDinheiro [formField]="f.valor" /></mat-form-field>
        <mat-form-field>
          <mat-label>Conta</mat-label>
          <mat-select [formField]="f.contaId">
            @for (c of contasDoTipo(); track c.id) { <mat-option [value]="c.id">{{ c.nome }}{{ c.tipo === 'cartao' ? ' (cartão)' : '' }}</mat-option> }
          </mat-select>
        </mat-form-field>
      </div>
      @if (m().tipo === 'aporte') {
        <mat-form-field>
          <mat-label>Destino</mat-label>
          <mat-select [formField]="f.destinoAporte">
            <mat-option value="reserva">Reserva</mat-option>
            <mat-option value="longoPrazo">Longo prazo</mat-option>
            @if (m().destinoAporte === 'meta') { <mat-option value="meta">Meta</mat-option> }
          </mat-select>
        </mat-form-field>
      } @else {
        <mat-form-field>
          <mat-label>Categoria</mat-label>
          <mat-select [formField]="f.categoriaId">
            @for (c of categoriasDoTipo(); track c.id) { <mat-option [value]="c.id">{{ c.nome }}</mat-option> }
          </mat-select>
        </mat-form-field>
      }

      <div class="dupla">
        <mat-form-field><mat-label>Todo dia</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.dia" /></mat-form-field>
        <mat-form-field>
          <mat-label>Se cair em fim de semana ou feriado</mat-label>
          <mat-select [formField]="f.diaUtil">
            <mat-option value="">Manter o dia</mat-option>
            <mat-option value="anterior">Dia útil anterior</mat-option>
            <mat-option value="proximo">Próximo dia útil</mat-option>
          </mat-select>
        </mat-form-field>
      </div>
      @if (proximas().length) {
        <p class="previa">Próximas datas: @for (d of proximas(); track d; let ultimo = $last) { <strong>{{ d | data: true }}</strong>@if (!ultimo) {, } }</p>
      }

      <div class="dupla">
        <mat-form-field><mat-label>Começa em</mat-label><input matInput type="month" [formField]="f.inicio" /></mat-form-field>
        <mat-form-field>
          <mat-label>Termina em (opcional)</mat-label>
          <input matInput type="month" [formField]="f.fim" />
          @if (f.fim().invalid()) { <mat-error>Precisa ser depois do início.</mat-error> }
        </mat-form-field>
      </div>
      <mat-slide-toggle [formField]="f.ativa">{{ m().ativa ? 'Ativa: lança sozinho todo mês' : 'Pausada: não lança' }}</mat-slide-toggle>
      <p class="nota">Feriados nacionais (inclui Carnaval e Corpus Christi); feriados estaduais e municipais não entram. Mudanças valem para os próximos lançamentos.</p>
    </form>
    <mat-dialog-actions>
      @if (existente) { <button mat-button class="excluir" type="button" (click)="excluir()">Excluir</button> }
      <span class="espaco"></span>
      <button mat-button type="button" mat-dialog-close>Cancelar</button>
      <button mat-flat-button type="submit" form="form-recorrencia">Salvar</button>
    </mat-dialog-actions>
  `,
  styles: `
    form { display: flex; flex-direction: column; gap: 4px; padding-top: 8px !important; }
    mat-button-toggle-group { margin-bottom: 16px; align-self: flex-start; flex-shrink: 0; }
    .dupla { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
    @media (max-width: 480px) { .dupla { grid-template-columns: 1fr; } }
    mat-form-field { width: 100%; }
    .previa { margin: -8px 0 12px; font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .nota { margin: 12px 0 0; font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .excluir { color: var(--mat-sys-error); }
    .espaco { flex: 1; }
  `,
})
export class EditorRecorrencia {
  private readonly dados = inject(Dados);
  private readonly hoje = inject(Relogio).hoje();
  private readonly ref = inject<MatDialogRef<EditorRecorrencia, ResultadoEditor>>(MatDialogRef);
  private readonly entrada = inject<DadosEditorRecorrencia>(MAT_DIALOG_DATA);
  protected readonly existente = this.entrada.recorrencia;

  protected readonly m = signal(this.modeloInicial());
  protected readonly f = form(this.m, (s) => {
    required(s.descricao, { message: 'Informe a descrição' });
    maxLength(s.descricao, 80);
    numeroValido(s.valor);
    min(s.valor, 1, { message: 'Informe o valor' });
    required(s.contaId, { message: 'Escolha a conta' });
    required(s.dia);
    min(s.dia, 1);
    max(s.dia, 31);
    required(s.inicio);
    validate(s.fim, ({ value, valueOf }) => (value() && value() < valueOf(s.inicio) ? { kind: 'fimAntes', message: 'Precisa ser depois do início' } : undefined));
  });

  protected readonly contasDoTipo = computed(() =>
    this.dados.contasAtivas().filter((c) => this.m().tipo === 'saida' || c.tipo === 'conta'),
  );
  protected readonly categoriasDoTipo = computed(() => {
    const t = this.m().tipo;
    return t === 'aporte' ? [] : this.dados.categoriasAtivas().filter((c) => c.tipo === t);
  });

  /** As 3 próximas datas, já com o ajuste de dia útil. */
  protected readonly proximas = computed(() => {
    const v = this.m();
    const dia = Math.trunc(Number(v.dia));
    if (!(dia >= 1 && dia <= 31) || !v.inicio) return [];
    const r = { dia, diaUtil: v.diaUtil || null };
    const datas: string[] = [];
    let mes = mesDaData(this.hoje) < v.inicio ? v.inicio : somarMeses(mesDaData(this.hoje), -1);
    for (let i = 0; i < 15 && datas.length < 3 && (!v.fim || mes <= v.fim); i++, mes = somarMeses(mes, 1)) {
      const d = dataDaOcorrencia(r, mes);
      if (d >= this.hoje) datas.push(d);
    }
    return datas;
  });

  private modeloInicial() {
    const r: Partial<Recorrencia> = this.entrada.recorrencia ?? this.entrada.inicial ?? {};
    const tipo = r.tipo ?? this.entrada.tipo;
    return {
      tipo,
      descricao: r.descricao ?? '',
      valor: r.valor ?? 0,
      contaId: r.contaId ?? this.dados.contasAtivas().find((c) => c.tipo === 'conta')?.id ?? '',
      categoriaId: r.categoriaId ?? '',
      destinoAporte: (r.destinoAporte ?? 'longoPrazo') as string,
      dia: r.dia ?? Number(this.hoje.slice(8, 10)),
      diaUtil: (r.diaUtil ?? '') as '' | 'anterior' | 'proximo',
      inicio: r.inicio ?? mesDaData(this.hoje),
      fim: r.fim ?? '',
      ativa: r.ativa ?? true,
    };
  }

  protected trocarTipo(tipo: 'entrada' | 'saida' | 'aporte'): void {
    this.m.update((v) => {
      const conta = this.dados.contasAtivas().find((c) => c.id === v.contaId);
      return {
        ...v,
        tipo,
        categoriaId: '',
        contaId: tipo !== 'saida' && conta?.tipo === 'cartao' ? (this.dados.contasAtivas().find((c) => c.tipo === 'conta')?.id ?? '') : v.contaId,
      };
    });
  }

  protected salvar(ev: Event): void {
    ev.preventDefault();
    void submit(this.f, async () => {
      const v = this.m();
      const aporte = v.tipo === 'aporte';
      const dados: Record<string, unknown> = {
        descricao: v.descricao.trim(),
        tipo: v.tipo,
        valor: v.valor,
        contaId: v.contaId,
        categoriaId: aporte ? null : v.categoriaId || null,
        destinoAporte: aporte ? v.destinoAporte || 'longoPrazo' : null,
        metaId: aporte && v.destinoAporte === 'meta' ? (this.existente?.metaId ?? null) : null,
        dia: Math.trunc(v.dia),
        diaUtil: v.diaUtil || null,
        inicio: v.inicio,
        fim: v.fim || null,
        ativa: v.ativa,
      };
      if (this.existente) await this.dados.atualizar('recorrencias', this.existente.id, dados);
      else this.dados.criar('recorrencias', { ...dados, ultimoMesGerado: null });
      this.ref.close('salvo');
    });
  }

  protected excluir(): void {
    if (!this.existente) return;
    this.dados.excluir('recorrencias', this.existente.id);
    this.ref.close('excluido');
  }
}
