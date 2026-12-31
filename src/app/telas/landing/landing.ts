import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Exemplo } from '../../dados/exemplo';
import { formatarDinheiro } from '../../dominio';

const LARGURA = 480;
const ALTURA = 150;

/** Página de apresentação: só na web e só para quem não entrou (ver core/guardas). */
@Component({
  selector: 'app-landing',
  imports: [RouterLink],
  templateUrl: './landing.html',
  styleUrl: './landing.scss',
})
export class Landing {
  private readonly exemplo = inject(Exemplo);
  private readonly router = inject(Router);

  /** Em reais: é só uma demonstração, nada é guardado. */
  protected readonly tenho = signal(1800);
  protected readonly contas = signal(1050);
  protected readonly dias = signal(12);

  protected readonly livre = computed(() => this.tenho() - this.contas());
  protected readonly porDia = computed(() => Math.floor(Math.max(0, this.livre()) / this.dias()));

  /** O saldo do dia 0 ao dia do salário: cai um pouco por dia e de uma vez quando as contas vencem. */
  protected readonly linha = computed(() => {
    const [tenho, contas, livre] = [this.tenho(), this.contas(), this.livre()];
    const gasto = Math.max(0, livre);
    const topo = Math.max(tenho, contas, 1);
    const y = (v: number) => 14 + (1 - Math.max(0, v) / topo) * (ALTURA - 34);
    const venc = LARGURA * 0.45;
    const fim = LARGURA - 40;
    const antes = tenho - gasto * (venc / fim);
    return { d: `M0 ${y(tenho)} L${venc} ${y(antes)} L${venc} ${y(antes - contas)} L${fim} ${y(livre - gasto)}`, venc, fim, base: y(0), queda: (y(antes) + y(antes - contas)) / 2 };
  });
  protected readonly caixa = `0 0 ${LARGURA} ${ALTURA}`;

  protected reais(v: number): string {
    return formatarDinheiro(v * 100).replace(/,00$/, '');
  }
  protected ler(evento: Event): number {
    return Number((evento.target as HTMLInputElement).value);
  }
  protected async verExemplo(): Promise<void> {
    this.exemplo.abrir();
    await this.router.navigateByUrl('/painel');
  }
}
