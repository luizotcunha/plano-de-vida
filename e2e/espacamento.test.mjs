// Nenhuma tela passa da largura do celular e nada importante fica atrás das barras do Android.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, URL_APP } from './util.mjs';

const TELAS = ['painel', 'dashboard', 'meus-numeros', 'lancar', 'extrato', 'cartoes', 'projecao', 'configuracao', 'previsao', 'recorrencias', 'regras', 'importar', 'calculadoras', 'gastos', 'planejar', 'metas', 'lixeira', 'ajustes', 'relatar'];
const CALCULADORAS = ['aportes', 'investimentos', 'independencia', 'reserva', 'avista', 'financiar', 'dividas', 'poder', 'desafio'].map((c) => `calculadoras?c=${c}`);
const [RELOGIO, NAVEGACAO] = [36, 44];

let n;
const p = () => n.pagina;
const ir = async (rota) => {
  await p().evaluate((r) => {
    history.pushState(null, '', `/${r}`);
    dispatchEvent(new PopStateEvent('popstate', { state: null }));
  }, rota);
  await p().waitForTimeout(250);
};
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
  it('nenhuma tela passa da largura', async () => {
    const vazam = [];
    for (const rota of [...TELAS, ...CALCULADORAS]) {
      await ir(rota);
      const fora = await p().evaluate(() =>
        [...document.querySelectorAll('main *')]
          .filter((e) => !e.closest('.rolagem, .menu.compacto, mat-icon, svg') && e.getBoundingClientRect().width && e.getBoundingClientRect().right > innerWidth + 1)
          .map((e) => `${e.tagName}.${e.className}`)
          .slice(0, 2),
      );
      if (fora.length) vazam.push(`${rota}: ${fora}`);
    }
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
    const altura = await p().locator('mat-dialog-container mat-button-toggle-group').evaluate((e) => e.offsetHeight);
    assert.ok(altura >= 36, `altura ${altura}`);
    await capturar(p(), 'nova-recorrente-360');
    await p().keyboard.press('Escape');
  });

  it('nenhum erro do Angular', () => assert.deepEqual(n.erros, []));
});
