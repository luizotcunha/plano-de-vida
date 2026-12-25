import { Component, computed, input } from '@angular/core';
import { arredondar } from '../dominio';

/**
 * Valor em reais com os centavos menores (R$ 7.155,00).
 * sinal: 'entrada' pinta de verde e mostra "+"; 'alerta' pinta de vermelho;
 * 'neutro' (padrão) usa a cor do texto (gastos não ficam vermelhos).
 */
@Component({
  selector: 'app-valor',
  host: { class: 'valor-dinheiro', '[class.positivo]': "sinal() === 'entrada'", '[class.negativo]': "sinal() === 'alerta'" },
  template: `<span class="moeda">{{ partes().sinal }}R$&nbsp;</span>{{ partes().inteiro }}<span class="centavos">,{{ partes().centavos }}</span>`,
  styles: `
    :host { font-variant-numeric: tabular-nums; white-space: nowrap; }
    .moeda { font-size: 0.8em; opacity: 0.85; }
    .centavos { font-size: 0.72em; }
  `,
})
export class Valor {
  readonly centavos = input.required<number>();
  readonly sinal = input<'neutro' | 'entrada' | 'alerta'>('neutro');
  /** Mostra "+" em valores positivos (ex.: entradas no extrato). */
  readonly mostrarMais = input(false);

  protected readonly partes = computed(() => {
    const v = arredondar(this.centavos());
    const abs = Math.abs(v);
    const inteiro = Math.trunc(abs / 100).toLocaleString('pt-BR');
    const centavos = String(abs % 100).padStart(2, '0');
    const sinal = v < 0 ? '−' : this.mostrarMais() && v > 0 ? '+' : '';
    return { sinal, inteiro, centavos };
  });
}
