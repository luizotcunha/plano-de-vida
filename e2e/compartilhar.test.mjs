// Extrato ou fatura que chega pelo "Compartilhar" do Android (a ponte nativa é simulada no Chrome).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, limparBanco, pdfDeLinhas, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;

before(async () => {
  await limparBanco();
  b = await abrirNavegador({ viewport: { width: 390, height: 844 } });
  await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
  await p().route('https://api.github.com/**', (r) => r.fulfill({ status: 404, body: '{}' }));
});
after(async () => b?.navegador.close());

/** A partir da próxima página, o app acha que está no Android. */
async function virarAndroid() {
  await b.contexto.addInitScript(() => {
    const ouvintes = [];
    window.__compartilhar = (a) => ouvintes.forEach((f) => f(a));
    window.CapacitorCustomPlatform = { name: 'android' };
    const metodos = (nomes) => nomes.map((name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' }));
    window.Capacitor = {
      PluginHeaders: [
        { name: 'Recebidos', methods: metodos(['addListener', 'removeListener']) },
        { name: 'Notificacoes', methods: metodos(['addListener', 'removeListener', 'estado', 'configurar', 'pegar', 'confirmar']) },
        { name: 'Atualizador', methods: metodos(['addListener', 'removeListener']) },
        { name: 'App', methods: metodos(['addListener', 'removeListener', 'getInfo', 'minimizeApp']) },
        { name: 'LocalNotifications', methods: metodos(['addListener', 'removeListener', 'getPending', 'cancel', 'schedule', 'createChannel', 'checkPermissions']) },
        { name: 'FirebaseAuthentication', methods: metodos(['addListener', 'removeListener', 'signOut']) },
      ],
      nativePromise: async (_, m) => (m === 'getInfo' ? { version: '0.0.0' } : m === 'getPending' ? { notifications: [] } : {}),
      nativeCallback: async (plugin, _, __, ouvir) => {
        if (plugin === 'Recebidos') {
          ouvintes.push(ouvir);
          const guardado = sessionStorage.getItem('guardado');
          sessionStorage.removeItem('guardado');
          if (guardado) ouvir(JSON.parse(guardado));
        }
        return '1';
      },
    };
  });
}
const compartilhar = (a) => p().evaluate((x) => window.__compartilhar(x), a);
const base64 = (x) => Buffer.from(x).toString('base64');
const pdf = () =>
  base64(
    pdfDeLinhas(['EXTRATO DE CONTA', 'De 20-12-2026 al 20-12-2026', 'Saldo inicial: R$ 2.000,00', 'DETALHE DOS MOVIMENTOS', 'Data Descrição ID da operação Valor Saldo', '20-12-2026 Padaria 194244255001 R$ -50,00 R$ 1.950,00', 'Saldo final: R$ 1.950,00', 'Data de geração: 20-12-2026']),
  );

describe('Compartilhar com o app', () => {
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

  it('com o app fechado: abre direto na importação, sem lançar nada', async () => {
    await p().evaluate((a) => sessionStorage.setItem('guardado', JSON.stringify(a)), { nome: 'extrato.pdf', tipo: 'application/pdf', dados: pdf() });
    await p().goto(`${URL_APP}/`);
    await p().getByText(/extrato\.pdf.*1 novo\(s\)/).waitFor();
    assert.match(p().url(), /\/importar$/);
    await p().getByText('Tudo certo').waitFor();
    await capturar(p(), 'v126-compartilhar');
    assert.equal((await documentosNoEmulador('lancamentos')).length, 0);
  });

  it('com a tela de importar já aberta: troca pelo arquivo novo, mesmo sem nome nem tipo', async () => {
    const ofx = '<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261219<TRNAMT>-12.00<FITID>a1<MEMO>Farmácia</STMTTRN></BANKTRANLIST></OFX>';
    await compartilhar({ nome: '', tipo: 'application/octet-stream', dados: base64(ofx) });
    await p().getByText(/arquivo compartilhado.*OFX.*1 novo\(s\)/).waitFor();
    await p().getByText('Farmácia').first().waitFor();
    await compartilhar({ nome: '', tipo: '', dados: pdf() });
    await p().getByText(/arquivo compartilhado.*PDF.*1 novo\(s\)/).waitFor();
  });

  it('de outra tela, leva à importação; arquivo ruim vira aviso', async () => {
    await p().goto(`${URL_APP}/extrato`);
    await p().getByRole('heading', { name: 'Extrato', level: 1 }).waitFor();
    await compartilhar({ erro: 'grande' });
    await p().getByRole('alert').getByText(/grande demais/).waitFor();
    assert.match(p().url(), /\/importar$/);
    await compartilhar({ nome: 'foto.bin', tipo: 'application/octet-stream', dados: base64('isto não é um extrato') });
    await p().waitForFunction(() => { const t = document.querySelector('.erro')?.textContent ?? ''; return t && !t.includes('grande demais'); });
  });

  it('sem login: espera entrar e então abre o arquivo', async () => {
    await p().goto(`${URL_APP}/ajustes`);
    await p().locator('strong', { hasText: 'Sincronizado' }).waitFor(); // senão o app pergunta antes de sair
    await p().getByRole('button', { name: /^Sair/ }).first().click();
    await p().waitForURL('**/entrar');
    await compartilhar({ nome: 'extrato.pdf', tipo: 'application/pdf', dados: pdf() });
    await p().waitForTimeout(300);
    assert.match(p().url(), /\/entrar$/);
    await p().evaluate(() => window.__entrarComoTeste('dono@teste.local'));
    await p().getByText(/extrato\.pdf.*1 novo\(s\)/).waitFor();
    assert.deepEqual(b.erros, []);
  });
});
