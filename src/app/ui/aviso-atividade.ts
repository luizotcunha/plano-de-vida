import { Component, input } from '@angular/core';
import { Andamento } from '../core/atividade';

/** Pílula no canto: o que está carregando agora. */
@Component({
  selector: 'app-aviso-atividade',
  template: `
    <div class="pilula" role="status">
      <span class="giro" aria-hidden="true"></span>
      <span class="texto">{{ andamento().texto }}</span>
      @if (andamento().total; as total) {
        <span class="conta">{{ andamento().feitas }} de {{ total }}</span>
        <span class="barra" aria-hidden="true"><span [style.width.%]="((andamento().feitas ?? 0) / total) * 100"></span></span>
      }
    </div>
  `,
  styles: `
    :host { position: fixed; z-index: 5; pointer-events: none; max-width: calc(100vw - 32px);
      bottom: calc(24px + env(safe-area-inset-bottom, 0px)); right: calc(24px + env(safe-area-inset-right, 0px)); }
    .pilula { position: relative; overflow: hidden; display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-radius: 999px;
      background: var(--mat-sys-inverse-surface); color: var(--mat-sys-inverse-on-surface); box-shadow: var(--mat-sys-level2);
      font: var(--mat-sys-label-large); animation: entrar 0.18s ease-out; }
    .conta { opacity: 0.8; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .giro { flex: none; width: 14px; height: 14px; box-sizing: border-box; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: girar 0.8s linear infinite; }
    .barra { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; }
    .barra span { display: block; height: 100%; background: var(--mat-sys-inverse-primary); transition: width 0.2s; }
    @keyframes girar { to { transform: rotate(360deg); } }
    @keyframes entrar { from { opacity: 0; transform: translateY(6px); } }
    @media (max-width: 839px) { :host { right: 16px; bottom: calc(100px + env(safe-area-inset-bottom, 0px)); } }
    @media (prefers-reduced-motion: reduce) { .pilula, .giro { animation: none; } .barra span { transition: none; } }
  `,
})
export class AvisoAtividade {
  readonly andamento = input.required<Andamento>();
}
