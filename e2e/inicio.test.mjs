// Início simples, Dashboard completo e ícone de informação (v1.20).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, esperarValor, limparBanco, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;
const regiao = (nome) => p().getByRole('region', { name: nome });
const texto = async (l) => (await l.innerText()).replace(/\s+/g, ' ');

before(async () => {
  await limparBanco();
  b = await abrirNavegador();
  await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
});
after(async () => b?.navegador.close());

describe('Início e Dashboard', () => {
  it('prepara: conta com R$ 1.000, entrada e gastos', async () => {
    await entrarComo(p(), 'dono@teste.local', '/configuracao');
    const contas = p().locator('app-passo-contas');
    await contas.getByLabel('Saldo (R$)').first().fill('1.000,00');
    await preencher(contas, 'Dia do fechamento', '3');
    await preencher(contas, 'Dia do vencimento', '10');
    await contas.getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-categorias').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-perfil').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().getByRole('button', { name: 'Concluir agora' }).click();
    await p().waitForURL('**/painel');
    const csv = 'data;descricao;valor\n20/12/2026;Recebido;2000,00\n20/12/2026;Mercado;-500,00\n';
    await p().goto(`${URL_APP}/importar`);
    await p().locator('input[type=file]').setInputFiles({ name: 'e.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await p().getByRole('button', { name: /Importar 2 selecionado/ }).click();
    await esperarValor(async () => (await documentosNoEmulador('lancamentos')).length, (n) => n === 2);
  });

  it('Início mostra só o essencial', async () => {
    await p().goto(`${URL_APP}/painel`);
    const mes = regiao('Este mês');
    await mes.waitFor();
    assert.match(await texto(mes), /Dezembro de 2026.*Entra ?\+?R\$ 2\.000,00 Sai R\$ 500,00 Deve sobrar R\$ 1\.500,00 25% do que entra no mês já tem destino/i);
    assert.equal(await p().getByText('Taxa de poupança').count(), 0);
    assert.equal(await p().getByText('Sugestão do aporte').count(), 0);
    await capturar(p(), 'v120-inicio');
  });

  it('ícone de informação explica, fecha com Esc e devolve o foco', async () => {
    const i = p().getByRole('button', { name: 'O que é: Seguro para gastar' });
    await i.click();
    const cartao = p().getByRole('dialog', { name: 'Seguro para gastar' });
    await cartao.getByText('Como é calculado:').waitFor();
    await capturar(p(), 'v120-info');
    await esperarValor(() => cartao.evaluate((e) => e === document.activeElement), Boolean);
    await p().keyboard.press('Escape');
    await cartao.waitFor({ state: 'detached' });
    assert.ok(await i.evaluate((e) => e === document.activeElement));
    await i.click();
    await cartao.getByRole('button', { name: 'Entendi' }).click();
    await cartao.waitFor({ state: 'detached' });
  });

  it('Dashboard: o patrimônio é a soma das partes, e todo ícone abre inteiro no celular', async () => {
    await p().getByRole('link', { name: /Ver tudo no Dashboard/ }).click();
    const patrimonio = regiao('Patrimônio');
    await patrimonio.waitFor();
    // todos os avisos, separados por gravidade, sem "Ver todos"
    const atencao = regiao('Atenção');
    await atencao.getByText(/^Bom saber \(\d+\)$/).waitFor();
    await atencao.getByText('Você ainda não baixou nenhuma cópia dos dados.').waitFor();
    assert.equal(await atencao.getByRole('button', { name: /Ver todos/ }).count(), 0);
    assert.match(await texto(patrimonio), /Patrimônio líquido ?R\$ /);
    const valores = (await patrimonio.locator('li .valor').allInnerTexts()).map((t) => Number(t.replace('−', '-').replace(/[^\d-]/g, '')));
    const total = valores.pop();
    assert.equal(valores.reduce((s, v) => s + v, 0), total);
    await p().setViewportSize({ width: 390, height: 844 });
    const icones = p().getByRole('button', { name: /^O que é: / });
    const n = await icones.count();
    assert.ok(n >= 9, `${n} ícones`);
    for (let k = 0; k < n; k++) {
      await icones.nth(k).click();
      const c = await p().getByRole('dialog').boundingBox();
      assert.ok(c.x >= 0 && c.x + c.width <= 390 && c.y >= 0 && c.y + c.height <= 844, `ícone ${k}: ${JSON.stringify(c)}`);
      await p().getByRole('button', { name: 'Entendi' }).click();
    }
    assert.deepEqual(b.erros, []);
  });
});
