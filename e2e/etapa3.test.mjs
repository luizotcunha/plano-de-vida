// Testes de ponta a ponta da Etapa 3: conferência da planilha no app,
// orçamento, painel, exportar Excel e baixar/restaurar cópia.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, esperarValor, limparBanco, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;

/** "R$ 1.304.194,12" -> 1304194.12 */
function reais(texto) {
  const m = /-?R\$\s?([\d.]+,\d{2})/.exec(texto.replace(/ /g, ' '));
  return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) * (texto.includes('-R$') ? -1 : 1) : NaN;
}

async function salvarPasso(seletor, botao = 'Salvar e continuar') {
  await p().locator(seletor).getByRole('button', { name: botao }).click();
}

async function baixar(acao) {
  const [download] = await Promise.all([p().waitForEvent('download'), acao()]);
  return { nome: download.suggestedFilename(), conteudo: await readFile(await download.path()) };
}

before(async () => {
  await limparBanco();
  b = await abrirNavegador({ acceptDownloads: true });
  // Mesmo "hoje" do teste de conferência da planilha.
  await p().clock.setFixedTime(new Date('2026-12-25T12:00:00'));
});
after(async () => b?.navegador.close());

describe('Etapa 3', () => {
  it('configura o exemplo da planilha', async () => {
    await entrarComo(p(), 'dono@teste.local', '/configuracao');
    const perfil = p().locator('app-passo-perfil');
    await perfil.getByLabel('Idade', { exact: true }).waitFor();
    await preencher(perfil, 'Idade', '30');
    await preencher(perfil, 'Idade alvo (independência)', '60');
    await preencher(perfil, 'Aporte mensal (R$)', '1.500,00');
    await preencher(perfil, 'Crescimento anual do aporte (%)', '2');
    await preencher(perfil, 'Renda mensal desejada (R$, valores de hoje)', '5.000,00');
    await preencher(perfil, 'Taxa de retirada anual (%)', '4');
    await preencher(perfil, 'Meses de reserva', '6');
    await preencher(perfil, 'Parte do aporte para a reserva (%)', '30');
    await preencher(perfil, 'Gasto médio mensal inicial (R$)', '4.500,00');
    await salvarPasso('app-passo-perfil');

    // Premissas: cenários padrão (5,5/4,5/3,5 e -2/0/+1,5) e cinco classes de 20%.
    const prem = p().locator('app-passo-premissas');
    await prem.getByText('Soma das partes').waitFor();
    const rendimentos = ['8,5', '9', '9', '9,5', '9'];
    for (let i = 1; i < 5; i++) await prem.getByRole('button', { name: 'Classe', exact: true }).click();
    await prem.getByLabel('Nome').nth(4).waitFor();
    for (let i = 0; i < 5; i++) {
      await prem.getByLabel('Nome').nth(i).fill(`Classe ${i + 1}`);
      await prem.getByLabel('Parte do longo prazo (%)').nth(i).fill('20');
      await prem.getByLabel('Rendimento anual (%)').nth(i).fill(rendimentos[i]);
    }
    await prem.getByText('Soma das partes: 100%').waitFor();
    await salvarPasso('app-passo-premissas');

    await salvarPasso('app-passo-contas');
    await salvarPasso('app-passo-categorias');

    const patr = p().locator('app-passo-patrimonio');
    await patr.getByLabel('Saldo (R$)').first().fill('3.000,00');
    await patr.getByLabel('Saldo (R$)').nth(1).fill('5.000,00');
    await salvarPasso('app-passo-patrimonio');

    const metas = p().locator('app-passo-metas');
    let linhas = 0;
    for (const [nome, valor, guardado, prazo] of [
      ['Meta 1', '4.000,00', '1.000,00', '2027-12-31'],
      ['Meta 2', '20.000,00', '0', '2036-12-31'],
    ]) {
      await metas.getByRole('button', { name: 'Meta', exact: true }).click();
      linhas++;
      await metas.getByLabel('Nome').nth(linhas - 1).waitFor();
      await metas.getByLabel('Nome').last().fill(nome);
      await metas.getByLabel('Valor hoje (R$)').last().fill(valor);
      await metas.getByLabel('Já guardado (R$)').last().fill(guardado);
      await metas.getByLabel('Prazo').last().fill(prazo);
    }
    await salvarPasso('app-passo-metas', 'Salvar e concluir');
    await capturar(p(), 'metas-depois-de-salvar');
    await p().waitForURL('**/painel');
  });

  it('painel: divisão do aporte bate com a planilha (450 / 524 / 526)', async () => {
    if (process.env.DEPURAR) console.log('PERFIL', JSON.stringify((await documentosNoEmulador('config')).map((d) => d.campos), null, 0).slice(0, 1500), 'PATR', JSON.stringify((await documentosNoEmulador('patrimonio')).map((d) => d.campos)), 'METAS', JSON.stringify((await documentosNoEmulador('metas')).map((d) => d.campos)));
    const card = p().locator('mat-card').filter({ hasText: 'Sugestão do aporte' });
    await card.waitFor();
    const valor = async (rotulo) => reais(await card.locator('li').filter({ hasText: rotulo }).locator('.valor').textContent());
    assert.equal(Math.round(await valor('1. Reserva')), 450);
    assert.equal(Math.round(await valor('2. Metas')), 524);
    assert.equal(Math.round(await valor('3. Longo prazo')), 526);
    await capturar(p(), 'painel');
  });

  it('projeção aos 60 anos bate com a planilha nos três cenários', async () => {
    await p().getByRole('link', { name: 'Projeção' }).click();
    const esperado = { Pessimista: 852061, Base: 1304194, Otimista: 1940577 };
    for (const [nome, valor] of Object.entries(esperado)) {
      const bloco = p().locator(`[data-cenario="${nome}"]`);
      await bloco.waitFor();
      const obtido = reais(await bloco.locator('strong').textContent());
      assert.ok(Math.abs(obtido - valor) <= 5, `${nome}: ${obtido} (esperado ${valor})`);
    }
    const necessario = reais(await p().locator('.numero').first().locator('strong').textContent());
    assert.equal(necessario, 1500000);
    await capturar(p(), 'projecao');

    // Simulação rápida muda o resultado sem gravar.
    await preencher(p(), 'Aporte mensal (R$)', '3.000,00');
    await p().getByRole('button', { name: 'Voltar às premissas salvas' }).waitFor();
    const lerBase = async () => reais(await p().locator('[data-cenario="Base"] strong').textContent());
    const base = await esperarValor(lerBase, (v) => v > 1304194 + 100000);
    assert.ok(base > 1304194 + 100000, `com aporte de 3.000: ${base}`);
    await p().getByRole('button', { name: 'Voltar às premissas salvas' }).click();
    const de_volta = await esperarValor(lerBase, (v) => Math.abs(v - 1304194) <= 5);
    assert.ok(Math.abs(de_volta - 1304194) <= 5, `de volta: ${de_volta}`);

    // Tabela alternativa do gráfico.
    await p().getByRole('button', { name: 'Ver como tabela' }).click();
    assert.equal(await esperarValor(() => p().locator('figure table tbody tr').count(), (n) => n === 40), 40);
  });

  it('orçamento: repete o valor no ano e aparece no previsto x realizado', async () => {
    await p().goto(`${URL_APP}/orcamento`);
    const campoDez = p().getByLabel('Alimentação dez');
    await p().getByLabel('Alimentação jan').fill('800,00');
    await p().getByRole('button', { name: 'Repetir Alimentação nos 12 meses' }).click();
    assert.equal(await esperarValor(() => campoDez.inputValue(), (v) => v === '800,00'), '800,00');
    await p().getByRole('button', { name: 'Salvar orçamento de 2026' }).click();
    await p().getByText('Orçamento de 2026 salvo.').waitFor();
    // espera a gravação chegar ao banco antes de recarregar a página
    const orcs = await esperarValor(() => documentosNoEmulador('orcamentos'), (d) => d.length === 1);
    assert.equal(orcs.length, 1);
    await capturar(p(), 'orcamento');

    // lança uma saída de Alimentação e confere no painel
    await p().goto(`${URL_APP}/lancar`);
    await p().getByLabel('Valor (R$)').fill('250,00');
    await p().getByRole('combobox', { name: 'Conta' }).click();
    await p().getByRole('option', { name: 'Conta corrente', exact: true }).click();
    await p().getByRole('combobox', { name: 'Categoria' }).click();
    await p().getByRole('option', { name: 'Alimentação', exact: true }).click();
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await capturar(p(), 'lancar-alimentacao');
    await p().getByText('Lançado.').waitFor();
    await p().getByRole('link', { name: 'Painel' }).click();
    const linha = p().locator('tr').filter({ hasText: 'Alimentação' });
    await linha.waitFor();
    const lerLinha = async () => (await linha.textContent()).replace(/ /g, ' ');
    const texto = await esperarValor(lerLinha, (t) => /R\$ 800,00.*R\$ 250,00/.test(t));
    assert.match(texto, /R\$ 800,00.*R\$ 250,00/);
  });

  it('exporta Excel', async () => {
    await p().goto(`${URL_APP}/ajustes`);
    const arq = await baixar(() => p().getByRole('button', { name: 'Exportar Excel' }).click());
    assert.equal(arq.nome, 'plano-de-vida-2026-12-25.xlsx');
    assert.equal(arq.conteudo.subarray(0, 2).toString(), 'PK'); // .xlsx é um zip
    assert.ok(arq.conteudo.length > 3000);
  });

  it('baixar e restaurar a cópia devolve tudo igual', async () => {
    await p().goto(`${URL_APP}/ajustes`);
    const antes = await baixar(() => p().getByRole('button', { name: 'Baixar cópia (JSON)' }).click());
    assert.equal(antes.nome, 'plano-de-vida-copia-2026-12-25.json');
    const copiaAntes = JSON.parse(antes.conteudo.toString());

    // muda os dados: novo lançamento e exclui uma meta
    await p().goto(`${URL_APP}/lancar`);
    await p().getByLabel('Valor (R$)').fill('99,00');
    await p().getByRole('combobox', { name: 'Categoria' }).click();
    await p().getByRole('option', { name: 'Lazer', exact: true }).click();
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('Lançado.').waitFor();
    const contar = async () => (await documentosNoEmulador('lancamentos')).length;
    assert.equal(await esperarValor(contar, (n) => n === 2), 2);

    // restaura
    await p().goto(`${URL_APP}/ajustes`);
    await p().locator('input[type=file]').setInputFiles({ name: antes.nome, mimeType: 'application/json', buffer: antes.conteudo });
    await p().getByText(/Restaurar apaga todos os dados atuais/).waitFor();
    const restaurar = p().getByRole('button', { name: 'Restaurar', exact: true });
    assert.equal(await restaurar.isDisabled(), true);
    await p().getByLabel('Digite RESTAURAR para confirmar').fill('restaurar');
    const automatica = await baixar(() => restaurar.click()); // cópia automática antes de restaurar
    assert.match(automatica.nome, /copia/);
    await p().getByText(/Restauração enviada/).waitFor();
    await p().getByRole('status').getByText('Sincronizado').waitFor({ timeout: 30000 }).catch(() => {});
    const n = await esperarValor(contar, (x) => x === 1, 15000);
    if (n !== 1) {
      const avisos = await p().locator('.erro').allTextContents();
      const todos = {};
      for (const c of ['config', 'contas', 'categorias', 'lancamentos', 'metas', 'patrimonio', 'historicoPatrimonio', 'orcamentos']) {
        todos[c] = (await documentosNoEmulador(c)).length;
      }
      console.log('FALHA RESTAURAR', JSON.stringify({ avisos, todos }));
    }
    assert.equal(n, 1);

    // nova cópia deve ser igual à de antes
    await p().reload();
    await p().getByRole('heading', { name: 'Ajustes' }).waitFor();
    const depois = await baixar(() => p().getByRole('button', { name: 'Baixar cópia (JSON)' }).click());
    const copiaDepois = JSON.parse(depois.conteudo.toString());
    assert.deepEqual(copiaDepois.colecoes, copiaAntes.colecoes);
  });

  it('nenhum erro do Angular durante os testes', () => {
    assert.deepEqual(b.erros, []);
  });
});
