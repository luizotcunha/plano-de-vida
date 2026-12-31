import { Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Dados } from '../../dados/dados';
import { MeusNumeros } from '../../dados/meus-numeros';
import { Visao } from '../../dados/visao';
import { formatarDinheiro, totalMensalRecorrencias, mesDaData } from '../../dominio';

interface Atalho {
  rota: string;
  titulo: string;
  icone: string;
  descricao: string;
  destaque?: string;
}

/** Tudo de planejamento num só lugar (aba "Planejar" no celular). */
@Component({
  selector: 'app-planejar',
  imports: [RouterLink, MatIconModule],
  template: `
    <section>
      <h2 class="secao">Planejamento</h2>
      <div class="grade">
        @for (a of planejamento(); track a.rota) {
          <a class="atalho" [routerLink]="a.rota">
            <span class="icone"><mat-icon aria-hidden="true">{{ a.icone }}</mat-icon></span>
            <span class="texto">
              <strong>{{ a.titulo }}</strong>
              <span class="descricao">{{ a.descricao }}</span>
              @if (a.destaque) { <span class="destaque">{{ a.destaque }}</span> }
            </span>
          </a>
        }
      </div>
    </section>
    <section>
      <h2 class="secao">Ferramentas</h2>
      <div class="grade">
        @for (a of ferramentas; track a.rota) {
          <a class="atalho" [routerLink]="a.rota">
            <span class="icone"><mat-icon aria-hidden="true">{{ a.icone }}</mat-icon></span>
            <span class="texto"><strong>{{ a.titulo }}</strong><span class="descricao">{{ a.descricao }}</span></span>
          </a>
        }
      </div>
    </section>
  `,
  styles: `
    .secao { font: var(--mat-sys-title-small); color: var(--mat-sys-on-surface-variant); margin: 8px 0 12px; }
    .grade { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); margin-bottom: 32px; }
    .atalho {
      display: flex; gap: 14px; align-items: flex-start; padding: 16px; border-radius: var(--raio);
      background: var(--mat-sys-surface-container-low); color: inherit; text-decoration: none;
      transition: background 120ms;
      &:hover { background: var(--mat-sys-surface-container); }
    }
    .icone { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; flex: none;
      background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); }
    .texto { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    strong { font: var(--mat-sys-title-medium); }
    .descricao { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .destaque { font: var(--mat-sys-label-large); color: var(--mat-sys-primary); margin-top: 4px; }
  `,
})
export class Planejar {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  private readonly numeros = inject(MeusNumeros);

  protected readonly planejamento = computed<Atalho[]>(() => {
    const seguro = this.visao.previsao().seguroParaGastar;
    const metas = this.visao.metas();
    const fixas = totalMensalRecorrencias(this.dados.recorrencias(), mesDaData(this.visao.hoje())).saida;
    const projecao = this.dados.perfil();
    const tipico = this.numeros.tipico();
    return [
      { rota: '/dashboard', titulo: 'Dashboard', icone: 'dashboard', descricao: 'Visão completa: indicadores, categorias, patrimônio e próximos meses' },
      { rota: '/gastos', titulo: 'Para onde foi', icone: 'bar_chart', descricao: 'Gastos por mês, assinaturas e custo do crédito' },
      { rota: '/meus-numeros', titulo: 'Meus números', icone: 'insights', descricao: 'Seu mês típico, posso comprar? e objetivos com os seus gastos', destaque: tipico ? `${tipico.sobra < 0 ? 'Falta' : 'Sobra'} ${formatarDinheiro(Math.abs(tipico.sobra))} por mês` : undefined },
      { rota: '/previsao', titulo: 'Previsão de saldo', icone: 'query_stats', descricao: 'Próximos 12 meses e quanto dá para gastar', destaque: `Seguro para gastar: ${formatarDinheiro(seguro.valor)}` },
      { rota: '/metas', titulo: 'Metas', icone: 'flag', descricao: 'Objetivos com prazo e quanto guardar por mês', destaque: metas.length ? `${metas.length} meta(s) · ${formatarDinheiro(metas.reduce((s, m) => s + m.porMes, 0))}/mês` : undefined },
      { rota: '/recorrencias', titulo: 'Recorrentes', icone: 'event_repeat', descricao: 'Entradas e saídas de todo mês', destaque: fixas ? `${formatarDinheiro(fixas)} por mês` : undefined },
      { rota: '/projecao', titulo: 'Projeção', icone: 'trending_up', descricao: 'Patrimônio no longo prazo em 3 cenários', destaque: projecao ? `Independência aos ${projecao.idadeAlvo}` : undefined },
    ];
  });

  protected readonly ferramentas: Atalho[] = [
    { rota: '/importar', titulo: 'Importar extrato', icone: 'upload_file', descricao: 'PDF, OFX ou CSV do banco, sem duplicar' },
    { rota: '/calculadoras', titulo: 'Calculadoras', icone: 'calculate', descricao: 'Aportes mensais, investimentos, independência, dívidas e mais' },
    { rota: '/regras', titulo: 'Regras de categoria', icone: 'rule', descricao: 'Categoria automática pela descrição' },
  ];
}
