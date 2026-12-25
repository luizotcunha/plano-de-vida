import { Component, computed, inject, linkedSignal, output, untracked } from '@angular/core';
import { applyEach, form, FormField, max, maxLength, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { CONTAS_INICIAIS, Conta, faturaDaCompra, somarMeses } from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { MesPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

interface LinhaConta {
  id: string;
  nome: string;
  tipo: 'conta' | 'cartao';
  ativa: boolean;
  saldoInicial: number;
  dataSaldo: string;
  diaFechamento: number;
  diaVencimento: number;
  faturaInicial: number;
  faturaInicialMes: string;
  limite: number;
}

@Component({
  selector: 'app-passo-contas',
  imports: [FormField, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule, MatCheckboxModule, CampoDinheiro, MesPipe],
  styleUrl: './estilos.scss',
  template: `
    <form (submit)="salvar(); $event.preventDefault()">
      <p class="ajuda">Contas: informe o saldo em uma data (o saldo do começo daquele dia). Cartões: dias de fechamento e vencimento e o valor da fatura que já está em andamento.</p>
      @for (linha of f.linhas; track $index; let i = $index) {
        <div class="linha">
          <mat-form-field><mat-label>Nome</mat-label><input matInput [formField]="linha.nome" /></mat-form-field>
          <mat-form-field>
            <mat-label>Tipo</mat-label>
            <mat-select [formField]="linha.tipo">
              <mat-option value="conta">Conta</mat-option>
              <mat-option value="cartao">Cartão de crédito</mat-option>
            </mat-select>
          </mat-form-field>
          @if (linha.tipo().value() === 'conta') {
            <mat-form-field><mat-label>Saldo (R$)</mat-label><input matInput appDinheiro [permitirNegativo]="true" [formField]="linha.saldoInicial" /></mat-form-field>
            <mat-form-field><mat-label>Data do saldo</mat-label><input matInput type="date" [formField]="linha.dataSaldo" /></mat-form-field>
          } @else {
            <mat-form-field><mat-label>Dia do fechamento</mat-label><input matInput type="number" inputmode="numeric" [formField]="linha.diaFechamento" /></mat-form-field>
            <mat-form-field><mat-label>Dia do vencimento</mat-label><input matInput type="number" inputmode="numeric" [formField]="linha.diaVencimento" /></mat-form-field>
            <mat-form-field><mat-label>Limite (R$, opcional)</mat-label><input matInput appDinheiro [formField]="linha.limite" /></mat-form-field>
            <mat-form-field><mat-label>Fatura em andamento (R$)</mat-label><input matInput appDinheiro [formField]="linha.faturaInicial" /></mat-form-field>
            <mat-form-field>
              <mat-label>Vencimento dessa fatura</mat-label>
              <mat-select [formField]="linha.faturaInicialMes">
                @for (m of opcoesFaturaInicial()[i]; track m) { <mat-option [value]="m">{{ m | mes }}</mat-option> }
              </mat-select>
            </mat-form-field>
          }
          <mat-checkbox [formField]="linha.ativa">Ativa</mat-checkbox>
          <button mat-icon-button type="button" class="remover" (click)="remover(i)" aria-label="Remover"><mat-icon>delete</mat-icon></button>
        </div>
      }
      @if (f().invalid() && f().touched()) { <p class="erro">Confira os campos destacados.</p> }
      <div class="acoes">
        <button mat-stroked-button type="button" (click)="adicionar('conta')"><mat-icon>add</mat-icon> Conta</button>
        <button mat-stroked-button type="button" (click)="adicionar('cartao')"><mat-icon>add</mat-icon> Cartão</button>
        <button mat-flat-button type="submit">Salvar e continuar</button>
      </div>
    </form>
  `,
})
export class PassoContas {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  readonly salvo = output<void>();

  /** Contas salvas (ou as iniciais) quando os dados carregam; depois é editado livremente. */
  protected readonly modelo = linkedSignal({
    source: this.dados.carregado,
    computation: () => untracked(() => {
      const ordem = new Map(this.dados.contasAtivas().map((c, i) => [c.id, i]));
      const contas = [...this.dados.contas()].sort(
        (a, b) => (ordem.get(a.id) ?? 999) - (ordem.get(b.id) ?? 999) || (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''),
      );
      const lista = contas.length ? contas : CONTAS_INICIAIS;
      return { linhas: lista.map((c) => this.linha(c)) };
    }),
  });

  protected readonly f = form(this.modelo, (s) => {
    applyEach(s.linhas, (l) => {
      required(l.nome);
      maxLength(l.nome, 80);
      numeroValido(l.saldoInicial);
      numeroValido(l.faturaInicial);
      min(l.faturaInicial, 0);
      numeroValido(l.limite);
      min(l.limite, 0);
      for (const dia of [l.diaFechamento, l.diaVencimento]) {
        min(dia, 1);
        max(dia, 31);
      }
    });
  });

  /** A fatura em andamento pode ser a já fechada (a pagar) ou a atual. */
  protected readonly opcoesFaturaInicial = computed(() =>
    this.modelo().linhas.map((v) => {
      const fech = Math.min(31, Math.max(1, Math.trunc(v.diaFechamento) || 1));
      const venc = Math.min(31, Math.max(1, Math.trunc(v.diaVencimento) || 1));
      const atual = faturaDaCompra(this.relogio.hoje(), fech, venc);
      const opcoes = new Set([somarMeses(atual, -1), atual]);
      if (v.faturaInicialMes) opcoes.add(v.faturaInicialMes);
      return [...opcoes].sort();
    }),
  );

  private linha(c: Partial<Conta> & { tipo: 'conta' | 'cartao'; nome: string }): LinhaConta {
    const hoje = this.relogio.hoje();
    const conta = c.tipo === 'conta' ? c : undefined;
    const cartao = c.tipo === 'cartao' ? c : undefined;
    const fech = cartao?.diaFechamento ?? 1;
    const venc = cartao?.diaVencimento ?? 10;
    return {
      id: c.id ?? this.dados.novoId('contas'),
      nome: c.nome,
      tipo: c.tipo,
      ativa: c.ativa ?? true,
      saldoInicial: conta?.saldoInicial ?? 0,
      dataSaldo: conta?.dataSaldo ?? hoje,
      diaFechamento: fech,
      diaVencimento: venc,
      faturaInicial: cartao?.faturaInicial ?? 0,
      faturaInicialMes: cartao?.faturaInicialMes ?? faturaDaCompra(hoje, fech, venc),
      limite: cartao?.limite ?? 0,
    };
  }

  protected adicionar(tipo: 'conta' | 'cartao'): void {
    const nova = this.linha({ nome: tipo === 'conta' ? 'Nova conta' : 'Novo cartão', tipo });
    this.modelo.update((m) => ({ linhas: [...m.linhas, nova] }));
  }

  protected remover(i: number): void {
    this.modelo.update((m) => ({ linhas: m.linhas.filter((_, j) => j !== i) }));
  }

  protected salvar(): void {
    void submit(this.f, async () => {
      const linhas = this.modelo().linhas.map((v) => {
        const comum = { nome: v.nome.trim(), tipo: v.tipo, ativa: v.ativa };
        const dados =
          v.tipo === 'conta'
            ? { ...comum, saldoInicial: v.saldoInicial, dataSaldo: v.dataSaldo }
            : {
                ...comum,
                diaFechamento: Math.trunc(v.diaFechamento),
                diaVencimento: Math.trunc(v.diaVencimento),
                faturaInicial: v.faturaInicial,
                faturaInicialMes: v.faturaInicial !== 0 ? v.faturaInicialMes : null,
                limite: v.limite > 0 ? v.limite : null,
              };
        return { id: v.id, dados };
      });
      await this.dados.salvarLista('contas', linhas);
      this.salvo.emit();
    });
  }
}
