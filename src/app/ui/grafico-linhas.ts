import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { formatarDinheiro } from '../dominio';

export interface SerieGrafico {
  nome: string;
  /** Slot de cor (1 a 3) da paleta validada (pessimista/base/otimista). */
  cor: 1 | 2 | 3;
  valores: number[];
}

const ALTURA = 300;
const MARGEM = { topo: 16, direita: 120, base: 32, esquerda: 72 };

/** "R$ 1,3 mi", "R$ 850 mil". Valores em centavos. */
function compacto(centavos: number): string {
  if (centavos < 0) return `−${compacto(-centavos)}`;
  const reais = centavos / 100;
  if (Math.abs(reais) >= 1_000_000) return `R$ ${(reais / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (Math.abs(reais) >= 1_000) return `R$ ${(reais / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: reais < 10_000 ? 1 : 0 })} mil`;
  return `R$ ${Math.round(reais)}`;
}

/** Escala "bonita" para o eixo Y (4 a 7 divisões), sempre com o zero. */
function divisoes(maximo: number, minimo = 0): number[] {
  if (maximo - minimo <= 0) return [0];
  const bruto = (maximo - minimo) / 5;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? bruto;
  const lista: number[] = [];
  for (let i = Math.floor(minimo / passo); i * passo <= maximo + passo * 0.001; i++) lista.push(i * passo);
  if (lista[lista.length - 1] < maximo) lista.push(lista[lista.length - 1] + passo);
  return lista;
}

/**
 * Gráfico de linhas (até 3 séries; idades ou meses no eixo X), com linha de referência
 * (patrimônio necessário), marcação da idade alvo, mira com dica
 * (mouse e teclado), legenda, rótulos diretos e tabela alternativa.
 */
@Component({
  selector: 'app-grafico-linhas',
  templateUrl: './grafico-linhas.html',
  styleUrl: './grafico-linhas.scss',
})
export class GraficoLinhas {
  readonly titulo = input.required<string>();
  /** Nome para leitores de tela, quando o título fica fora do gráfico. */
  readonly descricao = input('');
  /** Rótulos do eixo X (ex.: idades). */
  readonly rotulosX = input.required<(number | string)[]>();
  /** Título da coluna do eixo X na tabela. */
  readonly nomeX = input('Idade');
  readonly series = input.required<SerieGrafico[]>();
  readonly referencia = input<{ nome: string; valor: number } | null>(null);
  /** Valor de X a destacar (ex.: idade alvo). */
  readonly destaqueX = input<number | null>(null);
  readonly prefixoX = input('');

  private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');
  protected readonly largura = signal(720);
  protected readonly indice = signal<number | null>(null);
  protected readonly mostrarTabela = signal(false);
  protected readonly altura = ALTURA;
  protected readonly m = MARGEM;
  protected readonly dinheiro = formatarDinheiro;

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.area().nativeElement;
      const obs = new ResizeObserver(([e]) => this.largura.set(Math.max(200, Math.floor(e.contentRect.width))));
      obs.observe(el);
      destroy.onDestroy(() => obs.disconnect());
    });
  }

  protected readonly margemDireita = computed(() => (this.largura() < 520 ? 16 : MARGEM.direita));
  private readonly larguraPlot = computed(() => this.largura() - MARGEM.esquerda - this.margemDireita());
  private readonly alturaPlot = ALTURA - MARGEM.topo - MARGEM.base;

  protected readonly ticksY = computed(() => {
    const valores = this.series().flatMap((s) => s.valores);
    const ref = this.referencia()?.valor ?? 0;
    return divisoes(Math.max(ref, ...valores, 1), Math.min(0, ...valores));
  });
  private readonly minY = computed(() => this.ticksY()[0]);
  private readonly maxY = computed(() => this.ticksY()[this.ticksY().length - 1] || 1);

  protected x(i: number): number {
    const n = this.rotulosX().length;
    return MARGEM.esquerda + (n <= 1 ? 0 : (i / (n - 1)) * this.larguraPlot());
  }
  protected y(v: number): number {
    return MARGEM.topo + this.alturaPlot - ((Math.max(this.minY(), v) - this.minY()) / (this.maxY() - this.minY() || 1)) * this.alturaPlot;
  }

  protected readonly caminhos = computed(() =>
    this.series().map((s) => ({
      ...s,
      d: s.valores.map((v, i) => `${i === 0 ? 'M' : 'L'}${this.x(i).toFixed(1)},${this.y(v).toFixed(1)}`).join(' '),
      fimY: this.y(s.valores[s.valores.length - 1] ?? 0),
    })),
  );

  /** Rótulos diretos no fim das linhas, afastados para não se sobreporem. */
  protected readonly rotulosFim = computed(() => {
    const itens = this.caminhos()
      .map((c) => ({ nome: c.nome, cor: c.cor, linhaY: c.fimY, y: c.fimY }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < itens.length; i++) itens[i].y = Math.max(itens[i].y, itens[i - 1].y + 16);
    // Não deixa o último sair por baixo do gráfico.
    const sobra = Math.max(0, (itens[itens.length - 1]?.y ?? 0) - (ALTURA - MARGEM.base));
    if (sobra) for (const i of itens) i.y -= sobra;
    return itens;
  });

  protected readonly ticksX = computed(() => {
    const r = this.rotulosX();
    if (typeof r[0] === 'string') {
      const cada = Math.ceil(r.length / (this.largura() < 520 ? 4 : 8));
      return r.map((v, i) => ({ v, i })).filter(({ i }) => i % cada === 0);
    }
    const passo = this.largura() < 520 ? 10 : 5;
    return r.map((v, i) => ({ v, i })).filter(({ v }, i) => i === 0 || Number(v) % passo === 0);
  });

  protected readonly indiceDestaque = computed(() => {
    const d = this.destaqueX();
    return d == null ? -1 : this.rotulosX().indexOf(d);
  });

  protected readonly dica = computed(() => {
    const i = this.indice();
    if (i == null) return null;
    const esquerda = this.x(i);
    return {
      x: esquerda,
      alinharDireita: esquerda > this.largura() / 2,
      rotulo: `${this.prefixoX()}${this.rotulosX()[i]}`,
      linhas: [...this.series()]
        .map((s) => ({ nome: s.nome, cor: s.cor, valor: s.valores[i] ?? 0 }))
        .sort((a, b) => b.valor - a.valor),
    };
  });

  protected readonly compacto = compacto;

  protected mover(evento: PointerEvent): void {
    const svg = evento.currentTarget as SVGElement;
    const caixa = svg.getBoundingClientRect();
    const px = ((evento.clientX - caixa.left) / caixa.width) * this.largura();
    const n = this.rotulosX().length;
    const i = Math.round(((px - MARGEM.esquerda) / this.larguraPlot()) * (n - 1));
    this.indice.set(Math.min(n - 1, Math.max(0, i)));
  }

  protected teclado(evento: KeyboardEvent): void {
    const n = this.rotulosX().length;
    const atual = this.indice() ?? Math.max(0, this.indiceDestaque());
    if (evento.key === 'ArrowRight') this.indice.set(Math.min(n - 1, atual + 1));
    else if (evento.key === 'ArrowLeft') this.indice.set(Math.max(0, atual - 1));
    else if (evento.key === 'Escape') this.indice.set(null);
    else return;
    evento.preventDefault();
  }
}
