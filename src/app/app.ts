import { Component, inject } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {
  constructor() {
    // Ícones Material Symbols: fonte reduzida aos ícones usados (scripts/icones.mjs).
    inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-outlined');
  }
}
