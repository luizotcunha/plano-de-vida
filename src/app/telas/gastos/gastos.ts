import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { Relogio } from '../../core/relogio';
import { Assinaturas } from '../../dados/assinaturas';
import { Dados } from '../../dados/dados';
import { AssinaturaDetectada, custoDoCredito, gastosPorMes, maioresGastos, recorrenciaDaSugestao } from '../../dominio';
import { IconeCategoria } from '../../ui/categoria-visual';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';
import { DadosEditorRecorrencia, EditorRecorrencia, ResultadoEditor } from '../recorrencias/editor-recorrencia';

const MAIORES = 10;

/** "Para onde foi": gastos mês a mês, maiores gastos, assinaturas e custo do crédito. */
@Component({
  selector: 'app-gastos',
  imports: [RouterLink, MatButtonModule, MatChipsModule, IconeCategoria, DataPipe, DinheiroPipe, MesPipe],
  templateUrl: './gastos.html',
  styleUrl: './gastos.scss',
})
export class Gastos {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  protected readonly assinaturas = inject(Assinaturas);
  protected readonly nomes = this.dados.nomes;

  protected readonly quantos = signal(6);
  /** Mês e categoria escolhidos na tabela (filtram os maiores gastos). */
  protected readonly mes = signal<string | null>(null);
  protected readonly categoria = signal<string | null>(null);

  private readonly base = computed(() => ({
    hoje: this.relogio.hoje(),
    categorias: this.dados.categorias(),
    contas: this.dados.contas(),
    lancamentos: this.dados.lancamentos(),
    pagamentos: this.dados.pagamentosFatura(),
  }));
  protected readonly g = computed(() => gastosPorMes({ ...this.base(), quantos: this.quantos() }));
  protected readonly totalGeral = computed(() => this.g().totais.reduce((s, v) => s + v, 0));

  protected readonly maiores = computed(() => {
    const mes = this.mes();
    return maioresGastos({ ...this.base(), meses: mes ? [mes] : this.g().meses, categoriaId: this.categoria() }).slice(0, MAIORES);
  });
  protected readonly filtro = computed(() => {
    const mes = this.mes();
    const categoria = this.categoria();
    const linha = this.g().linhas.find((l) => l.categoriaId === categoria);
    return `${linha?.nome ?? 'Todas as categorias'}, ${mes ? `em ${mes.split('-').reverse().join('/')}` : 'em todo o período'}.`;
  });

  protected readonly credito = computed(() => {
    const meses = custoDoCredito({ ...this.base(), meses: this.g().meses }).filter((c) => c.encargos || c.pixNoCredito).reverse();
    const encargos = meses.reduce((s, c) => s + c.encargos, 0);
    const pix = meses.reduce((s, c) => s + c.pixNoCredito, 0);
    return { meses, encargos, pix, total: encargos + pix };
  });

  protected mudarPeriodo(n: number | undefined): void {
    if (!n) return;
    this.quantos.set(n);
    this.limpar();
  }
  protected alternarMes(m: string): void {
    this.mes.update((x) => (x === m ? null : m));
  }
  protected alternarCategoria(id: string): void {
    this.categoria.update((x) => (x === id ? null : id));
  }
  protected limpar(): void {
    this.mes.set(null);
    this.categoria.set(null);
  }

  protected cadastrar(s: AssinaturaDetectada): void {
    const data: DadosEditorRecorrencia = { recorrencia: null, tipo: 'saida', inicial: recorrenciaDaSugestao(s) };
    this.dialog
      .open<EditorRecorrencia, DadosEditorRecorrencia, ResultadoEditor>(EditorRecorrencia, { data, width: '560px', maxWidth: '95vw', autoFocus: 'first-tabbable' })
      .afterClosed()
      .subscribe((r) => {
        if (r === 'salvo') this.snack.open('Recorrente salva. Já entra na previsão.', undefined, { duration: 3000 });
      });
  }
  protected ignorar(s: AssinaturaDetectada): void {
    this.assinaturas.ignorar(s.chave);
    this.snack
      .open(`${s.descricao} não aparece mais aqui.`, 'Desfazer', { duration: 5000 })
      .onAction()
      .subscribe(() => this.assinaturas.desfazer(s.chave));
  }
}
