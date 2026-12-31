import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { Diretorio } from '../../core/diretorio';
import { Atividade } from '../../core/atividade';
import { esperaVisivel } from '../../ui/espera';
import { Autenticacao } from '../../core/autenticacao';
import { ContaAtiva } from '../../core/conta-ativa';
import { ContadorLeituras, LIMITE_LEITURAS_DIA } from '../../core/leituras';
import { Sincronizacao } from '../../core/sincronizacao';
import { Dados } from '../../dados/dados';
import { Notificacoes } from '../../dados/notificacoes';
import { Exportacao } from '../../core/exportacao';
import { Atualizacao } from '../../core/atualizacao';
import { Lembretes } from '../../core/lembretes';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Arquivos } from '../../core/arquivos';
import { ArquivoCopia } from '../../dominio';
import { DataPipe } from '../../ui/formatos';
import { VERSAO_APP } from '../../versao';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-ajustes',
  imports: [RouterLink, FormField, MatSlideToggleModule, MatInputModule, DataPipe, MatButtonModule, MatIconModule, DecimalPipe, DatePipe],
  templateUrl: './ajustes.html',
  styles: `
    .colunas { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr)); align-items: start; max-width: 1000px; }
    .bloco { padding: 16px 20px 20px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
    h2 { font: var(--mat-sys-title-small); color: var(--mat-sys-on-surface-variant); margin: 0 0 8px; }
    .linha { display: flex; flex-wrap: wrap; align-items: center; gap: 0 16px; min-height: 64px; color: inherit; text-decoration: none; border-radius: 12px; padding: 0 8px; margin: 0 -8px; }
    .linha.clicavel:hover { background: var(--mat-sys-surface-container); }
    .linha > mat-icon:first-child { color: var(--mat-sys-on-surface-variant); }
    .texto { flex: 1 1 170px; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding: 12px 0; }
    .linha > button { margin-left: auto; }
    .sub { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .sub-opcoes { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; padding: 8px 0 8px 38px; }
    .sub-opcoes mat-form-field { width: 130px; }
    .sub-opcoes.lista { display: grid; justify-items: start; gap: 12px; padding-bottom: 16px; }
    .sub-opcoes p { margin: 0; }
    .botoes { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 16px; }
    .legais { margin: 16px 0 0; }
    .legais a { color: var(--mat-sys-primary); }
    .erro { color: var(--mat-sys-error); }
    .restaurar { margin-top: 16px; padding: 16px; border-radius: 12px; background: var(--mat-sys-error-container); color: var(--mat-sys-on-error-container); }
    .restaurar mat-form-field { width: 100%; }
    .perigo { --mat-button-filled-container-color: var(--mat-sys-error); --mat-button-filled-label-text-color: var(--mat-sys-on-error); }
  `,
})
export class Ajustes {
  protected readonly auth = inject(Autenticacao);
  protected readonly contaAtiva = inject(ContaAtiva);
  protected readonly diretorio = inject(Diretorio);
  protected readonly sinc = inject(Sincronizacao);
  protected readonly leituras = inject(ContadorLeituras);
  protected readonly dados = inject(Dados);
  private readonly router = inject(Router);

  protected readonly limiteLeituras = LIMITE_LEITURAS_DIA;
  protected readonly versao = VERSAO_APP;
  protected readonly emulador = environment.usarEmulador;
  protected readonly lembretes = inject(Lembretes);
  protected readonly atualizacao = inject(Atualizacao);
  protected readonly notificacoes = inject(Notificacoes);
  protected readonly apagandoAvisos = signal(false);
  protected async apagarAvisos(): Promise<void> {
    this.apagandoAvisos.set(true);
    try {
      await this.notificacoes.apagarAntigas(0);
      this.snack.open('Avisos apagados do servidor.', undefined, { duration: 3000 });
    } catch (e) {
      this.snack.open(`Não foi possível apagar: ${(e as Error).message}`, 'OK', { duration: 6000 });
    } finally {
      this.apagandoAvisos.set(false);
    }
  }
  private readonly exportacao = inject(Exportacao);

  protected alterarDiasAntes(valor: string): void {
    const n = Math.max(0, Math.min(15, Math.trunc(Number(valor) || 0)));
    void this.lembretes.alterar({ diasAntes: n });
  }
  private readonly arquivos = inject(Arquivos);
  private readonly snack = inject(MatSnackBar);
  /** Operação demorada em andamento (uma por vez). */
  private readonly operacao = signal<'cache' | 'excel' | 'copia' | 'restaurar' | null>(null);
  protected readonly ocupado = computed(() => this.operacao() !== null);
  /** A que aparece no botão (só se demorar). */
  protected readonly fazendo = esperaVisivel(this.operacao);
  private readonly atividade = inject(Atividade);
  /** Cópia escolhida para restaurar, aguardando a confirmação digitada. */
  protected readonly copiaEscolhida = signal<{ copia: ArquivoCopia; total: number; nome: string } | null>(null);
  private readonly confirmacaoModelo = signal({ texto: '' });
  protected readonly confirmacaoForm = form(this.confirmacaoModelo);
  protected readonly confirmado = computed(() => this.confirmacaoModelo().texto.trim().toUpperCase() === this.PALAVRA);
  protected readonly PALAVRA = 'RESTAURAR';

  protected async limparCache(): Promise<void> {
    this.operacao.set('cache');
    const motivo = await this.atividade.durante('Baixando o app e os dados de novo', () => this.atualizacao.limparCache());
    if (!motivo) return; // a página está recarregando
    this.operacao.set(null);
    this.snack.open(motivo, 'OK', { duration: 6000 });
  }

  protected async exportarExcel(): Promise<void> {
    this.operacao.set('excel');
    try {
      await this.atividade.durante('Gerando a planilha', () => this.exportacao.exportarExcel());
    } catch (e) {
      this.snack.open(`Não foi possível exportar: ${(e as Error).message}`, 'OK', { duration: 6000 });
    } finally {
      this.operacao.set(null);
    }
  }

  protected async baixarCopia(): Promise<void> {
    this.operacao.set('copia');
    try {
      await this.atividade.durante('Gerando a cópia', () => this.exportacao.baixarCopia());
      this.snack.open('Cópia baixada.', undefined, { duration: 2500 });
    } catch (e) {
      this.snack.open(`Não foi possível baixar a cópia: ${(e as Error).message}`, 'OK', { duration: 6000 });
    } finally {
      this.operacao.set(null);
    }
  }

  protected async escolherArquivo(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo) return;
    const r = this.exportacao.lerCopia(await this.arquivos.lerTexto(arquivo));
    if (!r.ok) {
      this.snack.open(r.motivo, 'OK', { duration: 6000 });
      return;
    }
    this.confirmacaoModelo.set({ texto: '' });
    this.copiaEscolhida.set({ copia: r.copia, total: r.total, nome: arquivo.name });
  }

  protected async restaurar(): Promise<void> {
    const escolhida = this.copiaEscolhida();
    if (!escolhida || !this.confirmado()) return;
    if (!this.sinc.online()) {
      this.snack.open('Restaurar exige internet.', 'OK', { duration: 5000 });
      return;
    }
    this.operacao.set('restaurar');
    try {
      // Antes de apagar, baixa automaticamente uma cópia do estado atual.
      await this.atividade.durante('Guardando uma cópia antes de restaurar', () => this.exportacao.baixarCopia());
      const n = this.dados.restaurar(escolhida.copia.colecoes);
      this.copiaEscolhida.set(null);
      this.snack.open(`Restauração enviada: ${n} registros. Acompanhe o envio no indicador de sincronização.`, 'OK', { duration: 6000 });
    } catch (e) {
      this.snack.open(`Não foi possível restaurar: ${(e as Error).message}`, 'OK', { duration: 6000 });
    } finally {
      this.operacao.set(null);
    }
  }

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
