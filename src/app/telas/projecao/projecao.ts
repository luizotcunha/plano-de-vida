import { Component, computed, inject, linkedSignal, untracked } from '@angular/core';
import { form, FormField, max, min } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { NomeCenario, patrimonioNecessario, projetar } from '../../dominio';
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
  imports: [FormField, RouterLink, MatButtonModule, MatCardModule, MatInputModule, CampoDinheiro, CampoPercentual, DinheiroPipe, PercentualPipe, GraficoLinhas],
  templateUrl: './projecao.html',
  styleUrl: './projecao.scss',
})
export class Projecao {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  private readonly snack = inject(MatSnackBar);

  protected readonly perfil = this.dados.perfil;

  /** Simulação rápida: começa com as premissas salvas; não grava até "Salvar". */
  protected readonly sim = linkedSignal<boolean, Simulacao>({
    source: this.dados.perfilPronto,
    computation: () => untracked(() => this.premissasSalvas()),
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
    const b = this.premissasSalvas();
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

  protected voltarPremissas(): void {
    this.sim.set(this.premissasSalvas());
  }

  protected salvarPremissas(): void {
    if (this.f().invalid() || !this.dados.perfil()) return;
    const s = this.sim();
    this.dados.atualizar('config', 'perfil', { ...s, idadeAlvo: Math.trunc(s.idadeAlvo) });
    this.snack.open('Premissas salvas.', undefined, { duration: 2500 });
  }

  protected percentualReal(fracao: number): string {
    return `${(fracao * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  }
}
