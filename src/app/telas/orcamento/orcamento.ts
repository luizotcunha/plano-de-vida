import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, linkedSignal, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { applyEach, form, FormField, min } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { map } from 'rxjs';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { repetirNosDozeMeses } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { DinheiroPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

interface LinhaOrcamento {
  categoriaId: string;
  nome: string;
  tipo: 'entrada' | 'saida';
  valores: number[];
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

@Component({
  selector: 'app-orcamento',
  imports: [FormField, MatButtonModule, MatIconModule, MatInputModule, MatTooltipModule, CampoDinheiro, DinheiroPipe],
  templateUrl: './orcamento.html',
  styleUrl: './orcamento.scss',
})
export class Orcamento {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  private readonly snack = inject(MatSnackBar);

  protected readonly meses = MESES;
  protected readonly ano = signal(Number(this.visao.hoje().slice(0, 4)));
  /** No celular, edita um mês por vez. */
  protected readonly mesCelular = signal(Number(this.visao.hoje().slice(5, 7)) - 1);
  protected readonly celular = toSignal(
    inject(BreakpointObserver).observe('(max-width: 839px)').pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  /** Recomeça quando muda o ano ou os dados carregam. */
  private readonly origem = computed(() => ({ ano: this.ano(), pronto: this.dados.carregado() }), {
    equal: (a, b) => a.ano === b.ano && a.pronto === b.pronto,
  });
  protected readonly modelo = linkedSignal({
    source: this.origem,
    computation: ({ ano }) =>
      untracked(() => {
        const valores = this.visao.orcamento(ano) ?? {};
        return {
          linhas: this.dados.categoriasAtivas().map(
            (c): LinhaOrcamento => ({
              categoriaId: c.id,
              nome: c.nome,
              tipo: c.tipo,
              valores: [...(valores[c.id] ?? repetirNosDozeMeses(0))],
            }),
          ),
        };
      }),
  });

  protected readonly f = form(this.modelo, (s) => {
    applyEach(s.linhas, (l) => {
      applyEach(l.valores, (v) => {
        numeroValido(v);
        min(v, 0);
      });
    });
  });

  protected readonly totais = computed(() => {
    const linhas = this.modelo().linhas;
    const soma = (tipo: 'entrada' | 'saida') =>
      MESES.map((_, i) => linhas.filter((l) => l.tipo === tipo).reduce((s, l) => s + (l.valores[i] || 0), 0));
    const entradas = soma('entrada');
    const saidas = soma('saida');
    return [
      { nome: 'Entradas', v: entradas },
      { nome: 'Saídas', v: saidas },
      { nome: 'Sobra prevista', v: entradas.map((e, i) => e - saidas[i]) },
    ];
  });

  protected readonly grupos = computed(() =>
    (['entrada', 'saida'] as const).map((tipo) => ({
      tipo,
      nome: tipo === 'entrada' ? 'Entradas' : 'Saídas',
      indices: this.modelo().linhas.flatMap((l, i) => (l.tipo === tipo ? [i] : [])),
    })),
  );

  protected mudarAno(delta: number): void {
    this.ano.update((a) => a + delta);
  }

  /** Repete o valor de um mês nos 12 meses da categoria. */
  protected repetir(indice: number, mes: number): void {
    this.modelo.update((m) => ({
      linhas: m.linhas.map((l, i) => (i === indice ? { ...l, valores: repetirNosDozeMeses(l.valores[mes] || 0) } : l)),
    }));
  }

  protected salvar(): void {
    if (this.f().invalid()) {
      this.snack.open('Há valores inválidos no orçamento.', 'OK', { duration: 4000 });
      return;
    }
    const valores = Object.fromEntries(this.modelo().linhas.map((l) => [l.categoriaId, l.valores.map((v) => v || 0)]));
    const ano = this.ano();
    void this.dados
      .definir('orcamentos', String(ano), { ano, valores })
      .then(() => this.snack.open(`Orçamento de ${ano} salvo.`, undefined, { duration: 2500 }));
  }
}
