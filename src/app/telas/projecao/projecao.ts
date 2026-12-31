import { Component, computed, inject, linkedSignal, signal, untracked } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatCardModule } from '@angular/material/card';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { Dados } from '../../dados/dados';
import { MeusNumeros } from '../../dados/meus-numeros';
import { Visao } from '../../dados/visao';
import { aporteNecessario, NomeCenario, patrimonioNecessario, projetar } from '../../dominio';
import { CampoDinheiro, CampoPercentual } from '../../ui/campos';
import { DinheiroPipe, PercentualPipe } from '../../ui/formatos';
import { GraficoLinhas, SerieGrafico } from '../../ui/grafico-linhas';
import { numeroValido } from '../../ui/validacoes';

interface Simulacao {
  aporteMensal: number;
  crescimentoAporte: number;
  idadeAlvo: number;
  rendaDesejada: number;
  taxaRetirada: number;
}

const ROTULOS: Record<NomeCenario, string> = { pessimista: 'Pessimista', base: 'Base', otimista: 'Otimista' };
const CORES: Record<NomeCenario, 1 | 2 | 3> = { base: 1, pessimista: 2, otimista: 3 };

@Component({
  selector: 'app-projecao',
  imports: [FormField, RouterLink, MatButtonModule, MatCardModule, MatChipsModule, MatInputModule, CampoDinheiro, CampoPercentual, DinheiroPipe, PercentualPipe, GraficoLinhas],
  templateUrl: './projecao.html',
  styleUrl: './projecao.scss',
})
export class Projecao {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  private readonly snack = inject(MatSnackBar);

  protected readonly perfil = this.dados.perfil;

  protected readonly tipico = inject(MeusNumeros).tipico;
  private readonly escolha = signal<'gastos' | 'premissas'>('gastos');
  /** De onde vêm aporte e renda: dos gastos reais (se houver) ou das premissas salvas. */
  protected readonly modo = computed(() => (this.tipico() ? this.escolha() : 'premissas'));

  private readonly valoresDoModo = computed<Simulacao>(() => {
    const p = this.premissasSalvas();
    const t = this.tipico();
    return this.modo() === 'gastos' && t ? { ...p, aporteMensal: Math.max(0, t.sobra), rendaDesejada: t.gasto } : p;
  }, { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });

  /** Simulação rápida: não grava até "Salvar". */
  protected readonly sim = linkedSignal<unknown, Simulacao>({
    source: () => [this.dados.perfilPronto(), this.valoresDoModo()],
    computation: () => untracked(() => ({ ...this.valoresDoModo() })),
  });
  protected readonly f = form(this.sim, (s) => {
    numeroValido(s.aporteMensal);
    min(s.aporteMensal, 0);
    numeroValido(s.crescimentoAporte, 'Percentual inválido');
    numeroValido(s.rendaDesejada);
    min(s.rendaDesejada, 0);
    numeroValido(s.taxaRetirada, 'Percentual inválido');
    min(s.taxaRetirada, 1);
    max(s.taxaRetirada, 10000);
    min(s.idadeAlvo, 1);
    max(s.idadeAlvo, 120);
  });

  private premissasSalvas(): Simulacao {
    const p = this.dados.perfil();
    return {
      aporteMensal: p?.aporteMensal ?? 0,
      crescimentoAporte: p?.crescimentoAporte ?? 0,
      idadeAlvo: p?.idadeAlvo ?? 60,
      rendaDesejada: p?.rendaDesejada ?? 0,
      taxaRetirada: p?.taxaRetirada ?? 400,
    };
  }

  protected readonly alterada = computed(() => {
    const a = this.sim();
    const b = this.valoresDoModo();
    return (Object.keys(b) as (keyof Simulacao)[]).some((k) => a[k] !== b[k]);
  });

  protected readonly resultado = computed(() => {
    const base = this.visao.parametrosProjecao();
    const p = this.dados.perfil();
    if (!base || !p || this.f().invalid()) return null;
    const s = this.sim();
    const params = { ...base, ...s, idadeAlvo: Math.trunc(s.idadeAlvo) };
    const r = projetar(params, p.cenarios);
    const necessario = patrimonioNecessario(params.rendaDesejada, params.taxaRetirada);
    const ordem: NomeCenario[] = ['pessimista', 'base', 'otimista'];
    return {
      necessario,
      idadeAlvo: params.idadeAlvo,
      rotulos: r.base.anos.map((a) => a.idade),
      series: ordem.map((c): SerieGrafico => ({ nome: ROTULOS[c], cor: CORES[c], valores: r[c].anos.map((a) => a.saldo) })),
      cenarios: ordem.map((c) => ({
        nome: ROTULOS[c],
        cor: CORES[c],
        inflacao: p.cenarios[c].inflacao,
        real: r[c].real,
        naIdadeAlvo: r[c].naIdadeAlvo,
        renda: r[c].rendaPossivel,
        proporcao: necessario > 0 ? r[c].naIdadeAlvo / necessario : 0,
      })),
      saldoInicial: Math.max(0, params.reserva + params.investimentos - params.guardadoMetas),
    };
  });

  protected escolher(modo: 'gastos' | 'premissas' | undefined): void {
    if (modo) this.escolha.set(modo);
  }

  /** Aporte por mês para chegar ao necessário na idade alvo, no cenário base. */
  protected readonly aporteParaChegar = computed(() => {
    const r = this.resultado();
    const p = this.dados.perfil();
    const meses = r && p ? (r.idadeAlvo - p.idade) * 12 : 0;
    if (!r || meses <= 0) return null;
    return aporteNecessario({ objetivo: Math.round(r.necessario), inicial: Math.round(r.saldoInicial), rendimentoAnual: Math.round(r.cenarios[1].real * 10000), meses });
  });

  protected voltarPremissas(): void {
    this.sim.set({ ...this.valoresDoModo() });
  }

  protected salvarPremissas(): void {
    if (this.f().invalid() || !this.dados.perfil()) return;
    const s = this.sim();
    this.dados.atualizar('config', 'perfil', { ...s, idadeAlvo: Math.trunc(s.idadeAlvo) });
    this.escolha.set('premissas');
    this.snack.open('Premissas salvas.', undefined, { duration: 2500 });
  }

  protected percentualReal(fracao: number): string {
    return `${(fracao * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  }
}
