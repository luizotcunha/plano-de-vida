// Página de apresentação: só na web e sem login.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, entrarComo, esperarValor, limparBanco, URL_APP } from './util.mjs';

let n;
const p = () => n.pagina;
const titulo = () => p().getByRole('heading', { name: /Quanto dá para gastar/ });
before(async () => {
  await limparBanco();
  n = await abrirNavegador();
});
after(async () => n?.navegador.close());

describe('Página de apresentação', () => {
  it('sem login, abre em "/" e faz a conta', async () => {
    await p().goto(URL_APP);
    await titulo().waitFor();
    assert.equal(new URL(p().url()).pathname, '/');
    const conta = p().getByRole('region', { name: 'Experimente a conta' });
    await conta.getByText(/R\$\s62/).waitFor();
    await conta.getByLabel(/O salário cai em/).fill('1');
    await conta.getByText(/R\$\s750/).first().waitFor();
    await conta.getByLabel(/Contas até lá/).fill('2000');
    await conta.getByText(/Faltam R\$\s200/).waitFor();
  });

  it('cabe na tela, do celular ao computador, com as imagens carregadas', async () => {
    for (const [largura, altura] of [[360, 740], [768, 1000], [1280, 900]]) {
      await p().setViewportSize({ width: largura, height: altura });
      await p().goto(URL_APP);
      await titulo().waitFor();
      await p().locator('.pequena img').scrollIntoViewIfNeeded(); // só carrega ao chegar perto
      assert.equal(await p().evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `rolagem lateral em ${largura}`);
      const semCarregar = () => p().evaluate(() => [...document.images].filter((i) => i.offsetParent && !i.naturalWidth).map((i) => i.src));
      const quebradas = await esperarValor(semCarregar, (l) => !l.length);
      assert.deepEqual(quebradas, []);
      await p().evaluate(() => scrollTo(0, 0));
      await capturar(p(), `landing-${largura}`);
    }
    await p().emulateMedia({ colorScheme: 'dark' });
    await capturar(p(), 'landing-escuro');
    await p().emulateMedia({ colorScheme: null });
  });

  it('leva ao exemplo e ao login', async () => {
    await p().getByRole('button', { name: 'Ver com dados de exemplo' }).click();
    await p().getByText('Você está vendo dados de exemplo.').waitFor();
    await p().goto(URL_APP);
    await p().getByRole('link', { name: 'Entrar', exact: true }).click();
    await p().getByRole('button', { name: 'Entrar com Google' }).waitFor();
  });

  it('com login, "/" abre o app', async () => {
    await entrarComo(p(), 'visita@teste.local', '/');
    await p().waitForURL('**/painel');
    assert.equal(await titulo().count(), 0);
  });

  it('instalado como app, vai direto ao login', async () => {
    const app = await abrirNavegador();
    try {
      await app.contexto.addInitScript(() => {
        const original = window.matchMedia.bind(window);
        window.matchMedia = (q) => (q.includes('standalone') ? { ...original('all'), matches: true } : original(q));
      });
      await app.pagina.goto(URL_APP);
      await app.pagina.waitForURL('**/entrar');
    } finally {
      await app.navegador.close();
    }
  });

  it('nenhum erro do Angular', () => assert.deepEqual(n.erros, []));
});
