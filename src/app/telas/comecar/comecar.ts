import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, max, maxLength, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { Relogio } from '../../core/relogio';
import { VERSAO_DADOS } from '../../dados/colecoes';
import { Dados, OperacaoLote } from '../../dados/dados';
import { CATEGORIAS_PADRAO, dataDaOcorrencia, faturaDaCompra, mesDaData, perfilPadrao, Recorrencia, somarMeses } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { numeroValido } from '../../ui/validacoes';

/** Primeiro uso em uma tela só: saldo e, se quiser, salário e cartão. O resto fica para depois. */
@Component({
  selector: 'app-comecar',
  imports: [FormField, RouterLink, MatInputModule, MatButtonModule, MatCheckboxModule, CampoDinheiro],
  template: `
    @if (jaConfigurou()) {
      <p>Sua conta já está configurada. Para mudar algo, use a <a routerLink="/configuracao">configuração</a>.</p>
    } @else {
      <form (submit)="salvar(); $event.preventDefault()">
        <p>Leva 1 minuto. Tudo pode ser mudado depois.</p>
        <section>
          <h2>Quanto você tem na conta agora?</h2>
          <div class="campos">
            <mat-form-field><mat-label>Nome da conta</mat-label><input matInput [formField]="f.conta" /></mat-form-field>
            <mat-form-field><mat-label>Saldo de hoje (R$)</mat-label><input matInput appDinheiro [permitirNegativo]="true" [formField]="f.saldo" /></mat-form-field>
          </div>
        </section>
        <section>
          <mat-checkbox [formField]="f.temSalario">Recebo um valor fixo todo mês</mat-checkbox>
          @if (modelo().temSalario) {
            <div class="campos">
              <mat-form-field><mat-label>Valor que cai na conta (R$)</mat-label><input matInput appDinheiro [formField]="f.salario" /></mat-form-field>
              <mat-form-field><mat-label>Dia em que recebe</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.diaSalario" /></mat-form-field>
            </div>
          }
        </section>
        <section>
          <mat-checkbox [formField]="f.temCartao">Uso cartão de crédito</mat-checkbox>
          @if (modelo().temCartao) {
            <div class="campos">
              <mat-form-field><mat-label>Nome do cartão</mat-label><input matInput [formField]="f.cartao" /></mat-form-field>
              <mat-form-field><mat-label>Dia em que a fatura fecha</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.fechamento" /></mat-form-field>
              <mat-form-field><mat-label>Dia do vencimento</mat-label><input matInput type="number" inputmode="numeric" [formField]="f.vencimento" /></mat-form-field>
              <mat-form-field><mat-label>Fatura aberta hoje (R$)</mat-label><input matInput appDinheiro [formField]="f.fatura" /></mat-form-field>
            </div>
          }
        </section>
        @if (f().invalid() && f().touched()) { <p class="erro" role="alert">Confira os campos destacados.</p> }
        <div class="acoes">
          <button mat-flat-button type="submit" [disabled]="salvando()">Começar a usar</button>
          <a mat-button routerLink="/configuracao">Prefiro configurar tudo</a>
        </div>
      </form>
    }
  `,
  styles: `
    form { display: grid; gap: 16px; max-width: 640px; }
    p { margin: 0; }
    section { padding: 16px 20px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
    h2 { font: var(--mat-sys-title-medium); margin: 0 0 12px; }
    .campos { display: grid; gap: 0 12px; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); margin-top: 8px; }
    .acoes { display: flex; flex-wrap: wrap; gap: 8px; }
    .erro { color: var(--mat-sys-error); }
  `,
})
export class Comecar {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  protected readonly salvando = signal(false);
  /** Também não refaz por cima de uma configuração começada pelo passo a passo. */
  protected readonly jaConfigurou = computed(() => !this.salvando() && (!!this.dados.perfil() || this.dados.contas().length > 0));

  protected readonly modelo = signal({
    conta: 'Conta corrente',
    saldo: 0,
    temSalario: false,
    salario: 0,
    diaSalario: 5,
    temCartao: false,
    cartao: 'Cartão',
    fechamento: 1,
    vencimento: 10,
    fatura: 0,
  });
  protected readonly f = form(this.modelo, (s) => {
    required(s.conta);
    maxLength(s.conta, 80);
    numeroValido(s.saldo);
    numeroValido(s.salario);
    min(s.salario, 0);
    required(s.cartao);
    maxLength(s.cartao, 80);
    numeroValido(s.fatura);
    min(s.fatura, 0);
    for (const dia of [s.diaSalario, s.fechamento, s.vencimento]) {
      min(dia, 1);
      max(dia, 31);
    }
  });

  protected salvar(): void {
    void submit(this.f, async () => {
      // Grava sozinho só com tudo carregado, para não criar por cima do que há no servidor.
      if (!this.dados.completo()) {
        this.snack.open('Ainda buscando seus dados. Tente de novo em instantes.', 'OK', { duration: 5000 });
        return;
      }
      this.salvando.set(true);
      const v = this.modelo();
      const hoje = this.relogio.hoje();
      const contaId = this.dados.novoId('contas');
      const categorias = CATEGORIAS_PADRAO.map((c, i) => ({ id: this.dados.novoId('categorias'), dados: { ...c, ordem: i + 1, ativa: true } }));
      const ops: OperacaoLote[] = [
        { tipo: 'criar', colecao: 'contas', id: contaId, dados: { tipo: 'conta', nome: v.conta.trim(), ativa: true, saldoInicial: v.saldo, dataSaldo: hoje } },
        ...categorias.map((c): OperacaoLote => ({ tipo: 'criar', colecao: 'categorias', ...c })),
      ];
      if (v.temCartao) {
        const [fechamento, vencimento] = [Math.trunc(v.fechamento), Math.trunc(v.vencimento)];
        ops.push({
          tipo: 'criar',
          colecao: 'contas',
          dados: {
            tipo: 'cartao', nome: v.cartao.trim(), ativa: true, diaFechamento: fechamento, diaVencimento: vencimento,
            faturaInicial: v.fatura, faturaInicialMes: v.fatura > 0 ? faturaDaCompra(hoje, fechamento, vencimento) : null, limite: null,
          },
        });
      }
      if (v.temSalario && v.salario > 0) {
        const mes = mesDaData(hoje);
        const salario: Omit<Recorrencia, 'id'> = {
          descricao: 'Salário', tipo: 'entrada', valor: v.salario, contaId, dia: Math.trunc(v.diaSalario), diaUtil: 'anterior',
          categoriaId: categorias.find((c) => c.dados.nome === 'Salário')!.id, inicio: mes, fim: null, ultimoMesGerado: null, ativa: true,
        };
        // O deste mês, se já caiu, está dentro do saldo informado.
        const caiu = dataDaOcorrencia(salario, mes) <= hoje;
        ops.push({ tipo: 'criar', colecao: 'recorrencias', dados: { ...salario, inicio: caiu ? somarMeses(mes, 1) : mes } });
      }
      // O perfil vai no mesmo lote: ou entra tudo, ou nada.
      ops.push({ tipo: 'criar', colecao: 'config', id: 'perfil', dados: { ...perfilPadrao(hoje, VERSAO_DADOS), configuracao: { passo: 6, concluida: true } } });
      await this.dados.loteSalvoNoAparelho(ops).noAparelho;
      this.snack.open('Pronto. Agora lance o que gastar ou importe um extrato.', undefined, { duration: 5000 });
      await this.router.navigateByUrl('/painel');
    });
  }
}
