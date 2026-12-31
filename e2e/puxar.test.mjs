// Puxar para atualizar no app do Android (ponte nativa simulada; toque de verdade pelo Chrome).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, esperarValor, FIRESTORE, limparBanco, preencher, URL_APP } from './util.mjs';

let b, cdp;
let consultasDeVersao = 0;
const p = () => b.pagina;
const altura = () => p().locator('app-puxar-atualizar').evaluate((e) => e.getBoundingClientRect().height);
const toque = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
async function puxar(ate, { soltar = true, x = 195, de = 200 } = {}) {
  await toque('touchStart', x, de);
  for (let i = 1; i <= 8; i++) await toque('touchMove', x, de + ((ate - de) * i) / 8);
  if (soltar) await toque('touchEnd');
}
/** Muda no servidor com data antiga: só uma leitura completa traz. */
async function renomearConta(nome) {
  const c = (await documentosNoEmulador('contas')).find((d) => d.campos.tipo.stringValue === 'conta');
  await fetch(`${FIRESTORE}/v1/${c.caminho}?updateMask.fieldPaths=nome&updateMask.fieldPaths=atualizadoEm`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { nome: { stringValue: nome }, atualizadoEm: { timestampValue: '2020-01-01T00:00:00Z' } } }),
  });
}

before(async () => {
  await limparBanco();
  b = await abrirNavegador({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await p().route('https://api.github.com/**', (r) => (consultasDeVersao++, r.fulfill({ json: { tag_name: 'v0.0.1', assets: [] } })));
  cdp = await b.contexto.newCDPSession(p());
});
after(async () => b?.navegador.close());

describe('Puxar para atualizar', () => {
  it('no navegador o gesto não existe', async () => {
    await entrarComo(p(), 'dono@teste.local', '/configuracao');
    const contas = p().locator('app-passo-contas');
    await contas.getByLabel('Saldo (R$)').first().fill('2.000,00');
    await preencher(contas, 'Dia do fechamento', '3');
    await preencher(contas, 'Dia do vencimento', '10');
    await contas.getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-categorias').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-perfil').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().getByRole('button', { name: 'Concluir agora' }).click();
    await p().waitForURL('**/painel');
    await puxar(500, { soltar: false });
    assert.equal(await altura(), 0);
    await toque('touchEnd');
  });

  it('no Android: puxar pouco não atualiza; puxar bastante lê tudo de novo do servidor', async () => {
    await b.contexto.addInitScript(() => {
      window.CapacitorCustomPlatform = { name: 'android' };
      const metodos = ['addListener', 'removeListener', 'getInfo', 'getPending', 'cancel', 'schedule', 'createChannel', 'checkPermissions', 'minimizeApp'].map((name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' }));
      window.Capacitor = {
        PluginHeaders: ['Atualizador', 'Recebidos', 'Notificacoes', 'App', 'LocalNotifications'].map((name) => ({ name, methods: metodos })),
        nativePromise: async (_, m) => (m === 'getInfo' ? { version: '0.0.0' } : { notifications: [] }),
        nativeCallback: async () => '1',
      };
    });
    await p().goto(`${URL_APP}/painel`);
    await p().getByText('Conta corrente').first().waitFor();
    await renomearConta('Conta renomeada');
    await p().waitForTimeout(500);
    assert.equal(await p().getByText('Conta renomeada').count(), 0);

    await puxar(290);
    await esperarValor(altura, (h) => h === 0);
    assert.equal(await p().getByText('Tudo atualizado.').count(), 0);

    await puxar(380, { soltar: false });
    assert.equal(await altura(), 90);
    await capturar(p(), 'v128-puxando');
    await toque('touchEnd');
    await p().locator('app-puxar-atualizar').getByText('Atualizando').waitFor({ state: 'attached' });
    await p().getByText('Tudo atualizado.').waitFor();
    await p().getByText('Conta renomeada').first().waitFor();
    await esperarValor(altura, (h) => h === 0);
  });

  it('puxar de novo logo em seguida funciona e não repete a consulta de versão', async () => {
    const antes = consultasDeVersao;
    await p().getByText('Tudo atualizado.').waitFor({ state: 'detached' });
    await puxar(400);
    await p().getByText('Tudo atualizado.').waitFor();
    assert.equal(consultasDeVersao, antes);
  });

  it('com a tela rolada, de lado ou preenchendo um lançamento, não puxa', async () => {
    const rolar = (y) => p().locator('mat-sidenav-content').evaluate((e, v) => (e.scrollTop = v), y);
    await rolar(200);
    await puxar(400, { soltar: false });
    assert.equal(await altura(), 0);
    await toque('touchEnd');
    await rolar(0);
    await toque('touchStart', 60, 300);
    for (let i = 1; i <= 6; i++) await toque('touchMove', 60 + i * 40, 300 + i * 15);
    assert.equal(await altura(), 0);
    await toque('touchEnd');
    await p().goto(`${URL_APP}/lancar`);
    await p().getByLabel('Valor (R$)').waitFor();
    await puxar(500, { soltar: false });
    assert.equal(await altura(), 0);
    await toque('touchEnd');
  });

  it('sem internet avisa e solta a tela', async () => {
    await p().goto(`${URL_APP}/painel`);
    await p().getByText('Conta renomeada').first().waitFor();
    await b.contexto.setOffline(true);
    await puxar(400);
    await p().getByText('Sem internet. Mostrando o que está no aparelho.').waitFor();
    await esperarValor(altura, (h) => h === 0);
    await b.contexto.setOffline(false);
    assert.deepEqual(b.erros, []);
  });
});
