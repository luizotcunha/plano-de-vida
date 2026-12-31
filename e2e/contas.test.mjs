// Exemplo, conta por e-mail, primeiro uso, relato e exclusão da conta.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, esperarValor, limparBanco, PROJETO, URL_APP } from './util.mjs';

const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'}`;
const EMAIL = 'pessoa.nova@teste.local';
const SENHA = 'senha-boa-123';
let n;
const p = () => n.pagina;
const meus = async (colecao) => (await documentosNoEmulador(colecao)).filter((d) => d.caminho.includes('/usuarios/'));

before(async () => {
  await limparBanco();
  await fetch(`${AUTH}/emulator/v1/projects/${PROJETO}/accounts`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  n = await abrirNavegador();
});
after(async () => n?.navegador.close());

async function entrarComSenha(senha) {
  await p().getByRole('button', { name: 'Entrar com e-mail' }).click();
  await p().getByLabel('E-mail').fill(EMAIL);
  await p().getByLabel('Senha').fill(senha);
  await p().getByRole('button', { name: 'Entrar', exact: true }).click();
}

describe('Contas de outras pessoas', () => {
  it('privacidade e termos abrem sem login', async () => {
    await p().goto(`${URL_APP}/entrar`);
    await p().getByRole('link', { name: 'política de privacidade' }).click();
    await p().getByRole('heading', { name: 'Política de privacidade' }).waitFor();
    await capturar(p(), 'contas-privacidade');
    await p().getByRole('link', { name: 'Termos de uso' }).click();
    await p().getByRole('heading', { name: 'Termos de uso' }).waitFor();
  });

  it('exemplo: funciona sem conta e não grava nada no servidor', async () => {
    await p().goto(`${URL_APP}/entrar`);
    await capturar(p(), 'contas-entrar');
    await p().getByRole('button', { name: 'Ver com dados de exemplo' }).click();
    await p().getByText('Você está vendo dados de exemplo.').waitFor();
    await p().getByText('Seguro para gastar').first().waitFor();
    await p().getByText('Alimentação').first().waitFor();
    await capturar(p(), 'contas-exemplo');
    await p().getByRole('link', { name: 'Recorrentes' }).click();
    await p().getByText('Aluguel').first().waitFor();
    await p().getByRole('link', { name: 'Ajustes' }).click();
    await p().getByText('Conta de exemplo').waitFor();
    assert.equal(await p().getByRole('link', { name: /Excluir minha conta/ }).count(), 0);
    await p().getByRole('button', { name: 'Sair do exemplo' }).click();
    await p().waitForURL('**/entrar');
    assert.equal((await meus('lancamentos')).length + (await meus('contas')).length, 0);
  });

  it('criar conta: só entra depois de confirmar o e-mail', async () => {
    await p().getByRole('button', { name: 'Entrar com e-mail' }).click();
    await p().getByRole('button', { name: 'Criar uma conta' }).click();
    await p().getByLabel('E-mail').fill(EMAIL);
    await p().getByLabel('Senha').fill('curta');
    await p().getByRole('button', { name: 'Criar conta' }).click();
    await p().getByText('Use uma senha com pelo menos 8 caracteres.').waitFor();
    await p().getByLabel('Senha').fill(SENHA);
    await p().getByRole('button', { name: 'Criar conta' }).click();
    await p().getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor();
    await p().getByRole('button', { name: 'Já confirmei' }).click();
    await p().getByText('Ainda não apareceu a confirmação.').waitFor();
    await p().goto(`${URL_APP}/painel`);
    await p().getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor();

    const { oobCodes } = await (await fetch(`${AUTH}/emulator/v1/projects/${PROJETO}/oobCodes`)).json();
    await fetch(oobCodes.filter((o) => o.email === EMAIL && o.requestType === 'VERIFY_EMAIL').at(-1).oobLink);
    // preferência antiga, de quando era uma só por aparelho
    await p().evaluate(() => localStorage.setItem('meus-numeros-ajustes', '{"x":1}'));
    await p().getByRole('button', { name: 'Já confirmei' }).click();
    await p().getByRole('heading', { name: 'Vamos começar' }).waitFor();
  });

  it('primeiro uso em uma tela: conta, salário e cartão', async () => {
    await p().getByRole('link', { name: /Começar/ }).click();
    await p().getByLabel('Saldo de hoje (R$)').fill('1.500,00');
    await p().getByLabel('Recebo um valor fixo todo mês').check();
    await p().getByLabel('Valor que cai na conta (R$)').fill('3.000,00');
    await p().getByLabel('Uso cartão de crédito').check();
    await p().getByLabel('Fatura aberta hoje (R$)').fill('200,00');
    await capturar(p(), 'contas-comecar');
    await p().getByRole('button', { name: 'Começar a usar' }).click();
    await p().getByText('Seguro para gastar').first().waitFor();
    const contas = await esperarValor(() => meus('contas'), (d) => d.length === 2);
    assert.deepEqual(contas.map((c) => c.campos.tipo.stringValue).sort(), ['cartao', 'conta']);
    const [perfil] = (await meus('config')).filter((d) => d.caminho.endsWith('/perfil'));
    assert.equal(perfil.campos.configuracao.mapValue.fields.concluida.booleanValue, true);
    assert.equal((await meus('categorias')).length, 16);
    assert.equal((await meus('recorrencias'))[0].campos.valor.integerValue, '300000');
    await p().goto(`${URL_APP}/comecar`);
    await p().getByText('Sua conta já está configurada.').waitFor();
  });

  it('preferências ficam separadas por conta', async () => {
    const chaves = await p().evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('meus-numeros-ajustes')));
    assert.equal(chaves.length, 1);
    assert.match(chaves[0], /^meus-numeros-ajustes:.+/);
  });

  it('relatar problema: chega ao dono, que pode apagar', async () => {
    await p().goto(`${URL_APP}/relatar`);
    await p().getByLabel('Descrição').fill('O botão não funciona');
    await p().getByRole('button', { name: 'Enviar' }).click();
    await p().getByText('Recebemos seu relato.').waitFor();
    const dono = await abrirNavegador();
    try {
      await entrarComo(dono.pagina, 'dono@teste.local', '/usuarios');
      const lista = dono.pagina.getByRole('list', { name: 'Relatos' });
      await lista.getByText('O botão não funciona').waitFor();
      await lista.getByRole('button', { name: 'Resolvido, apagar' }).click();
      await lista.getByText('Nenhum relato.').waitFor();
      assert.equal((await documentosNoEmulador('relatos')).length, 0);
      assert.deepEqual(dono.erros, []);
    } finally {
      await dono.navegador.close();
    }
  });

  it('excluir a conta apaga tudo no servidor, no aparelho e no login', async () => {
    await p().getByRole('button', { name: 'Enviar outro' }).click();
    await p().getByLabel('Descrição').fill('Este some com a conta');
    await p().getByRole('button', { name: 'Enviar' }).click();
    await p().getByText('Recebemos seu relato.').waitFor();
    await p().goto(`${URL_APP}/ajustes`);
    await p().getByRole('link', { name: /Excluir minha conta/ }).click();
    const excluir = p().getByRole('button', { name: 'Excluir para sempre' });
    await p().getByLabel('Sua senha').fill('errada-123');
    assert.equal(await excluir.isDisabled(), true);
    await p().getByLabel(/Digite EXCLUIR/).fill('excluir');
    await capturar(p(), 'contas-excluir');
    await excluir.click();
    await p().getByText(/não conferem/).waitFor();
    assert.equal((await meus('contas')).length, 2, 'senha errada não apaga nada');

    await p().getByLabel('Sua senha').fill(SENHA);
    await excluir.click();
    await p().getByRole('heading', { name: 'Conta excluída' }).waitFor();
    for (const c of ['config', 'contas', 'categorias', 'lancamentos', 'recorrencias', 'historicoPatrimonio']) assert.equal((await meus(c)).length, 0, c);
    assert.equal((await documentosNoEmulador('relatos')).length, 0);
    assert.deepEqual((await documentosNoEmulador('diretorio')).map((d) => d.campos.email.stringValue), ['dono@teste.local']);
    const sobrou = await p().evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cursor:') || k.startsWith('meus-numeros')));
    assert.deepEqual(sobrou, []);

    await p().getByRole('button', { name: 'Fechar' }).click();
    await p().waitForURL('**/entrar');
    await entrarComSenha(SENHA);
    await p().getByText(/não conferem/).waitFor();
  });

  it('nenhum erro do Angular', () => assert.deepEqual(n.erros, []));
});
