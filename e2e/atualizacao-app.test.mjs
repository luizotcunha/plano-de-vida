// Andamento da atualização do app Android (a ponte nativa e o GitHub são simulados).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;
const avisar = (etapa, porcentagem, baixado = 0, total = 0) => p().evaluate((x) => window.__progresso(x), { etapa, porcentagem, baixado, total });
const responder = (ok, erro) => p().evaluate(([o, e]) => { const x = window.__chamadas.shift(); o ? x.resolver({}) : x.rejeitar(e); }, [ok, erro]);
const chamadas = () => p().evaluate(() => window.__chamadas.map((c) => c.metodo));
const barra = () => p().getByRole('progressbar', { name: 'Andamento da atualização' });

before(async () => {
  b = await abrirNavegador({ viewport: { width: 390, height: 844 } });
  await p().route('https://api.github.com/**', (r) =>
    r.fulfill({ json: { tag_name: 'v99.0.0', assets: [{ name: 'plano-de-vida-99.0.0.apk', browser_download_url: 'https://github.com/x.apk', digest: `sha256:${'a'.repeat(64)}` }] } }),
  );
  await b.contexto.addInitScript(() => {
    window.__chamadas = [];
    window.CapacitorCustomPlatform = { name: 'android' };
    const metodos = (nomes) => nomes.map((name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' }));
    window.Capacitor = {
      PluginHeaders: [
        { name: 'Atualizador', methods: metodos(['addListener', 'removeListener', 'baixar', 'instalar']) },
        { name: 'Recebidos', methods: metodos(['addListener', 'removeListener']) },
        { name: 'Notificacoes', methods: metodos(['addListener', 'removeListener', 'estado', 'configurar', 'pegar', 'confirmar']) },
        { name: 'App', methods: metodos(['addListener', 'removeListener', 'getInfo', 'minimizeApp']) },
        { name: 'LocalNotifications', methods: metodos(['addListener', 'removeListener', 'getPending', 'cancel', 'schedule', 'createChannel', 'checkPermissions']) },
      ],
      nativePromise: (plugin, metodo) =>
        plugin === 'Atualizador'
          ? new Promise((resolver, rejeitar) => window.__chamadas.push({ metodo, resolver, rejeitar }))
          : Promise.resolve(metodo === 'getInfo' ? { version: '0.0.0' } : { notifications: [] }),
      nativeCallback: async (plugin, _, __, ouvir) => {
        if (plugin === 'Atualizador') window.__progresso = ouvir;
        return '1';
      },
    };
  });
  await p().goto(`${URL_APP}/entrar`);
});
after(async () => b?.navegador.close());

describe('Atualização do app Android', () => {
  it('mostra o download em porcentagem e MB', async () => {
    await p().getByText('Baixando a versão 99.0.0…').waitFor();
    await avisar('baixando', 45, 1_887_437, 4_194_304);
    await p().getByText('Baixando a versão 99.0.0: 45% (1,8 de 4,0 MB)').waitFor();
    assert.equal(await barra().getAttribute('aria-valuenow'), '45');
    await capturar(p(), 'v127-baixando');
    await avisar('conferindo', -1);
    await p().getByText('Conferindo o arquivo baixado…').waitFor();
  });

  it('download que falha explica e deixa tentar de novo', async () => {
    await responder(false, { message: 'caiu' });
    await p().getByText('O download da versão 99.0.0 parou. Confira a internet.').waitFor();
    await p().getByRole('button', { name: 'Tentar de novo', exact: true }).click();
    await p().getByText('Baixando a versão 99.0.0…').waitFor();
    await p().waitForFunction(() => window.__chamadas.length === 1);
    await responder(true);
    await p().getByText('Versão 99.0.0 pronta.').waitFor();
  });

  it('instalação: porcentagem, confirmação do Android e nova tentativa', async () => {
    await p().getByRole('button', { name: 'Atualizar', exact: true }).click();
    await avisar('instalando', 80);
    await p().getByText('Instalando a versão 99.0.0: 80%. O app fecha sozinho').waitFor();
    assert.equal(await p().getByRole('button', { name: 'Tentar de novo', exact: true }).count(), 0);
    await avisar('confirmar', -1);
    await p().getByText('Falta confirmar na janela do Android.').waitFor();
    await capturar(p(), 'v127-confirmar');
    await p().getByRole('button', { name: 'Tentar de novo', exact: true }).click();
    await p().waitForFunction(() => window.__chamadas.length === 2);
    assert.deepEqual(await chamadas(), ['instalar', 'instalar']);
    // A tentativa antiga termina cancelada e não mexe na nova.
    await responder(false, { code: 'CANCELADA', message: 'Instalação recomeçada.' });
    await avisar('instalando', 90);
    await p().getByText('Instalando a versão 99.0.0: 90%').waitFor();
    await responder(false, { message: 'O Android recusou a instalação: sem espaço' });
    await p().getByText('O Android recusou a instalação: sem espaço').waitFor();
    await p().getByRole('button', { name: 'Atualizar', exact: true }).waitFor();
    assert.deepEqual(b.erros, []);
  });
});
