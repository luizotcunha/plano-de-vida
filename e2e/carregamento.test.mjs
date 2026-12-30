// Carregamento: aparelho novo com servidor lento, sem internet e troca de tela.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, esperarValor, limparBanco, PROJETO, URL_APP } from './util.mjs';

const b = [];
const erros = () => b.flatMap((x) => x.erros);
const novo = async (opcoes) => {
  const x = await abrirNavegador(opcoes);
  b.push(x);
  return x;
};
const EMULADOR = new RegExp(`/google\\.firestore\\.v1\\.Firestore/Listen/|/${PROJETO}/.*Listen`);
/** Segura as respostas do banco até soltar(). */
async function segurarBanco(contexto) {
  let soltar;
  const solto = new Promise((r) => (soltar = r));
  await contexto.route(EMULADOR, async (rota) => {
    await solto;
    await rota.continue().catch(() => {});
  });
  return async () => {
    soltar();
    await contexto.unroute(EMULADOR);
  };
}
const pilula = (p) => p.locator('app-aviso-atividade');

before(async () => {
  await limparBanco();
  const { pagina } = await novo();
  await entrarComo(pagina, 'dono@teste.local');
  await pagina.getByRole('button', { name: 'Criar registro de teste' }).click();
  await esperarValor(() => documentosNoEmulador('categorias'), (d) => d.length === 1);
});
after(async () => Promise.all(b.map((x) => x.navegador.close())));

describe('Carregamento', () => {
  it('aparelho novo com servidor lento: esqueleto e "Buscando…", nunca "vazio"', async () => {
    const { contexto, pagina: p } = await novo();
    const soltar = await segurarBanco(contexto);
    await entrarComo(p, 'dono@teste.local', '/painel');
    await p.locator('[data-tela="painel"]').waitFor();
    await pilula(p).getByText(/Buscando perfil/).waitFor();
    await pilula(p).getByText('0 de 10').waitFor();
    assert.equal(await p.getByText('Falta terminar a configuração inicial.').count(), 0);
    await capturar(p, 'carregando-painel');
    await p.getByRole('link', { name: 'Extrato', exact: true }).click();
    await p.locator('[data-tela="extrato"]').waitFor();
    await capturar(p, 'carregando-extrato');
    await p.getByRole('link', { name: 'Cartões', exact: true }).click();
    await p.locator('[data-tela="cartoes"]').waitFor();
    await capturar(p, 'carregando-cartoes');
    // passou de 8 s: explica
    await p.getByText('O servidor está demorando para responder').waitFor({ timeout: 12000 });
    await capturar(p, 'carregando-demora');
    await soltar();
    await p.locator('app-esqueleto-tela').waitFor({ state: 'detached', timeout: 30000 });
    await pilula(p).waitFor({ state: 'detached' });
    await p.goto(`${URL_APP}/ajustes`);
    await p.getByText('1 registro(s) de teste.').waitFor();
  });

  it('aparelho novo sem internet: explica e carrega sozinho quando ela volta', async () => {
    const { contexto, pagina: p } = await novo({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    const soltar = await segurarBanco(contexto);
    await entrarComo(p, 'dono@teste.local', '/painel');
    await p.locator('app-esqueleto-tela').waitFor();
    await capturar(p, 'carregando-celular');
    await contexto.setOffline(true);
    await p.getByText('Falta internet para buscar seus dados').waitFor();
    await capturar(p, 'carregando-sem-internet');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'cabe na largura');
    await contexto.setOffline(false);
    await soltar();
    await p.getByText('Falta terminar a configuração inicial.').waitFor({ timeout: 40000 });
    await p.locator('.sem-resposta').waitFor({ state: 'detached' });
  });

  it('aparelho que já carregou: reabre sem esqueleto, mesmo com o servidor lento', async () => {
    const { contexto, pagina: p } = b[0];
    const soltar = await segurarBanco(contexto);
    await p.addInitScript(() => {
      window.__viu = false;
      new MutationObserver(() => (window.__viu ||= !!document.querySelector('app-esqueleto-tela'))).observe(document, { childList: true, subtree: true });
    });
    await p.reload();
    await p.getByText('1 registro(s) de teste.').waitFor();
    await p.waitForTimeout(600);
    assert.equal(await p.evaluate(() => window.__viu), false);
    assert.equal(await p.locator('#abertura').count(), 0, 'abertura saiu');
    await soltar();
  });

  it('abertura aparece antes do app', async () => {
    const { contexto, pagina: p } = await novo();
    await contexto.route(/main[^/]*\.js/, () => {}); // nunca responde
    await p.goto(URL_APP, { waitUntil: 'commit' });
    await p.locator('#abertura').getByText('Carregando o app…').waitFor();
    assert.equal(await p.getByRole('button', { name: 'Tentar de novo' }).count(), 0);
    await capturar(p, 'abertura');
  });

  it('nenhum erro do Angular', () => assert.deepEqual(erros(), []));
});
