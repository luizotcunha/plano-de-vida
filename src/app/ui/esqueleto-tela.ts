import { Component, computed, input } from '@angular/core';

/** Esqueleto no formato da tela que vai abrir, para nada pular de lugar. */
@Component({
  selector: 'app-esqueleto-tela',
  host: { 'aria-busy': 'true', role: 'group', 'aria-label': 'Carregando' },
  template: `
    @switch (tela()) {
      @case ('painel') {
        <div class="duas" data-tela="painel">
          <div class="col"><div class="esqueleto" style="height: 140px"></div>
            <div class="bloco">
              <div class="esqueleto linha" style="width: 180px"></div>
              <div class="tres">@for (i of [1, 2, 3]; track i) { <div class="esqueleto" style="height: 56px"></div> }</div>
              @for (i of [1, 2, 3, 4, 5]; track i) { <div class="item"><span class="esqueleto linha"></span><span class="esqueleto linha valor"></span></div> }
            </div>
          </div>
          <div class="col">
            @for (n of [3, 3, 2]; track $index) {
              <div class="bloco"><div class="esqueleto linha" style="width: 120px"></div>
                @for (i of [1, 2, 3].slice(0, n); track i) { <div class="item"><span class="esqueleto linha"></span><span class="esqueleto linha valor"></span></div> }
              </div>
            }
          </div>
        </div>
      }
      @case ('extrato') {
        <div class="col" data-tela="extrato">
          <div class="esqueleto linha" style="width: 220px; height: 24px; margin: 8px 0"></div>
          <div class="tres">@for (i of [1, 2, 3]; track i) { <div class="esqueleto" style="height: 72px"></div> }</div>
          @for (i of [1, 2, 3, 4, 5, 6, 7]; track i) {
            <div class="item"><span class="esqueleto bola"></span><span class="dupla"><span class="esqueleto linha"></span><span class="esqueleto linha curta"></span></span><span class="esqueleto linha valor"></span></div>
          }
        </div>
      }
      @case ('cartoes') {
        <div class="col" data-tela="cartoes">
          <div class="duas cartao"><div class="esqueleto" style="height: 250px; border-radius: 24px"></div>
            <div class="col"><div class="esqueleto" style="height: 40px; width: 150px; border-radius: 20px"></div><div class="esqueleto" style="height: 92px"></div><div class="esqueleto" style="height: 180px"></div></div>
          </div>
          @for (i of [1, 2, 3, 4]; track i) { <div class="esqueleto" style="height: 48px"></div> }
        </div>
      }
      @default {
        <div class="col" data-tela="outra">
          <div class="esqueleto linha" style="width: 60%"></div>
          @for (i of [1, 2, 3]; track i) { <div class="bloco"><div class="esqueleto linha" style="width: 160px"></div><div class="esqueleto linha"></div><div class="esqueleto linha curta"></div></div> }
        </div>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .col { display: grid; gap: 16px; align-content: start; min-width: 0; }
    .duas { display: grid; gap: 16px; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); align-items: start; }
    .duas.cartao { grid-template-columns: minmax(0, 460px) minmax(0, 1fr); gap: 24px; }
    .tres { display: grid; gap: 8px; grid-template-columns: repeat(3, 1fr); }
    .bloco { display: grid; gap: 14px; padding: 18px 20px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
    .item { display: flex; align-items: center; gap: 12px; min-height: 30px; }
    .item > .linha:first-child, .dupla { flex: 1; }
    .dupla { display: grid; gap: 8px; }
    .linha { display: block; height: 14px; border-radius: 7px; }
    .linha.curta { width: 45%; }
    .linha.valor { width: 80px; flex: none; }
    .bola { width: 40px; height: 40px; border-radius: 50%; flex: none; }
    @media (max-width: 999px) { .duas, .duas.cartao { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class EsqueletoTela {
  readonly url = input.required<string>();
  protected readonly tela = computed(() => {
    const t = /^\/(painel|dashboard|extrato|cartoes)\b/.exec(this.url())?.[1] ?? (this.url() === '/' ? 'painel' : 'outra');
    return t === 'dashboard' ? 'painel' : t;
  });
}
