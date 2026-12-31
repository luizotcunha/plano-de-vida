import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Dados } from '../../dados/dados';
import { MeusNumeros } from '../../dados/meus-numeros';
import { Visao } from '../../dados/visao';
import { AJUSTE_ENTRADAS, comCompra, comCorte, formatarDinheiroEdicao, independenciaFinanceira, lerDinheiro, rendimentoNominal, rendimentoReal, saldoComGastos } from '../../dominio';
import { IconeCategoria } from '../../ui/categoria-visual';
import { DinheiroPipe, MesPipe } from '../../ui/formatos';
import { GraficoLinhas } from '../../ui/grafico-linhas';
import { Info } from '../../ui/info';
import { Valor } from '../../ui/valor';
import { textoTempo } from '../calculadoras/tempo';

/** "Meus números": as contas das calculadoras feitas com os gastos reais da pessoa. */
@Component({
  selector: 'app-meus-numeros',
  imports: [RouterLink, MatButtonModule, MatChipsModule, MatIconModule, IconeCategoria, DinheiroPipe, MesPipe, GraficoLinhas, Info, Valor],
  templateUrl: './meus-numeros.html',
  styleUrls: ['../painel/blocos.scss', './meus-numeros.scss'],
})
export class TelaMeusNumeros {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  protected readonly numeros = inject(MeusNumeros);
  protected readonly entradas = AJUSTE_ENTRADAS;
  protected readonly cortes = [0, 10, 20, 30];
  protected readonly corte = signal(0);
  protected readonly valorCompra = signal(0);
  protected readonly parcelas = signal(1);

  protected readonly base = this.numeros.tipico;
  /** Com o corte simulado. */
  protected readonly t = computed(() => {
    const b = this.base();
    return b && comCorte(b, this.corte());
  });
  /** % a menos no dia a dia para empatar (null se nem cortando tudo). */
  protected readonly corteNecessario = computed(() => {
    const b = this.t();
    if (!b || b.sobra >= 0 || b.diaADia <= 0) return null;
    const pct = Math.ceil((-b.sobra / b.diaADia) * 100);
    return pct <= 100 ? pct : null;
  });

  private readonly previstos = computed(() => this.visao.previsao().meses);
  private readonly saldos = computed(() => {
    const t = this.t();
    return t ? saldoComGastos(this.previstos(), t, this.visao.hoje()) : [];
  });
  protected readonly grafico = computed(() => ({
    meses: this.previstos().map((m) => new MesPipe().transform(m.mes)),
    series: [
      { nome: 'Só o marcado', cor: 1 as const, valores: this.previstos().map((m) => m.saldoFim) },
      { nome: 'Com seus gastos', cor: 2 as const, valores: this.saldos() },
    ],
  }));
  private mesNegativo(saldos: readonly number[]): string | null {
    const i = saldos.findIndex((s) => s < 0);
    return i < 0 ? null : this.previstos()[i].mes;
  }
  protected readonly primeiroNegativo = computed(() => this.mesNegativo(this.saldos()));

  protected readonly compra = computed(() => {
    const valor = this.valorCompra();
    if (!(valor > 0)) return null;
    const saldos = comCompra(this.saldos(), valor, this.parcelas());
    return { menor: Math.min(...saldos), negativo: this.mesNegativo(saldos), jaFaltava: this.primeiroNegativo(), parcela: Math.round(valor / this.parcelas()) };
  });

  protected readonly o = computed(() => {
    const t = this.t();
    const p = this.dados.perfil();
    const mesesReserva = p?.mesesReserva ?? 6;
    const gasto = t?.gasto ?? 0;
    const sobra = Math.max(0, t?.sobra ?? 0);
    const reserva = gasto * mesesReserva;
    const falta = Math.max(0, reserva - this.visao.reserva());
    const real = p ? Math.round(rendimentoReal(rendimentoNominal(p.classes, p.cenarios.base.ajuste), p.cenarios.base.inflacao) * 10000) : 400;
    const i = independenciaFinanceira({ rendaMensal: gasto, taxaRetirada: p?.taxaRetirada ?? 400, patrimonioAtual: this.visao.reserva() + this.visao.investimentos(), aporteMensal: sobra, rendimentoRealAnual: real });
    const semSobra = 'sem sobra no mês, não há como juntar';
    return {
      mesesReserva,
      reserva,
      prazoReserva: !falta ? 'já alcançada' : sobra ? `em ${textoTempo(Math.ceil(falta / sobra))}, guardando toda a sobra` : semSobra,
      independencia: i.patrimonioNecessario,
      prazoRenda: sobra ? (Number.isFinite(i.meses) ? `em ${textoTempo(i.meses)}, investindo toda a sobra` : 'a sobra atual não chega lá') : semSobra,
    };
  });

  protected edicao(v: number): string {
    return formatarDinheiroEdicao(v);
  }
  protected ultimos(valores: readonly number[]): string {
    return valores.slice(-3).map((v) => Math.round(v / 100).toLocaleString('pt-BR')).join(' → ');
  }
  protected editar(chave: string, e: Event): void {
    const campo = e.target as HTMLInputElement;
    const v = lerDinheiro(campo.value);
    if (v !== null && v >= 0) this.numeros.ajustar(chave, v);
    else campo.value = formatarDinheiroEdicao(chave === AJUSTE_ENTRADAS ? this.base()!.entradas : this.base()!.linhas.find((l) => l.categoriaId === chave)!.valor);
  }
  protected mudarCompra(e: Event): void {
    this.valorCompra.set(Math.max(0, lerDinheiro((e.target as HTMLInputElement).value) ?? 0));
  }
  protected mudarParcelas(e: Event): void {
    this.parcelas.set(Math.min(48, Math.max(1, Math.trunc(Number((e.target as HTMLInputElement).value)) || 1)));
  }
}
