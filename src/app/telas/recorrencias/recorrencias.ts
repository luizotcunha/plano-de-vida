import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { detectarRecorrentes, mesDaData, proximaOcorrencia, Recorrencia, somarMeses, SugestaoRecorrencia, totalMensalRecorrencias, valeNoMes } from '../../dominio';
import { IconeCategoria, VISUAL_TIPO } from '../../ui/categoria-visual';
import { DataPipe, DinheiroPipe } from '../../ui/formatos';
import { Valor } from '../../ui/valor';
import { DadosEditorRecorrencia, EditorRecorrencia, ResultadoEditor } from './editor-recorrencia';

type Aba = 'saida' | 'entrada' | 'aporte';

interface Item {
  r: Recorrencia;
  categoria: string | null;
  conta: string;
  quando: string;
  proxima: string | null;
  vale: boolean;
}

const NOMES: Record<Aba, { singular: string; plural: string }> = {
  saida: { singular: 'saída', plural: 'Saídas' },
  entrada: { singular: 'entrada', plural: 'Entradas' },
  aporte: { singular: 'aporte', plural: 'Aportes' },
};

/** Entradas, saídas e aportes que se repetem todo mês. */
@Component({
  selector: 'app-recorrencias',
  imports: [MatButtonModule, MatButtonToggleModule, MatIconModule, IconeCategoria, DataPipe, DinheiroPipe, Valor],
  template: `
    <p class="ajuda">Salário, aluguel, pensão, assinaturas… O lançamento de cada mês é criado sozinho na data certa, inclusive ajustando para dia útil.</p>

    <div class="resumo">
      <div class="numero"><span class="rotulo">Entradas por mês</span><strong><app-valor [centavos]="totais().entrada" sinal="entrada" /></strong></div>
      <div class="numero"><span class="rotulo">Saídas por mês</span><strong><app-valor [centavos]="totais().saida" /></strong><span class="sub">{{ totais().saida * 12 | dinheiro }} por ano</span></div>
      <div class="numero"><span class="rotulo">Sobra das fixas</span><strong><app-valor [centavos]="totais().sobra" [sinal]="totais().sobra < 0 ? 'alerta' : 'neutro'" /></strong><span class="sub">entradas − saídas − aportes</span></div>
    </div>

    <div class="barra">
      <mat-button-toggle-group [value]="aba()" (change)="aba.set($event.value)" aria-label="Tipo" [hideSingleSelectionIndicator]="true">
        @for (t of abas; track t) { <mat-button-toggle [value]="t">{{ nomes[t].plural }} ({{ contagem()[t] }})</mat-button-toggle> }
      </mat-button-toggle-group>
      <button mat-flat-button (click)="abrir(null)"><mat-icon>add</mat-icon> Nova {{ nomes[aba()].singular }}</button>
    </div>

    <ul class="lista" [attr.aria-label]="nomes[aba()].plural + ' recorrentes'">
      @for (i of itens(); track i.r.id) {
        <li>
          <button class="item" [class.pausada]="!i.r.ativa" (click)="abrir(i.r)">
            @if (i.r.tipo === 'aporte') {
              <span class="icone-aporte"><mat-icon aria-hidden="true">{{ visualAporte.icone }}</mat-icon></span>
            } @else {
              <app-icone-categoria [nome]="i.categoria" [tipo]="i.r.tipo" />
            }
            <span class="texto">
              <strong>{{ i.r.descricao }}</strong>
              <span class="sub">{{ i.quando }} · {{ i.conta }}</span>
              <span class="sub">
                @if (!i.r.ativa) { Pausada }
                @else if (i.proxima) { Próxima: {{ i.proxima | data: true }} }
                @else { Encerrada }
              </span>
            </span>
            <span class="valor"><app-valor [centavos]="i.r.valor" [sinal]="i.r.tipo === 'entrada' ? 'entrada' : 'neutro'" /></span>
          </button>
        </li>
      } @empty {
        <li class="vazio">Nenhuma {{ nomes[aba()].singular }} recorrente. Toque em "Nova {{ nomes[aba()].singular }}".</li>
      }
    </ul>

    @if (sugestoes().length && aba() === 'saida') {
      <h3>Parecem se repetir todo mês</h3>
      <ul class="sugestoes">
        @for (s of sugestoes(); track s.descricao + s.contaId) {
          <li>
            <span><strong>{{ s.descricao }}</strong> · {{ nomesConta().get(s.contaId) }} · {{ s.valor | dinheiro }} · dia {{ s.dia }} · {{ s.meses.length }} meses seguidos</span>
            <button mat-stroked-button type="button" (click)="criarDaSugestao(s)">Tornar recorrente</button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    .ajuda { color: var(--mat-sys-on-surface-variant); margin-top: 0; }
    .resumo { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin-bottom: 16px; }
    .numero { display: flex; flex-direction: column; gap: 2px; padding: 14px 16px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
    .numero strong { font: var(--mat-sys-title-large); }
    .rotulo { font: var(--mat-sys-label-large); color: var(--mat-sys-on-surface-variant); }
    .sub { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .barra { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 12px; }
    @media (max-width: 599px) { mat-button-toggle-group { width: 100%; } mat-button-toggle { flex: 1; } .barra > button { width: 100%; } }
    .lista, .sugestoes { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .item { width: 100%; display: grid; grid-template-columns: auto 1fr auto; gap: 12px; align-items: center; text-align: left;
      padding: 12px 16px; border: 0; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); color: inherit; font: inherit; cursor: pointer; }
    .item:hover { background: var(--mat-sys-surface-container); }
    .item.pausada { opacity: 0.6; }
    .texto { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .valor { font: var(--mat-sys-title-medium); white-space: nowrap; }
    .icone-aporte { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: #185bbb; background: color-mix(in srgb, #185bbb 14%, transparent); }
    .vazio { color: var(--mat-sys-on-surface-variant); padding: 16px 0; }
    h3 { font: var(--mat-sys-title-medium); margin: 24px 0 8px; }
    .sugestoes li { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; padding: 10px 16px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
  `,
})
export class Recorrencias {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly hoje = this.relogio.hoje();
  private readonly mesAtual = mesDaData(this.hoje);

  protected readonly abas: Aba[] = ['saida', 'entrada', 'aporte'];
  protected readonly nomes = NOMES;
  protected readonly visualAporte = VISUAL_TIPO['aporte'];
  protected readonly aba = signal<Aba>('saida');
  protected readonly nomesConta = this.dados.nomes;

  protected readonly totais = computed(() => {
    const t = totalMensalRecorrencias(this.dados.recorrencias(), this.mesAtual);
    return { ...t, sobra: t.entrada - t.saida - t.aporte };
  });

  protected readonly contagem = computed(() => {
    const c = { saida: 0, entrada: 0, aporte: 0 };
    for (const r of this.dados.recorrencias()) c[r.tipo]++;
    return c;
  });

  protected readonly itens = computed<Item[]>(() => {
    const nomes = this.dados.nomes();
    return this.dados
      .recorrencias()
      .filter((r) => r.tipo === this.aba())
      .map((r) => ({
        r,
        categoria: r.categoriaId ? (nomes.get(r.categoriaId) ?? null) : null,
        conta: nomes.get(r.contaId) ?? '',
        quando: `Todo dia ${r.dia}${r.diaUtil === 'anterior' ? ' · dia útil anterior' : r.diaUtil === 'proximo' ? ' · próximo dia útil' : ''}`,
        proxima: proximaOcorrencia(r, this.hoje),
        vale: valeNoMes(r, this.mesAtual),
      }))
      .sort((a, b) => Number(b.r.ativa) - Number(a.r.ativa) || (a.proxima ?? '9').localeCompare(b.proxima ?? '9') || a.r.descricao.localeCompare(b.r.descricao, 'pt-BR'));
  });

  protected readonly sugestoes = computed(() => detectarRecorrentes(this.dados.lancamentos(), this.dados.recorrencias(), this.hoje));

  protected abrir(r: Recorrencia | null, inicial?: Partial<Recorrencia>): void {
    const data: DadosEditorRecorrencia = { recorrencia: r, tipo: this.aba(), inicial };
    this.dialog
      .open<EditorRecorrencia, DadosEditorRecorrencia, ResultadoEditor>(EditorRecorrencia, { data, width: '560px', maxWidth: '95vw', autoFocus: 'first-tabbable' })
      .afterClosed()
      .subscribe((res) => {
        if (res === 'salvo') this.snack.open('Recorrente salva.', undefined, { duration: 2500 });
        if (res === 'excluido') {
          const id = r!.id;
          this.snack
            .open('Recorrente excluída.', 'Desfazer', { duration: 5000 })
            .onAction()
            .subscribe(() => this.dados.restaurarDaLixeira('recorrencias', id));
        }
      });
  }

  /** Torna recorrente uma saída repetida, a partir do mês seguinte ao último lançado. */
  protected criarDaSugestao(s: SugestaoRecorrencia): void {
    this.abrir(null, {
      descricao: s.descricao.replace(/\s*\d{1,2}\/\d{2,4}\s*$/, '').trim() || s.descricao,
      tipo: 'saida',
      valor: s.valor,
      contaId: s.contaId,
      categoriaId: s.categoriaId,
      dia: s.dia,
      inicio: somarMeses(s.meses[s.meses.length - 1], 1),
    });
  }
}
