import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Dados } from '../../dados/dados';
import { Notificacoes } from '../../dados/notificacoes';
import { categoriaDoMovimento, contaDoMovimento, jaLancado, lancamentoDoMovimento } from '../../dominio';
import { DataPipe } from '../../ui/formatos';
import { Valor } from '../../ui/valor';

const VISIVEIS = 3;

/** Lançamentos lidos dos avisos do banco, à espera de confirmação. */
@Component({
  selector: 'app-sugestoes',
  imports: [MatButtonModule, MatSelectModule, DataPipe, Valor],
  template: `
    @if (lista().length) {
      <section class="bloco" aria-label="Lançamentos sugeridos">
        <h2>{{ lista().length }} {{ lista().length === 1 ? 'lançamento sugerido' : 'lançamentos sugeridos' }}</h2>
        <p class="nota">Lidos dos avisos do banco. Só entram se você tocar em Lançar.</p>
        <ul>
          @for (s of visiveis(); track s.m.id) {
            <li [attr.aria-label]="s.m.descricao">
              <div class="topo">
                <span class="nome">{{ s.m.descricao }}<span class="sub">{{ s.m.data | data: true }} · {{ s.m.banco }}</span></span>
                <app-valor [centavos]="s.m.tipo === 'entrada' ? s.m.valor : -s.m.valor" [sinal]="s.m.tipo === 'entrada' ? 'entrada' : 'neutro'" [mostrarMais]="true" />
              </div>
              @if (s.repetido) { <p class="nota forte">Parece já lançado: "{{ s.repetido.descricao || 'Sem descrição' }}", em {{ s.repetido.data | data: true }}.</p> }
              <div class="campos">
                <mat-form-field subscriptSizing="dynamic">
                  <mat-label>Conta</mat-label>
                  <mat-select [value]="s.conta?.id" (valueChange)="mudar(s.m.id, { contaId: $event })">
                    @for (c of s.contas; track c.id) { <mat-option [value]="c.id">{{ c.nome }}</mat-option> }
                  </mat-select>
                </mat-form-field>
                <mat-form-field subscriptSizing="dynamic">
                  <mat-label>Categoria</mat-label>
                  <mat-select [value]="s.categoriaId" (valueChange)="mudar(s.m.id, { categoriaId: $event })">
                    @for (c of s.categorias; track c.id) { <mat-option [value]="c.id">{{ c.nome }}</mat-option> }
                  </mat-select>
                </mat-form-field>
              </div>
              <div class="botoes">
                <button mat-button (click)="notificacoes.retirar(s.m.id)">Ignorar</button>
                <button mat-flat-button (click)="lancar(s)" [disabled]="!s.conta">Lançar</button>
              </div>
            </li>
          }
        </ul>
        @if (lista().length > visiveis().length) { <button mat-button (click)="todas.set(true)">Ver mais {{ lista().length - visiveis().length }}</button> }
      </section>
    }
  `,
  styleUrl: './blocos.scss',
  styles: `
    h2 { margin-bottom: 4px; }
    ul { list-style: none; margin: 8px 0 0; padding: 0; }
    li { padding: 16px 0; display: grid; gap: 12px; }
    li + li { border-top: 1px solid var(--mat-sys-outline-variant); }
    li:last-child { padding-bottom: 0; }
    .topo { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; font: var(--mat-sys-title-medium); }
    .nome { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
    .forte { margin: 0; color: var(--mat-sys-on-surface); }
    .campos { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .campos mat-form-field { width: 100%; min-width: 0; }
    .botoes { display: flex; justify-content: flex-end; gap: 8px; }
  `,
})
export class Sugestoes {
  protected readonly notificacoes = inject(Notificacoes);
  private readonly dados = inject(Dados);
  private readonly snack = inject(MatSnackBar);
  protected readonly todas = signal(false);
  private readonly escolhas = signal<Record<string, { contaId?: string; categoriaId?: string }>>({});

  protected readonly lista = computed(() => {
    const sugestoes = this.notificacoes.sugestoes();
    if (!sugestoes.length || !this.dados.completo()) return [];
    const contas = this.dados.contasAtivas();
    const lancamentos = this.dados.lancamentos();
    return [...sugestoes].reverse().map((m) => {
      const x = this.escolhas()[m.id] ?? {};
      const conta = contas.find((c) => c.id === x.contaId) ?? contaDoMovimento(m, contas);
      const categorias = this.dados.categoriasAtivas().filter((c) => c.tipo === m.tipo);
      const sugerida = x.categoriaId ?? categoriaDoMovimento(m, this.dados.regras(), lancamentos);
      return {
        m,
        conta,
        contas: contas.filter((c) => m.tipo === 'saida' || c.tipo === 'conta'),
        categorias,
        categoriaId: categorias.some((c) => c.id === sugerida) ? sugerida : null,
        repetido: conta && jaLancado(m, conta.id, lancamentos),
      };
    });
  });
  protected readonly visiveis = computed(() => (this.todas() ? this.lista() : this.lista().slice(0, VISIVEIS)));

  protected mudar(id: string, x: { contaId?: string; categoriaId?: string }): void {
    this.escolhas.update((e) => ({ ...e, [id]: { ...e[id], ...x } }));
  }

  protected async lancar(s: ReturnType<typeof this.lista>[number]): Promise<void> {
    if (!s.conta) return;
    const dados = lancamentoDoMovimento(s.m, s.conta, s.categoriaId, this.dados.pagamentosFatura());
    try {
      const { noAparelho } = this.dados.loteSalvoNoAparelho([{ tipo: 'criar', colecao: 'lancamentos', id: s.m.id, dados: { ...dados } }]);
      this.notificacoes.retirar(s.m.id);
      await noAparelho;
      this.snack.open('Lançado.', 'Desfazer', { duration: 4000 }).onAction().subscribe(() => this.dados.excluir('lancamentos', s.m.id));
    } catch (e) {
      this.snack.open(`Não foi possível lançar: ${(e as Error).message}`, 'OK', { duration: 6000 });
    }
  }
}
