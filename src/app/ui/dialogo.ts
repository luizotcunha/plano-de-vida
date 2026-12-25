import { Component, inject, Injectable } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

export interface OpcaoDialogo {
  valor: string;
  rotulo: string;
  destaque?: boolean;
  perigo?: boolean;
}

interface DadosDialogo {
  titulo: string;
  mensagem: string;
  opcoes: OpcaoDialogo[];
}

@Component({
  selector: 'app-dialogo-escolha',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ dados.titulo }}</h2>
    <mat-dialog-content><p class="mensagem">{{ dados.mensagem }}</p></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="null">Cancelar</button>
      @for (op of dados.opcoes; track op.valor) {
        @if (op.destaque || op.perigo) {
          <button mat-flat-button [class.perigo]="op.perigo" [mat-dialog-close]="op.valor">{{ op.rotulo }}</button>
        } @else {
          <button mat-stroked-button [mat-dialog-close]="op.valor">{{ op.rotulo }}</button>
        }
      }
    </mat-dialog-actions>
  `,
  styles: `
    .mensagem { white-space: pre-line; }
    .perigo { --mat-button-filled-container-color: var(--mat-sys-error); --mat-button-filled-label-text-color: var(--mat-sys-on-error); }
    mat-dialog-actions { flex-wrap: wrap; gap: 8px; }
  `,
})
class DialogoEscolha {
  protected readonly dados = inject<DadosDialogo>(MAT_DIALOG_DATA);
}

/** Diálogos de confirmação e escolha. */
@Injectable({ providedIn: 'root' })
export class Dialogos {
  private readonly dialog = inject(MatDialog);

  escolher(titulo: string, mensagem: string, opcoes: OpcaoDialogo[]): Promise<string | null> {
    const ref = this.dialog.open(DialogoEscolha, { data: { titulo, mensagem, opcoes }, maxWidth: '480px' });
    return firstValueFrom(ref.afterClosed()).then((v) => (v as string | null) ?? null);
  }

  async confirmar(titulo: string, mensagem: string, rotulo = 'Confirmar', perigo = false): Promise<boolean> {
    return (await this.escolher(titulo, mensagem, [{ valor: 'sim', rotulo, destaque: !perigo, perigo }])) === 'sim';
  }
}
