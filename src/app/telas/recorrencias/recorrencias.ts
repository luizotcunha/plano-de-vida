import { Component, computed, inject, linkedSignal, untracked } from '@angular/core';
import { applyEach, form, FormField, max, maxLength, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { detectarRecorrentes, mesDaData, Recorrencia, somarMeses, SugestaoRecorrencia, totalMensalRecorrencias } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { DinheiroPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

interface Linha {
  id: string;
  descricao: string;
  tipo: 'entrada' | 'saida' | 'aporte';
  valor: number;
  contaId: string;
  categoriaId: string;
  destinoAporte: 'reserva' | 'longoPrazo' | 'meta' | '';
  dia: number;
  inicio: string;
  fim: string;
  ativa: boolean;
}

@Component({
  selector: 'app-recorrencias',
  imports: [FormField, MatButtonModule, MatCheckboxModule, MatIconModule, MatInputModule, MatSelectModule, CampoDinheiro, DinheiroPipe],
  templateUrl: './recorrencias.html',
  styleUrl: '../configuracao/estilos.scss',
})
export class Recorrencias {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly snack = inject(MatSnackBar);
  private readonly mesAtual = mesDaData(this.relogio.hoje());

  protected readonly contas = this.dados.contasAtivas;
  protected readonly categorias = this.dados.categoriasAtivas;

  protected readonly modelo = linkedSignal({
    source: this.dados.carregado,
    computation: () => untracked(() => ({ linhas: this.dados.recorrencias().map((r) => this.linha(r)) })),
  });

  protected readonly f = form(this.modelo, (s) => {
    applyEach(s.linhas, (l) => {
      required(l.descricao);
      maxLength(l.descricao, 80);
      numeroValido(l.valor);
      min(l.valor, 1, { message: 'Informe o valor' });
      required(l.contaId);
      min(l.dia, 1);
      max(l.dia, 31);
      required(l.inicio);
    });
  });

  protected readonly totais = computed(() => {
    const t = totalMensalRecorrencias(this.dados.recorrencias(), this.mesAtual);
    return { ...t, anualSaidas: t.saida * 12 };
  });

  protected readonly sugestoes = computed(() =>
    detectarRecorrentes(this.dados.lancamentos(), this.dados.recorrencias(), this.relogio.hoje()),
  );
  protected readonly nomes = this.dados.nomes;

  private linha(r: Partial<Recorrencia>): Linha {
    return {
      id: r.id ?? this.dados.novoId('recorrencias'),
      descricao: r.descricao ?? '',
      tipo: r.tipo ?? 'saida',
      valor: r.valor ?? 0,
      contaId: r.contaId ?? this.dados.contasAtivas().find((c) => c.tipo === 'conta')?.id ?? '',
      categoriaId: r.categoriaId ?? '',
      destinoAporte: r.destinoAporte ?? '',
      dia: r.dia ?? Number(this.relogio.hoje().slice(8, 10)),
      inicio: r.inicio ?? this.mesAtual,
      fim: r.fim ?? '',
      ativa: r.ativa ?? true,
    };
  }

  /** Categorias por tipo (calculado uma vez, não no template). */
  protected readonly categoriasPorTipo = computed(() => ({
    entrada: this.categorias().filter((c) => c.tipo === 'entrada'),
    saida: this.categorias().filter((c) => c.tipo === 'saida'),
    aporte: [],
  }));

  protected adicionar(): void {
    const nova = this.linha({});
    this.modelo.update((m) => ({ linhas: [...m.linhas, nova] }));
  }

  protected remover(i: number): void {
    this.modelo.update((m) => ({ linhas: m.linhas.filter((_, j) => j !== i) }));
  }

  /** Transforma uma saída repetida em conta fixa, a partir do mês seguinte ao último lançado. */
  protected criarDaSugestao(s: SugestaoRecorrencia): void {
    const nova = this.linha({
      descricao: s.descricao.replace(/\s*\d{1,2}\/\d{2,4}\s*$/, '').trim() || s.descricao,
      tipo: 'saida',
      valor: s.valor,
      contaId: s.contaId,
      categoriaId: s.categoriaId,
      dia: s.dia,
      inicio: somarMeses(s.meses[s.meses.length - 1], 1),
    });
    this.modelo.update((m) => ({ linhas: [...m.linhas, nova] }));
    this.snack.open('Adicionada à lista. Confira e clique em Salvar.', undefined, { duration: 3000 });
  }

  protected salvar(): void {
    void submit(this.f, async () => {
      const existentes = new Map(this.dados.recorrencias().map((r) => [r.id, r]));
      const linhas = this.modelo().linhas.map((v) => {
        const atual = existentes.get(v.id);
        const aporte = v.tipo === 'aporte';
        const dados: Record<string, unknown> = {
          descricao: v.descricao.trim(),
          tipo: v.tipo,
          valor: v.valor,
          contaId: v.contaId,
          categoriaId: aporte ? null : v.categoriaId || null,
          destinoAporte: aporte ? v.destinoAporte || 'longoPrazo' : null,
          metaId: aporte && v.destinoAporte === 'meta' ? (atual?.metaId ?? null) : null,
          dia: Math.trunc(v.dia),
          inicio: v.inicio,
          fim: v.fim || null,
          ativa: v.ativa,
        };
        if (!atual) dados['ultimoMesGerado'] = null;
        return { id: v.id, dados };
      });
      await this.dados.salvarLista('recorrencias', linhas);
      this.snack.open('Contas fixas salvas.', undefined, { duration: 2500 });
    });
  }
}
