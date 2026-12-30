import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import {
  ajusteDaFatura,
  Cartao,
  comprasDaFatura,
  diferencasEmFaturasPagas,
  faturaPaga,
  idPagamentoFatura,
  limiteDisponivel,
  Lancamento,
  lancamentoParcial,
  pagamentosParciais,
  parcelamentosEmAndamento,
  resumoDasFaturas,
  ResumoFatura,
  totalDaFatura,
  validarPagamento,
} from '../../dominio';
import { Dialogos } from '../../ui/dialogo';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';
import { IconeCategoria } from '../../ui/categoria-visual';
import { Valor } from '../../ui/valor';
import { AjustarFatura, DadosAjusteFatura } from './ajustar-fatura';
import { DadosPagamento, PagarFatura, ResultadoPagamento } from './pagar-fatura';

const PAGAS_VISIVEIS = 6;

@Component({
  selector: 'app-cartoes',
  imports: [NgTemplateOutlet, Valor, IconeCategoria, MatButtonModule, MatExpansionModule, MatIconModule, RouterLink, DinheiroPipe, MesPipe, DataPipe],
  templateUrl: './cartoes.html',
  styleUrl: './cartoes.scss',
})
export class Cartoes {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly dialog = inject(MatDialog);
  private readonly dialogos = inject(Dialogos);
  private readonly snack = inject(MatSnackBar);

  protected readonly mostrarTodas = signal<Record<string, boolean>>({});
  protected readonly nomes = this.dados.nomes;

  protected readonly cartoes = computed(() => {
    const hoje = this.relogio.hoje();
    const lanc = this.dados.lancamentos();
    const pag = this.dados.pagamentosFatura();
    const todas = this.mostrarTodas();
    return this.dados.cartoes().map((c) => {
      const cartao = c as Cartao;
      const faturas = resumoDasFaturas(cartao, lanc, pag, hoje).map((f) => ({
        ...f,
        parciais: pagamentosParciais(cartao.id, f.fatura, lanc).sort((a, b) => a.data.localeCompare(b.data)),
        compras: comprasDaFatura(cartao.id, f.fatura, lanc).sort((a, b) => (a.data < b.data ? -1 : 1)),
      }));
      const emAberto = faturas.filter((f) => f.situacao !== 'paga');
      const pagas = faturas.filter((f) => f.situacao === 'paga').reverse();
      const atual = emAberto[0] ?? null;
      const hojeMs = Date.parse(hoje);
      const dias = (d: string) => Math.round((Date.parse(d) - hojeMs) / 86_400_000);
      const proximas = emAberto.slice(0, 6);
      const maior = Math.max(1, ...proximas.map((f) => f.restante));
      const parcelamentos = parcelamentosEmAndamento(cartao.id, lanc, pag);
      return {
        cartao,
        atual,
        limite: limiteDisponivel(cartao, lanc, pag, hoje),
        proximas: proximas.map((f) => ({ fatura: f.fatura, total: f.restante, largura: Math.max(2, Math.round((Math.max(0, f.restante) / maior) * 100)) })),
        aPagar: emAberto.reduce((soma, f) => soma + f.restante, 0),
        parcelamentos,
        restanteParcelado: parcelamentos.reduce((soma, x) => soma + x.valorRestante, 0),
        diasFechar: atual ? dias(atual.fechamento) : null,
        diasVencer: atual ? dias(atual.vencimento) : null,
        emAberto,
        pagas,
        pagasVisiveis: todas[cartao.id] ? pagas : pagas.slice(0, PAGAS_VISIVEIS),
      };
    });
  });

  protected readonly diferencas = computed(() =>
    diferencasEmFaturasPagas(this.dados.cartoes() as Cartao[], this.dados.lancamentos(), this.dados.pagamentosFatura()),
  );

  protected alternarTodas(id: string): void {
    this.mostrarTodas.update((m) => ({ ...m, [id]: !m[id] }));
  }

  /** Deixa a fatura com o total informado; a diferença vira um item de ajuste. */
  protected async ajustar(cartao: Cartao, f: ResumoFatura): Promise<void> {
    const ref = this.dialog.open<AjustarFatura, DadosAjusteFatura, number>(AjustarFatura, {
      data: { nome: cartao.nome, fatura: f.fatura, total: f.total },
      maxWidth: '480px',
      width: '100%',
    });
    const certo = await firstValueFrom(ref.afterClosed());
    if (certo === undefined) return;
    // Recalcula: outro aparelho pode ter mudado a fatura com a janela aberta.
    const lanc = this.dados.lancamentos();
    if (faturaPaga(cartao.id, f.fatura, this.dados.pagamentosFatura())) {
      this.snack.open('Esta fatura já está paga. Desfaça o pagamento para ajustar.', 'OK', { duration: 5000 });
      return;
    }
    const a = ajusteDaFatura(cartao.id, f.fatura, totalDaFatura(cartao, f.fatura, lanc), certo, lanc, this.relogio.hoje());
    if (!a) return;
    if (a.tipo === 'criar') this.dados.criar('lancamentos', { ...a.dados });
    else if (a.tipo === 'atualizar') await this.dados.atualizar('lancamentos', a.id, { valor: a.valor });
    else this.dados.excluir('lancamentos', a.id);
    this.snack.open('Valor da fatura ajustado.', undefined, { duration: 3000 });
  }

  protected async pagar(cartao: Cartao, f: ResumoFatura): Promise<void> {
    const ref = this.dialog.open<PagarFatura, DadosPagamento, ResultadoPagamento>(PagarFatura, {
      data: { cartao, fatura: f },
      maxWidth: '480px',
      width: '100%',
    });
    const r = await firstValueFrom(ref.afterClosed());
    if (!r) return;
    const validacao = validarPagamento(cartao, f.fatura, r.valor, this.dados.lancamentos(), this.dados.pagamentosFatura());
    if (!validacao.ok) {
      this.snack.open(validacao.motivo, 'OK', { duration: 5000 });
      return;
    }
    if (r.valor < f.restante) {
      this.dados.criar('lancamentos', { ...lancamentoParcial({ cartao, fatura: f.fatura, contaId: r.contaId, data: r.data, valor: r.valor }) });
      this.snack.open('Pagamento parcial registrado. A fatura continua em aberto.', undefined, { duration: 4000 });
      return;
    }
    await this.dados.definir('pagamentosFatura', idPagamentoFatura(cartao.id, f.fatura), {
      cartaoId: cartao.id,
      fatura: f.fatura,
      contaId: r.contaId,
      data: r.data,
      valor: r.valor,
    });
    this.snack.open('Fatura paga. As compras dela ficaram travadas.', undefined, { duration: 3000 });
  }

  protected async excluirParcial(l: Lancamento): Promise<void> {
    if (!(await this.dialogos.confirmar('Excluir pagamento parcial', 'O dinheiro volta para a conta e a fatura volta a dever esse valor.', 'Excluir', true))) return;
    this.dados.excluir('lancamentos', l.id);
    this.snack.open('Pagamento parcial excluído.', undefined, { duration: 3000 });
  }

  protected async desfazer(cartao: Cartao, f: ResumoFatura): Promise<void> {
    if (!f.pagamento) return;
    const ok = await this.dialogos.confirmar(
      'Desfazer pagamento',
      `O pagamento da fatura de ${cartao.nome} será desfeito: o dinheiro volta para a conta e as compras voltam a poder ser alteradas.`,
      'Desfazer',
    );
    if (!ok) return;
    this.dados.excluir('pagamentosFatura', f.pagamento.id);
    this.snack.open('Pagamento desfeito.', undefined, { duration: 3000 });
  }
}
