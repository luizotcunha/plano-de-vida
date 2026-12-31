import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Capacitor } from '@capacitor/core';
import { Atualizacao } from '../core/atualizacao';
import { Sincronizacao } from '../core/sincronizacao';
import { Dados } from '../dados/dados';

/** Quanto a tela precisa descer para soltar e atualizar. */
const LIMIAR = 64;
const MAXIMO = 104;
/** Altura enquanto atualiza. */
const ABERTO = 56;
/** O dedo anda o dobro do que a tela desce. */
const RESISTENCIA = 0.5;
/** A animação aparece pelo menos isto. */
const MINIMO_MS = 700;
/** Sem resposta do servidor até aqui, solta a tela (a busca continua). */
const LIMITE_MS = 15_000;

/** Puxar a tela para baixo atualiza tudo (só no app do Android). Fica logo abaixo da barra do topo. */
@Component({
  selector: 'app-puxar-atualizar',
  template: `
    <svg viewBox="0 0 28 28" aria-hidden="true" [class.girando]="atualizando()" [style.opacity]="visivel()" [style.transform]="atualizando() ? null : 'rotate(' + progresso() * 270 + 'deg)'">
      <circle class="trilho" cx="14" cy="14" r="11" />
      <circle class="arco" cx="14" cy="14" r="11" pathLength="100" [attr.stroke-dasharray]="(atualizando() ? 28 : progresso() * 85) + ' 100'" />
    </svg>
    <span class="so-leitor" role="status">{{ atualizando() ? 'Atualizando' : '' }}</span>
  `,
  host: { '[style.height.px]': 'altura()', '[class.solto]': '!puxando()' },
  styles: `
    :host { position: relative; display: grid; place-items: center; overflow: hidden; }
    :host(.solto) { transition: height 0.22s ease-out; }
    svg { width: 28px; height: 28px; }
    circle { fill: none; stroke-width: 2.5; }
    .trilho { stroke: var(--mat-sys-outline-variant); }
    .arco { stroke: var(--mat-sys-primary); stroke-linecap: round; }
    .girando { animation: girar 0.8s linear infinite; }
    .so-leitor { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    @keyframes girar { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { :host(.solto) { transition: none; } .girando { animation-duration: 2.4s; } }
  `,
})
export class PuxarAtualizar {
  readonly ativo = input(true);
  private readonly dados = inject(Dados);
  private readonly sinc = inject(Sincronizacao);
  private readonly versao = inject(Atualizacao);
  private readonly snack = inject(MatSnackBar);

  protected readonly altura = signal(0);
  protected readonly puxando = signal(false);
  protected readonly atualizando = signal(false);
  protected readonly progresso = computed(() => Math.min(1, this.altura() / LIMIAR));
  protected readonly visivel = computed(() => (this.atualizando() ? 1 : this.progresso()));

  constructor() {
    if (Capacitor.getPlatform() !== 'android') return;
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const fim = new AbortController();
    inject(DestroyRef).onDestroy(() => fim.abort());
    afterNextRender(() => {
      const tela = el.closest<HTMLElement>('mat-sidenav-content');
      if (tela) this.ouvir(tela, fim.signal);
    });
  }

  private ouvir(tela: HTMLElement, signal: AbortSignal): void {
    // Sem o "esticar" do próprio Android por cima do gesto.
    tela.style.overscrollBehaviorY = 'none';
    let inicio: { x: number; y: number } | null = null;

    tela.addEventListener(
      'touchstart',
      (e) => {
        const t = e.touches[0];
        const livre = this.ativo() && !this.atualizando() && e.touches.length === 1 && tela.scrollTop <= 0 && !temGestoProprio(e.target as Element, tela);
        inicio = livre ? { x: t.clientX, y: t.clientY } : null;
        if (!livre) this.soltar(false);
      },
      { passive: true, signal },
    );
    tela.addEventListener(
      'touchmove',
      (e) => {
        if (!inicio) return;
        const dy = e.touches[0].clientY - inicio.y;
        const dx = Math.abs(e.touches[0].clientX - inicio.x);
        if (!this.puxando()) {
          if (Math.abs(dy) < 4 && dx < 4) return;
          // Rolando para o outro lado ou deslizando de lado: não é este gesto.
          if (dy <= dx) {
            inicio = null;
            return;
          }
          this.puxando.set(true);
        }
        if (e.cancelable) e.preventDefault();
        this.altura.set(Math.max(0, Math.min(MAXIMO, dy * RESISTENCIA)));
      },
      { passive: false, signal },
    );
    tela.addEventListener('touchend', () => { inicio = null; this.soltar(true); }, { signal });
    tela.addEventListener('touchcancel', () => { inicio = null; this.soltar(false); }, { signal });
  }

  private soltar(valeu: boolean): void {
    if (!this.puxando()) return;
    this.puxando.set(false);
    if (valeu && this.altura() >= LIMIAR) void this.atualizar();
    else this.altura.set(0);
  }

  private async atualizar(): Promise<void> {
    this.atualizando.set(true);
    this.altura.set(ABERTO);
    let mensagem = 'Sem internet. Mostrando o que está no aparelho.';
    const minimo = esperar(MINIMO_MS);
    if (this.sinc.online()) {
      this.versao.verificarAoPuxar();
      const r = await Promise.race([this.dados.atualizarDoServidor(), esperar(LIMITE_MS).then(() => null)]);
      mensagem = r === null ? 'O servidor está demorando. Os dados aparecem assim que chegarem.' : r ? 'Tudo atualizado.' : 'Não deu para atualizar tudo. Tente de novo.';
    }
    await minimo;
    this.atualizando.set(false);
    this.altura.set(0);
    this.snack.open(mensagem, undefined, { duration: 2000 });
  }
}

/** Controle deslizante ou lista com rolagem própria que ainda não está no topo. */
function temGestoProprio(alvo: Element, tela: Element): boolean {
  if (alvo.closest('mat-slider, input[type=range]')) return true;
  for (let e: Element | null = alvo; e && e !== tela; e = e.parentElement) if (e.scrollTop > 0) return true;
  return false;
}

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
