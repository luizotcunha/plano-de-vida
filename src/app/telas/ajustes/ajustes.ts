import { DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { Router, RouterLink } from '@angular/router';
import { Autenticacao } from '../../core/autenticacao';
import { ContadorLeituras, LIMITE_LEITURAS_DIA } from '../../core/leituras';
import { Sincronizacao } from '../../core/sincronizacao';
import { Dados } from '../../dados/dados';
import { VERSAO_APP } from '../../versao';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-ajustes',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatListModule, DecimalPipe],
  templateUrl: './ajustes.html',
  styles: `
    .grade { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
    mat-card-actions { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px 16px 16px; }
    .erro { color: var(--mat-sys-error); }
    .muted { color: var(--mat-sys-on-surface-variant); }
  `,
})
export class Ajustes {
  protected readonly auth = inject(Autenticacao);
  protected readonly sinc = inject(Sincronizacao);
  protected readonly leituras = inject(ContadorLeituras);
  protected readonly dados = inject(Dados);
  private readonly router = inject(Router);

  protected readonly limiteLeituras = LIMITE_LEITURAS_DIA;
  protected readonly versao = VERSAO_APP;
  protected readonly emulador = environment.usarEmulador;
  protected readonly registrosTeste = computed(() =>
    this.dados.categorias().filter((c) => c.nome.startsWith('Teste ')),
  );

  /** Etapa 1: registro de teste para conferir a gravação offline. */
  protected criarRegistroTeste(): void {
    const agora = new Date();
    this.dados.criar('categorias', {
      nome: `Teste ${agora.toLocaleTimeString('pt-BR')}`,
      tipo: 'saida',
      ordem: 999,
      ativa: true,
    });
  }

  protected excluirRegistrosTeste(): void {
    this.dados.lote(
      this.registrosTeste().map((c) => ({ tipo: 'apagarDeVez' as const, colecao: 'categorias' as const, id: c.id })),
    );
  }

  protected async sair(): Promise<void> {
    if (this.sinc.pendente()) {
      const ok = confirm(
        'Há alterações ainda não enviadas ao servidor. Se sair agora e depois limpar os dados do navegador ou desinstalar o app, elas serão perdidas. Sair mesmo assim?',
      );
      if (!ok) return;
    }
    await this.auth.sair();
    await this.router.navigateByUrl('/entrar');
  }
}
