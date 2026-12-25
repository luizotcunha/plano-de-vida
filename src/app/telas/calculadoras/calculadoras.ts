import { Component, computed, inject, linkedSignal, signal, untracked } from '@angular/core';
import { applyEach, form, FormField, max, min, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { desafio52Semanas, financiarOuJuntar, simularDividas } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { DataPipe, DinheiroPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

interface LinhaDivida {
  nome: string;
  saldo: number;
  jurosMensal: number;
  parcelaMinima: number;
}

@Component({
  selector: 'app-calculadoras',
  imports: [FormField, MatButtonModule, MatCardModule, MatCheckboxModule, MatIconModule, MatInputModule, MatTabsModule, CampoDinheiro, CampoPercentual, DinheiroPipe, DataPipe],
  templateUrl: './calculadoras.html',
  styleUrl: './calculadoras.scss',
})
export class Calculadoras {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly snack = inject(MatSnackBar);

  // ---------------------------------------------------- dívidas
  /** Começa com as dívidas cadastradas no patrimônio (juros a preencher). */
  protected readonly dividas = linkedSignal({
    source: this.dados.carregado,
    computation: () =>
      untracked(() => {
        const doPatrimonio = this.dados.patrimonio().filter((i) => i.tipo === 'divida');
        const linhas: LinhaDivida[] = doPatrimonio.map((i) => ({ nome: i.nome, saldo: i.saldo, jurosMensal: 0, parcelaMinima: 0 }));
        return { extra: 0, linhas: linhas.length ? linhas : [{ nome: 'Dívida 1', saldo: 0, jurosMensal: 0, parcelaMinima: 0 }] };
      }),
  });
  protected readonly fDividas = form(this.dividas, (s) => {
    numeroValido(s.extra);
    min(s.extra, 0);
    applyEach(s.linhas, (l) => {
      required(l.nome);
      numeroValido(l.saldo);
      min(l.saldo, 0);
      numeroValido(l.jurosMensal, 'Percentual inválido');
      min(l.jurosMensal, 0);
      numeroValido(l.parcelaMinima);
      min(l.parcelaMinima, 0);
    });
  });
  protected readonly resultadoDividas = computed(() => {
    if (this.fDividas().invalid()) return null;
    const { linhas, extra } = this.dividas();
    if (!linhas.some((l) => l.saldo > 0)) return null;
    const avalanche = simularDividas(linhas, extra, 'avalanche');
    const bolaDeNeve = simularDividas(linhas, extra, 'bolaDeNeve');
    return { avalanche, bolaDeNeve, lista: [avalanche, bolaDeNeve] };
  });

  protected adicionarDivida(): void {
    this.dividas.update((d) => ({ ...d, linhas: [...d.linhas, { nome: `Dívida ${d.linhas.length + 1}`, saldo: 0, jurosMensal: 0, parcelaMinima: 0 }] }));
  }
  protected removerDivida(i: number): void {
    this.dividas.update((d) => ({ ...d, linhas: d.linhas.filter((_, j) => j !== i) }));
  }

  protected tempo(meses: number): string {
    if (!Number.isFinite(meses)) return 'nunca (a parcela não cobre os juros)';
    const anos = Math.floor(meses / 12);
    const resto = meses % 12;
    return [anos ? `${anos} ano(s)` : '', resto ? `${resto} mês(es)` : ''].filter(Boolean).join(' e ') || '0 meses';
  }

  // ---------------------------------------------------- financiar x juntar
  private readonly financiamento = signal({
    valorBem: 5000000,
    entrada: 1000000,
    jurosFinanciamento: 150,
    prazoMeses: 48,
    rendimentoMensal: 80,
  });
  protected readonly fFin = form(this.financiamento, (s) => {
    for (const c of [s.valorBem, s.entrada]) {
      numeroValido(c);
      min(c, 0);
    }
    numeroValido(s.jurosFinanciamento, 'Percentual inválido');
    numeroValido(s.rendimentoMensal, 'Percentual inválido');
    min(s.prazoMeses, 1);
    max(s.prazoMeses, 480);
  });
  protected readonly resultadoFin = computed(() => {
    if (this.fFin().invalid()) return null;
    const v = this.financiamento();
    if (v.valorBem <= v.entrada) return null;
    return financiarOuJuntar({ ...v, prazoMeses: Math.trunc(v.prazoMeses) });
  });

  // ---------------------------------------------------- 52 semanas
  private readonly desafio = signal({ valorInicial: 500, incremento: 500, invertido: false, inicio: this.relogio.hoje() });
  protected readonly fDesafio = form(this.desafio, (s) => {
    numeroValido(s.valorInicial);
    min(s.valorInicial, 1);
    numeroValido(s.incremento);
    min(s.incremento, 0);
    required(s.inicio);
  });
  protected readonly resultadoDesafio = computed(() => (this.fDesafio().invalid() ? null : desafio52Semanas(this.desafio())));

  /** Cria uma meta com o total do desafio e prazo na última semana. */
  protected criarMetaDesafio(): void {
    const r = this.resultadoDesafio();
    if (!r) return;
    this.dados.criar('metas', {
      nome: 'Desafio 52 semanas',
      valorHoje: r.total,
      guardadoInicial: 0,
      prazo: r.semanas[51].data,
    });
    this.snack.open('Meta "Desafio 52 semanas" criada. Registre cada semana como aporte para a meta.', undefined, { duration: 5000 });
  }
}
