// Nenhuma tela passa da largura do celular e nada importante fica atrás das barras do Android.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, esperarValor, URL_APP } from './util.mjs';

const TELAS = ['painel', 'dashboard', 'meus-numeros', 'lancar', 'extrato', 'cartoes', 'projecao', 'configuracao', 'previsao', 'recorrencias', 'regras', 'importar', 'calculadoras', 'gastos', 'planejar', 'metas', 'lixeira', 'ajustes', 'relatar'];
const CALCULADORAS = ['aportes', 'investimentos', 'independencia', 'reserva', 'avista', 'financiar', 'dividas', 'poder', 'desafio'].map((c) => `calculadoras?c=${c}`);
const [RELOGIO, NAVEGACAO] = [36, 44];

let n;
const p = () => n.pagina;
const ir = async (rota) => {
  await p().evaluate((r) => {
    // Marca a tela atual, para esperar a nova (a mesma rota com outra calculadora não troca de tela).
    if (location.pathname !== `/${r.split('?')[0]}`) document.querySelector('main router-outlet + *')?.setAttribute('data-antiga', '');
    history.pushState(null, '', `/${r}`);
    dispatchEvent(new PopStateEvent('popstate', { state: null }));
  }, rota);
  await p().waitForFunction(() => document.querySelector('main router-outlet + *:not([data-antiga])'));
  await p().waitForTimeout(250);
};
/** O que passa da largura, rola de lado ou sai cortado. */
const sobras = (raiz) =>
  p().evaluate((raiz) => {
    const nome = (e) => `${e.tagName}.${e.getAttribute('class') ?? ''}`;
    const todos = [...document.querySelectorAll(`${raiz}, ${raiz} *`)].filter((e) => !e.closest('mat-icon, svg, .mdc-floating-label') && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width);
    return [
      ...[...document.querySelectorAll('app-grafico-linhas svg')].filter((e) => e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1).map(() => 'gráfico cortado'),
      ...(document.documentElement.scrollWidth > innerWidth ? ['a página rola'] : []),
      ...todos.filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => `fora: ${nome(e)}`).slice(0, 2),
      ...todos.filter((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)).map((e) => `rola: ${nome(e)} ${e.scrollWidth}>${e.clientWidth}`),
    ];
  }, raiz);

before(async () => {
  n = await abrirNavegador({ viewport: { width: 360, height: 740 } });
  const cdp = await n.contexto.newCDPSession(p());
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: RELOGIO, topMax: RELOGIO, bottom: NAVEGACAO, bottomMax: NAVEGACAO } });
  await p().goto(`${URL_APP}/entrar`);
  await p().getByRole('button', { name: 'Ver com dados de exemplo' }).click();
  await p().getByText('Seguro para gastar').first().waitFor();
});
after(async () => n?.navegador.close());

describe('Espaçamento no celular', () => {
  it('nenhuma tela passa da largura nem rola de lado', async () => {
    const csv = ['data;descricao;valor', '10/12/2026;TRANSFERENCIA RECEBIDA DE FULANO DE TAL DA SILVA SAURO;12.345,67', '11/12/2026;ESTABELECIMENTO*COMNOMEMUITOGRANDESEMESPACO;-1.234,56', '12/12/2026;Mercado;-10,00'].join('\n');
    const vazam = [];
    for (const largura of (process.env.LARGURAS ?? '320,900').split(',').map(Number)) {
      await p().setViewportSize({ width: largura, height: 740 });
      for (const rota of [...TELAS, ...CALCULADORAS]) {
        await ir(rota);
        if (rota === 'gastos') await p().getByRole('option', { name: '12 meses' }).click();
        if (rota === 'importar') {
          await p().locator('input[type=file]').setInputFiles({ name: 'e.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
          await p().getByRole('combobox', { name: /^Categoria de Mercado/ }).waitFor();
        }
        await p().evaluate(() => document.querySelectorAll('app-grafico-linhas button[aria-expanded=false]').forEach((b) => b.click()));
        await p().waitForTimeout(50);
        const fora = await sobras('main');
        if (fora.length) vazam.push(`${largura} ${rota}: ${fora}`);
        if (process.env.FOTOS && ['gastos', 'importar', 'previsao', 'projecao', 'calculadoras?c=aportes'].includes(rota)) await capturar(p(), `lado-${largura}-${rota.replace(/\W/g, '-')}`);
      }
    }
    await p().setViewportSize({ width: 360, height: 740 });
    assert.deepEqual(vazam, []);
  });

  it('janelas e passos da configuração também cabem', async () => {
    const vazam = [];
    const anotar = async (nome, raiz) => {
      await p().waitForTimeout(300); // fim da animação de abertura
      const fora = await sobras(raiz);
      if (fora.length) vazam.push(`${nome}: ${fora}`);
    };
    await p().setViewportSize({ width: 320, height: 740 });
    for (const [rota, botao] of [['recorrencias', /Nova saída/], ['painel', /^Conferir saldo/], ['cartoes', 'Pagar fatura'], ['cartoes', /Ajustar valor/], ['lancar', /Mais opções/]]) {
      await ir(rota);
      await p().getByRole('button', { name: botao }).first().click();
      await anotar(`${rota} ${botao}`, rota === 'lancar' ? 'main' : 'mat-dialog-container');
      await p().keyboard.press('Escape');
      await p().waitForTimeout(200);
    }
    await ir('configuracao');
    for (let i = 0; i < 6; i++) {
      await p().getByRole('tab').or(p().locator('mat-step-header')).nth(i).click();
      await anotar(`configuracao ${i + 1}`, 'main');
    }
    await p().setViewportSize({ width: 360, height: 740 });
    assert.deepEqual(vazam, []);
  });

  it('título abaixo do relógio e botão Lançar acima do menu', async () => {
    await ir('lancar');
    const titulo = await p().locator('header .titulo').boundingBox();
    const menu = await p().getByRole('navigation', { name: 'Menu' }).boundingBox();
    const salvar = await p().locator('button.salvar').boundingBox();
    assert.ok(titulo.y >= RELOGIO, `título em ${titulo.y}`);
    assert.ok(salvar.y + salvar.height <= menu.y, `botão termina em ${salvar.y + salvar.height}, menu começa em ${menu.y}`);
  });

  it('nova recorrente mostra a escolha do tipo', async () => {
    await ir('recorrencias');
    await p().getByRole('button', { name: /Nova saída/ }).click();
    // offsetHeight não muda com a animação de abertura da janela
    const altura = await esperarValor(() => p().locator('mat-dialog-container mat-button-toggle-group').evaluate((e) => e.offsetHeight), (a) => a >= 36);
    assert.ok(altura >= 36, `altura ${altura}`);
    await capturar(p(), 'nova-recorrente-360');
    await p().keyboard.press('Escape');
  });

  it('nenhum erro do Angular', () => assert.deepEqual(n.erros, []));
});
