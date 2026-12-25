import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { normalizar } from '../dominio';

interface Visual {
  icone: string;
  cor: string;
}

/** Ícone e cor por palavras do nome da categoria (sem mudar os dados). */
const REGRAS: { palavras: string[]; visual: Visual }[] = [
  { palavras: ['salario', 'renda', 'freela', 'pro labore'], visual: { icone: 'work', cor: '#1b7f4b' } },
  { palavras: ['rendimento', 'juros', 'dividendo', 'investimento'], visual: { icone: 'savings', cor: '#1b7f4b' } },
  { palavras: ['moradia', 'aluguel', 'casa', 'condominio'], visual: { icone: 'home', cor: '#6250d6' } },
  { palavras: ['aliment', 'mercado', 'supermercado', 'restaurante', 'comida', 'padaria'], visual: { icone: 'restaurant', cor: '#eb6834' } },
  { palavras: ['transporte', 'uber', 'combustivel', 'gasolina', 'carro', 'onibus'], visual: { icone: 'directions_car', cor: '#2a78d6' } },
  { palavras: ['saude', 'farmacia', 'medic', 'plano de saude', 'academia'], visual: { icone: 'favorite', cor: '#e34948' } },
  { palavras: ['educacao', 'curso', 'escola', 'faculdade', 'livro'], visual: { icone: 'school', cor: '#0f8aa0' } },
  { palavras: ['lazer', 'viagem', 'cinema', 'diversao', 'passeio'], visual: { icone: 'celebration', cor: '#d55181' } },
  { palavras: ['compra', 'roupa', 'shopping', 'presente'], visual: { icone: 'shopping_bag', cor: '#b8860b' } },
  { palavras: ['assinatura', 'streaming', 'internet', 'telefone', 'celular'], visual: { icone: 'subscriptions', cor: '#7a5af5' } },
  { palavras: ['imposto', 'taxa', 'tarifa', 'iptu', 'ipva'], visual: { icone: 'receipt_long', cor: '#6b7280' } },
  { palavras: ['pensao', 'filho', 'filha', 'crianca'], visual: { icone: 'family_restroom', cor: '#c05621' } },
  { palavras: ['pet', 'cachorro', 'gato'], visual: { icone: 'pets', cor: '#a16207' } },
];
const PADRAO_SAIDA: Visual = { icone: 'payments', cor: '#6b7280' };
const PADRAO_ENTRADA: Visual = { icone: 'add_card', cor: '#1b7f4b' };

export function visualCategoria(nome: string | null | undefined, tipo: 'entrada' | 'saida' = 'saida'): Visual {
  const n = normalizar(nome ?? '');
  for (const r of REGRAS) if (r.palavras.some((p) => n.includes(p))) return r.visual;
  return tipo === 'entrada' ? PADRAO_ENTRADA : PADRAO_SAIDA;
}

/** Ícones dos tipos que não têm categoria. */
export const VISUAL_TIPO: Record<string, Visual> = {
  transferencia: { icone: 'swap_horiz', cor: '#6b7280' },
  aporte: { icone: 'savings', cor: '#185bbb' },
  ajuste: { icone: 'tune', cor: '#6b7280' },
  fatura: { icone: 'credit_card', cor: '#185bbb' },
};

/** Círculo com o ícone da categoria (ou do tipo). */
@Component({
  selector: 'app-icone-categoria',
  imports: [MatIconModule],
  template: `<mat-icon aria-hidden="true">{{ visual().icone }}</mat-icon>`,
  host: { '[style.--cor-cat]': 'visual().cor', class: 'icone-categoria', '[class.pequeno]': 'pequeno()' },
  styles: `
    :host {
      display: inline-grid; place-items: center; flex: none;
      width: 40px; height: 40px; border-radius: 50%;
      color: var(--cor-cat);
      background: color-mix(in srgb, var(--cor-cat) 14%, transparent);
    }
    :host(.pequeno) { width: 32px; height: 32px; }
    mat-icon { font-size: 22px; width: 22px; height: 22px; }
    :host(.pequeno) mat-icon { font-size: 18px; width: 18px; height: 18px; }
  `,
})
export class IconeCategoria {
  readonly nome = input<string | null | undefined>(null);
  readonly tipo = input<string>('saida');
  readonly pequeno = input(false);
  protected readonly visual = computed(() => {
    const t = this.tipo();
    if (VISUAL_TIPO[t]) return VISUAL_TIPO[t];
    return visualCategoria(this.nome(), t === 'entrada' ? 'entrada' : 'saida');
  });
}
