// Importar (v1.18): PDF do Mercado Pago, conferência com o banco, pagamento de fatura em partes e categoria lembrada.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, escolherOpcao, esperarValor, janelaPronta, limparBanco, pdfDeLinhas, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;
const lancamentos = async () => (await documentosNoEmulador('lancamentos')).map((d) => d.campos);

before(async () => {
  await limparBanco();
  b = await abrirNavegador();
  await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
});
after(async () => b?.navegador.close());

const extrato = (linhas, final) =>
  pdfDeLinhas(['EXTRATO DE CONTA', 'De 20-12-2026 al 20-12-2026', 'Saldo inicial: R$ 2.000,00', 'DETALHE DOS MOVIMENTOS', 'Data Descrição ID da operação Valor Saldo', ...linhas, `Saldo final: R$ ${final}`, 'Data de geração: 20-12-2026']);
const escolherPdf = (buffer) => p().locator('input[type=file]').setInputFiles({ name: 'extrato.pdf', mimeType: 'application/pdf', buffer });
const reais = (t) => t.replace(/\s+/g, ' ');

async function compra(valor, descricao) {
  await p().goto(`${URL_APP}/lancar`);
  await p().getByLabel('Valor (R$)').fill(valor);
  await escolherOpcao(p(), 'Conta', 'Cartão');
  await p().getByLabel('Descrição (opcional)').fill(descricao);
  await escolherOpcao(p(), 'Categoria', 'Compras');
  await p().getByRole('button', { name: 'Lançar', exact: true }).click();
  await p().getByText('Lançado.').waitFor();
}

describe('Importar PDF', () => {
  it('prepara: conta com R$ 2.000 e fatura de R$ 500', async () => {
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
    await compra('300,00', 'Barbearia 1');
    await compra('200,00', 'Barbearia 2');
    await esperarValor(async () => (await lancamentos()).length, (n) => n === 2);
  });

  it('PDF que não fecha com o saldo é recusado', async () => {
    await p().goto(`${URL_APP}/importar`);
    await escolherPdf(extrato(['20-12-2026 Padaria 194244255001 R$ -50,00 R$ 1.950,00'], '1.000,00'));
    await p().getByText(/Não consegui ler o PDF inteiro/).waitFor();
    assert.equal((await lancamentos()).length, 2);
  });

  it('lê o extrato, reconhece o pagamento em parte da fatura e confere o saldo', async () => {
    await escolherPdf(
      extrato(['20-12-2026', 'Pagamento de fatura Cartão', 'de crédito', '194244255002 R$ -200,00 R$ 1.800,00', '20-12-2026 Padaria do Bairro 194244255001 R$ -50,00 R$ 1.750,00'], '1.750,00'),
    );
    await p().getByText(/1 novo\(s\).*1 pagamento\(s\) de fatura/).waitFor();
    const conferencia = p().getByRole('region', { name: 'Conferência com o banco' });
    assert.match(reais(await conferencia.textContent()), /R\$ 1\.750,00 no app e R\$ 1\.750,00 no banco\. Tudo certo/);
    await p().locator('tbody tr').filter({ hasText: 'Pagamento de fatura' }).getByText(/Pagamento parcial da fatura de jan\/2027/).waitFor();
    await p().getByRole('combobox', { name: 'Categoria de Padaria do Bairro' }).click();
    await p().getByRole('option', { name: 'Alimentação', exact: true }).click();
    assert.equal(await p().getByRole('checkbox', { name: /Lembrar as categorias/ }).isChecked(), true);
    await capturar(p(), 'v118-importar');
    await p().getByRole('button', { name: /Importar 2 selecionado/ }).click();
    await p().getByText('1 lançamento(s) importado(s); 0 conciliado(s); 1 pagamento(s) de fatura.').waitFor();
    const l = await esperarValor(lancamentos, (x) => x.length === 4);
    const parte = l.find((x) => x.tipo.stringValue === 'transferencia');
    assert.deepEqual([parte.valor.integerValue, parte.fatura.stringValue], ['20000', '2027-01']);
    const regras = await esperarValor(() => documentosNoEmulador('regras'), (x) => x.length === 1);
    assert.equal(regras[0].campos.contem.stringValue, 'padaria do bairro');
  });

  it('Cartões: falta o resto; paga mais uma parte e depois fecha', async () => {
    await p().goto(`${URL_APP}/cartoes`);
    await p().locator('.plastico').getByText(/Falta R\$\s300,00/).waitFor();
    const pagar = async (valor, botao) => {
      await p().locator('.plastico').getByRole('button', { name: 'Pagar fatura' }).click();
      await janelaPronta(p());
      const janela = p().getByRole('dialog');
      if (valor) await janela.getByLabel('Valor pago (R$)').fill(valor);
      await janela.getByRole('button', { name: botao, exact: true }).click();
    };
    await pagar('100,00', 'Pagar uma parte');
    await p().getByText('Pagamento parcial registrado. A fatura continua em aberto.').waitFor();
    await p().locator('.plastico').getByText(/Falta R\$\s200,00/).waitFor();
    await capturar(p(), 'v118-parcial');
    await pagar('', 'Pagar');
    await p().getByText('Fatura paga. As compras dela ficaram travadas.').waitFor();
    const pagos = await esperarValor(() => documentosNoEmulador('pagamentosFatura'), (x) => x.length === 1);
    assert.equal(pagos[0].campos.valor.integerValue, '20000');
    assert.equal(await p().getByText(/foi paga com/).count(), 0);
    await p().goto(`${URL_APP}/painel`);
    const conta = p().locator('li').filter({ hasText: 'Conta corrente' }).first();
    await esperarValor(async () => reais(await conta.textContent()), (t) => t.includes('R$ 1.450,00'));
  });

  it('compra de fatura paga: muda a categoria, aplica nas parecidas e lembra', async () => {
    await p().goto(`${URL_APP}/extrato`);
    await p().locator('.dia .lancamento').filter({ hasText: 'Barbearia 1' }).click();
    await p().getByRole('button', { name: 'Mudar categoria' }).click();
    await p().getByRole('combobox', { name: 'Categoria da compra' }).click();
    await p().getByRole('option', { name: 'Lazer', exact: true }).click();
    await p().getByRole('button', { name: 'Mudar todos e lembrar' }).click();
    await p().getByText('1 lançamento(s) alterado(s). O app vai lembrar.').waitFor();
    const l = await esperarValor(async () => (await lancamentos()).filter((x) => x.descricao?.stringValue.startsWith('Barbearia')), (x) => x[0].categoriaId.stringValue === x[1].categoriaId.stringValue);
    assert.equal(l[0].categoriaId.stringValue, l[1].categoriaId.stringValue);
    await esperarValor(() => documentosNoEmulador('regras'), (x) => x.length === 2);
    assert.deepEqual(b.erros, []);
  });
});
