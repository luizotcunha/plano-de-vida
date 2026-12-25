import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { map } from 'rxjs';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import {
  compraTravada,
  esteEProximos,
  filtrarExtrato,
  Lancamento,
  mesDaData,
  TipoLancamento,
  totaisExtrato,
  travados,
} from '../../dominio';
import { Dialogos } from '../../ui/dialogo';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';
import { SeletorMes } from '../../ui/seletor-mes';

@Component({
  selector: 'app-extrato',
  imports: [
    FormField,
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    MatTooltipModule,
    SeletorMes,
    DinheiroPipe,
    DataPipe,
    MesPipe,
  ],
  templateUrl: './extrato.html',
  styleUrl: './extrato.scss',
})
export class Extrato {
  private readonly dados = inject(Dados);
  private readonly router = inject(Router);
  private readonly dialogos = inject(Dialogos);
  private readonly snack = inject(MatSnackBar);

  protected readonly mes = signal(mesDaData(inject(Relogio).hoje()));
  private readonly filtro = signal({ busca: '', contaId: '', categoriaId: '', tipo: '' as TipoLancamento | '' });
  protected readonly filtros = form(this.filtro);

  protected readonly contas = this.dados.contasAtivas;
  protected readonly categorias = this.dados.categoriasAtivas;
  protected readonly nomes = this.dados.nomes;
  protected readonly celular = toSignal(
    inject(BreakpointObserver).observe('(max-width: 839px)').pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly lista = computed(() =>
    filtrarExtrato(
      this.dados.lancamentos(),
      { mes: this.mes(), ...this.filtroAtivo() },
      this.dados.nomes(),
    ),
  );
  protected readonly totais = computed(() => totaisExtrato(this.lista()));
  /** Linhas já preparadas para exibir (nada é calculado no template). */
  protected readonly linhas = computed(() => {
    const pagamentos = this.dados.pagamentosFatura();
    return this.lista().map((l) => ({
      l,
      travado: compraTravada(l, pagamentos),
      rotulo: this.rotuloTipo(l),
      detalhe: this.detalhe(l),
      valor: l.tipo === 'entrada' || l.tipo === 'ajuste' ? l.valor : -l.valor,
    }));
  });
  private readonly filtroAtivo = computed(() => {
    const f = this.filtro();
    return { busca: f.busca, contaId: f.contaId || null, categoriaId: f.categoriaId || null, tipo: f.tipo || null };
  });
  protected readonly temFiltro = computed(() => Object.values(this.filtro()).some((v) => v !== ''));

  private travado(l: Lancamento): boolean {
    return compraTravada(l, this.dados.pagamentosFatura());
  }

  private rotuloTipo(l: Lancamento): string {
    switch (l.tipo) {
      case 'entrada':
        return 'Entrada';
      case 'saida':
        return l.valor < 0 ? 'Estorno' : 'Saída';
      case 'aporte':
        return 'Aporte';
      case 'transferencia':
        return 'Transferência';
      case 'ajuste':
        return 'Ajuste de saldo';
    }
  }

  private detalhe(l: Lancamento): string {
    const n = this.nomes();
    if (l.tipo === 'transferencia') return `${n.get(l.contaId) ?? '?'} → ${n.get(l.contaDestinoId ?? '') ?? '?'}`;
    if (l.tipo === 'ajuste') return `${n.get(l.contaId) ?? '?'} · conferência com o banco`;
    if (l.tipo === 'aporte') {
      const destino = l.destinoAporte === 'meta' ? `Meta: ${n.get(l.metaId ?? '') ?? '?'}` : l.destinoAporte === 'reserva' ? 'Reserva' : 'Longo prazo';
      return `${n.get(l.contaId) ?? '?'} · ${destino}`;
    }
    return `${n.get(l.categoriaId ?? '') ?? 'Sem categoria'} · ${n.get(l.contaId) ?? '?'}`;
  }

  protected limparFiltros(): void {
    this.filtro.set({ busca: '', contaId: '', categoriaId: '', tipo: '' });
  }

  protected editar(l: Lancamento): void {
    void this.router.navigate(['/lancar', l.id]);
  }

  protected duplicar(l: Lancamento): void {
    void this.router.navigate(['/lancar'], { queryParams: { duplicar: l.id } });
  }

  protected async excluir(l: Lancamento): Promise<void> {
    if (this.travado(l)) {
      this.snack.open('Compra de fatura paga: desfaça o pagamento antes de excluir.', 'OK', { duration: 5000 });
      return;
    }
    let alvo: Lancamento[] = [l];
    if (l.grupoId) {
      const proximos = esteEProximos(l, this.dados.lancamentos());
      const escolha = await this.dialogos.escolher(
        'Excluir lançamento',
        `Este lançamento faz parte de um grupo (${l.totalParcelas ? 'parcelas' : 'repetição'}).`,
        [
          { valor: 'este', rotulo: 'Só este' },
          { valor: 'proximos', rotulo: `Este e os próximos (${proximos.length})`, perigo: true },
        ],
      );
      if (!escolha) return;
      if (escolha === 'proximos') alvo = proximos;
    } else if (!(await this.dialogos.confirmar('Excluir lançamento', 'O lançamento vai para a lixeira por 30 dias.', 'Excluir', true))) {
      return;
    }
    const bloqueados = travados(alvo, this.dados.pagamentosFatura());
    if (bloqueados.length) {
      alvo = alvo.filter((x) => !bloqueados.includes(x));
      this.snack.open(`${bloqueados.length} parcela(s) de fatura paga não foram excluídas.`, 'OK', { duration: 5000 });
    }
    const ids = alvo.map((x) => x.id);
    this.dados.lote(ids.map((id) => ({ tipo: 'excluir' as const, colecao: 'lancamentos' as const, id })));
    this.snack
      .open(ids.length > 1 ? `${ids.length} lançamentos na lixeira.` : 'Lançamento na lixeira.', 'Desfazer', { duration: 5000 })
      .onAction()
      .subscribe(() => this.dados.lote(ids.map((id) => ({ tipo: 'restaurar' as const, colecao: 'lancamentos' as const, id }))));
  }
}
