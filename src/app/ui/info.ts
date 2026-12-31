import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, computed, ElementRef, input, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EXPLICACOES, Termo } from './explicacoes';

const POSICOES: ConnectedPosition[] = [
  { originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top' },
  { originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom' },
];

/** Ícone "i": ao tocar, explica o que é o número e como é calculado. */
@Component({
  selector: 'app-info',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, MatButtonModule, MatIconModule],
  template: `
    <button #botao type="button" class="i" cdkOverlayOrigin #origem="cdkOverlayOrigin" (click)="aberto.set(!aberto())" [attr.aria-label]="'O que é: ' + e().titulo" [attr.aria-expanded]="aberto()" aria-haspopup="dialog">
      <mat-icon aria-hidden="true">info</mat-icon>
    </button>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origem"
      [cdkConnectedOverlayOpen]="aberto()"
      [cdkConnectedOverlayPositions]="posicoes"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="12"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (attach)="focar()"
      (backdropClick)="fechar()"
      (detach)="aberto.set(false)"
      (overlayKeydown)="tecla($event)"
    >
      <div #cartao class="cartao" role="dialog" [attr.aria-label]="e().titulo" tabindex="-1">
        <strong>{{ e().titulo }}</strong>
        <p>{{ e().texto }}</p>
        <p class="conta"><b>Como é calculado:</b> {{ e().conta }}</p>
        <button mat-button type="button" (click)="fechar()">Entendi</button>
      </div>
    </ng-template>
  `,
  styles: `
    :host { display: inline-flex; vertical-align: middle; }
    .i { display: grid; place-items: center; width: 40px; height: 40px; margin: -10px -4px; padding: 0; border: 0; border-radius: 50%; background: none; color: inherit; opacity: 0.75; cursor: pointer; }
    .i:hover, .i[aria-expanded='true'] { opacity: 1; background: color-mix(in srgb, currentColor 10%, transparent); }
    .i mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .cartao { box-sizing: border-box; width: min(340px, calc(100vw - 24px)); padding: 16px 16px 8px; border-radius: 16px; outline: 0; background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface); box-shadow: var(--mat-sys-level3); }
    strong { font: var(--mat-sys-title-medium); }
    p { font: var(--mat-sys-body-medium); margin: 6px 0; }
    .conta { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .cartao button { display: block; margin: 0 -8px 0 auto; }
  `,
})
export class Info {
  readonly termo = input.required<Termo>();
  protected readonly e = computed(() => EXPLICACOES[this.termo()]);
  protected readonly aberto = signal(false);
  protected readonly posicoes = POSICOES;
  private readonly botao = viewChild.required<ElementRef<HTMLButtonElement>>('botao');
  private readonly cartao = viewChild<ElementRef<HTMLElement>>('cartao');

  protected focar(): void {
    setTimeout(() => this.cartao()?.nativeElement.focus());
  }
  protected fechar(): void {
    this.aberto.set(false);
    this.botao().nativeElement.focus();
  }
  protected tecla(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    this.fechar();
  }
}
