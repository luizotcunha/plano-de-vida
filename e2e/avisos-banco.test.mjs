// Avisos do banco no Android: sugestões no Início e a coleta do dono (a ponte nativa é simulada no Chrome).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, esperarValor, limparBanco, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;
const FATURA = 'O valor vai entrar na próxima fatura do seu Cartão Mercado Pago.';

before(async () => {
  await limparBanco();
  b = await abrirNavegador({ viewport: { width: 390, height: 844 } });
  await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
  await p().route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
});
after(async () => b?.navegador.close());

/** A partir da próxima página, o app acha que está no Android. A fila fica no sessionStorage. */
async function virarAndroid() {
  await b.contexto.addInitScript(() => {
    const ler = (k, padrao) => JSON.parse(sessionStorage.getItem(k) ?? JSON.stringify(padrao));
    const gravar = (k, v) => sessionStorage.setItem(k, JSON.stringify(v));
    let ouvir = () => {};
    window.__avisar = (titulo, texto, app = 'com.mercadopago.wallet') => {
      const id = ler('proximo', 1);
      gravar('proximo', id + 1);
      gravar('fila', [...ler('fila', []), { id, app, nomeApp: 'App', titulo, texto, categoria: '', quando: Date.now() }]);
      ouvir({});
    };
    window.__ligarAcesso = () => gravar('acesso', true);
    const notificacoes = {
      estado: () => ({ acesso: ler('acesso', false) }),
      abrirAcesso: () => gravar('abriuAcesso', true),
      configurar: (o) => gravar('modo', o.modo),
      pegar: (o) => ({ itens: ler('fila', []).slice(0, o.limite) }),
      confirmar: (o) => ler('presa', false) || gravar('fila', ler('fila', []).filter((i) => i.id > o.ate)),
    };
    window.CapacitorCustomPlatform = { name: 'android' };
    const metodos = (nomes) => ['addListener', 'removeListener', ...nomes].map((name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' }));
    window.Capacitor = {
      PluginHeaders: [
        { name: 'Notificacoes', methods: metodos(Object.keys(notificacoes)) },
        { name: 'Recebidos', methods: metodos([]) },
        { name: 'Atualizador', methods: metodos([]) },
        { name: 'App', methods: metodos(['getInfo', 'minimizeApp']) },
        { name: 'LocalNotifications', methods: metodos(['getPending', 'cancel', 'schedule', 'createChannel', 'checkPermissions']) },
      ],
      nativePromise: async (plugin, m, o) =>
        plugin === 'Notificacoes' ? (notificacoes[m](o) ?? {}) : m === 'getInfo' ? { version: '0.0.0' } : m === 'getPending' ? { notifications: [] } : {},
      nativeCallback: async (plugin, _, __, f) => {
        if (plugin === 'Notificacoes') ouvir = f;
        return '1';
      },
    };
  });
}
const avisar = (...a) => p().evaluate((x) => window.__avisar(...x), a);
const guardado = (k) => p().evaluate((x) => JSON.parse(sessionStorage.getItem(x)), k);
const sugestoes = () => p().getByRole('region', { name: 'Lançamentos sugeridos' });
const chave = (nome) => p().getByRole('switch', { name: nome });

describe('Avisos do banco', () => {
  it('prepara a conta', async () => {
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
    await virarAndroid();
  });

  it('desligado de início; ligar pede o acesso do Android', async () => {
    await p().goto(`${URL_APP}/ajustes`);
    await chave('Sugerir lançamentos pelos avisos do banco').waitFor();
    await avisar('Você pagou R$ 77,00 a Loja Antiga', FATURA);
    assert.equal(await guardado('modo'), 'nada');
    await p().evaluate(() => sessionStorage.removeItem('fila'));
    await chave('Sugerir lançamentos pelos avisos do banco').click();
    await p().getByText('Falta liberar o acesso').waitFor();
    assert.equal(await guardado('abriuAcesso'), true);
    assert.equal(await guardado('modo'), 'bancos');
    await capturar(p(), 'v129-ajustes');
    await p().evaluate(() => window.__ligarAcesso());
  });

  it('mostra só as compras, lança com confirmação e ignora', async () => {
    await p().goto(`${URL_APP}/painel`);
    await p().getByText('Contas').first().waitFor();
    await avisar('Você pagou R$ 10,99 a FARMACIA EXEMPLO', FATURA);
    await avisar('Você ganhou R$ 0,05 de cashback', 'Continue usando seu Cartão');
    await avisar('Saldo insuficiente na sua conta', 'Deposite dinheiro e pague R$ 848,85 para Mercado');
    await avisar('Você pagou R$ 20,00 a Loja Dois', FATURA);
    await sugestoes().getByText('2 lançamentos sugeridos').waitFor();
    await capturar(p(), 'v129-sugestoes');
    assert.equal((await documentosNoEmulador('lancamentos')).length, 0);

    await sugestoes().getByRole('listitem', { name: 'FARMACIA EXEMPLO' }).getByRole('button', { name: 'Lançar' }).click();
    await p().getByText('Lançado.').waitFor();
    await sugestoes().getByText('1 lançamento sugerido').waitFor();
    await sugestoes().getByRole('button', { name: 'Ignorar' }).click();
    await sugestoes().waitFor({ state: 'detached' });
    const l = await esperarValor(() => documentosNoEmulador('lancamentos'), (d) => d.length === 1);
    assert.equal(l.length, 1);
    assert.deepEqual(await guardado('fila'), []);
    // Sem a opção do dono, nenhum aviso vai para o servidor.
    assert.equal((await documentosNoEmulador('notificacoes')).length, 0);
  });

  it('avisa quando parece repetido, e a sugestão continua depois de reabrir', async () => {
    await avisar('Você pagou R$ 10,99 a FARMACIA EXEMPLO', FATURA);
    await sugestoes().getByText(/Parece já lançado/).waitFor();
    await p().reload();
    await sugestoes().getByText(/Parece já lançado/).waitFor();
    await sugestoes().getByRole('button', { name: 'Ignorar' }).click();
  });

  it('dono: guarda todos os avisos no servidor, sem códigos, e apaga', async () => {
    await p().goto(`${URL_APP}/ajustes`);
    await chave('Guardar todos os avisos do celular no servidor').click();
    await esperarValor(() => guardado('modo'), (m) => m === 'todas');
    await avisar('Seu código é 123456', 'Não compartilhe', 'com.exemplo.sms');
    const d = await esperarValor(() => documentosNoEmulador('notificacoes'), (x) => x.length === 1);
    assert.match(JSON.stringify(d), /com\.exemplo\.sms/);
    assert.doesNotMatch(JSON.stringify(d), /123456/);
    await p().getByText(/1 aviso\(s\) enviados/).waitFor();
    assert.deepEqual(await guardado('fila'), []);
    await p().getByRole('button', { name: 'Apagar avisos guardados' }).click();
    await p().getByText('Avisos apagados do servidor.').waitFor();
    assert.equal((await documentosNoEmulador('notificacoes')).length, 0);
  });

  it('se a fila do aparelho não anda, envia uma vez só e para', async () => {
    let envios = 0;
    const contar = (r) => { if (r.method() === 'POST' && (r.postData() ?? '').includes('com.exemplo.presa')) envios++; };
    p().on('request', contar);
    await p().evaluate(() => sessionStorage.setItem('presa', 'true'));
    await avisar('Aviso preso', 'texto', 'com.exemplo.presa');
    await p().getByText(/a fila do aparelho não avançou/).waitFor();
    await avisar('Outro', 'texto', 'com.exemplo.presa');
    await esperarValor(() => documentosNoEmulador('notificacoes'), (x) => x.length === 2);
    await p().waitForTimeout(1500);
    p().off('request', contar);
    assert.equal(envios, 2);
    await p().getByText(/2 aviso\(s\) enviados/).waitFor();
    await p().evaluate(() => { sessionStorage.removeItem('presa'); sessionStorage.removeItem('fila'); });
  });

  it('quem não é o dono não vê a opção de guardar', async () => {
    await p().locator('strong', { hasText: 'Sincronizado' }).waitFor(); // senão o app pergunta antes de sair
    await p().getByRole('button', { name: /^Sair/ }).first().click();
    await p().waitForURL('**/entrar');
    await esperarValor(() => guardado('modo'), (m) => m === 'nada');
    await entrarComo(p(), 'outra@teste.local');
    await p().goto(`${URL_APP}/ajustes`);
    await chave('Sugerir lançamentos pelos avisos do banco').waitFor();
    assert.equal(await chave('Guardar todos os avisos do celular no servidor').count(), 0);
    assert.deepEqual(b.erros, []);
  });
});
