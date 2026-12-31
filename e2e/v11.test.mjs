// Testes de ponta a ponta da v1.1: categoria sugerida, contas fixas, previsão,
// importação de extrato, conferência de saldo, calculadoras e lembretes.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, escolherOpcao, esperarValor, FIRESTORE, janelaPronta, limparBanco, opcaoEscolhida, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;
const contar = async (c) => (await documentosNoEmulador(c)).length;

before(async () => {
  await limparBanco();
  b = await abrirNavegador();
  await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
});
after(async () => b?.navegador.close());

async function lancar({ valor, categoria, descricao, conta }) {
  await p().goto(`${URL_APP}/lancar`);
  await p().getByLabel('Valor (R$)').fill(valor);
  if (conta) await escolherOpcao(p(), 'Conta', conta);
  if (descricao) await p().getByLabel('Descrição (opcional)').fill(descricao);
  if (categoria) await escolherOpcao(p(), 'Categoria', categoria);
}

describe('v1.1', () => {
  it('configuração rápida (padrões)', async () => {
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
    // versão do formato dos dados atualizada no perfil
    const perfil = await esperarValor(async () => (await documentosNoEmulador('config')).find((d) => d.caminho.endsWith('/perfil')), (d) => d?.campos.versaoDados.integerValue === '2', 15000);
    assert.ok(perfil, 'perfil gravado');
    assert.equal(perfil.campos.versaoDados.integerValue, '2');
  });

  it('regra de categoria e sugestão ao digitar a descrição', async () => {
    await p().goto(`${URL_APP}/regras`);
    await p().getByRole('button', { name: 'Regra', exact: true }).click();
    await p().getByLabel('Descrição contém').fill('uber');
    await p().getByRole('combobox', { name: 'Categoria' }).click();
    await p().getByRole('option', { name: 'Transporte', exact: true }).click();
    await p().getByRole('button', { name: 'Salvar' }).click();
    await p().getByText('Regras salvas.').waitFor();

    await lancar({ valor: '25,00', descricao: 'UBER centro' });
    assert.match(await esperarValor(() => opcaoEscolhida(p(), 'Categoria').catch(() => ''), (t) => t.includes('Transporte')), /Transporte/);
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('Lançado.').waitFor();

    // pelo histórico: mesma descrição com outra categoria escolhida à mão
    await lancar({ valor: '12,00', descricao: 'Padaria Pão Bom', categoria: 'Alimentação' });
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('Lançado.').waitFor();
    await lancar({ valor: '9,00', descricao: 'Padaria Pão Bom' });
    assert.match(await esperarValor(() => opcaoEscolhida(p(), 'Categoria').catch(() => ''), (t) => t.includes('Alimentação')), /Alimentação/);
  });

  it('recorrente: "sem data para acabar" gera o lançamento do mês com ID fixo', async () => {
    await lancar({ valor: '1.500,00', descricao: 'Aluguel', categoria: 'Moradia', conta: 'Conta corrente' });
    await p().getByRole('button', { name: 'Mais opções' }).click();
    await p().getByText('Repetir todo mês').click();
    await p().getByText('Sem data para acabar (recorrente)').click();
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('Recorrente criada: repete todo mês.').waitFor();
    const recs = await esperarValor(() => documentosNoEmulador('recorrencias'), (d) => d.length === 1 && d[0].campos.ultimoMesGerado?.stringValue === '2026-12');
    assert.equal(recs[0].campos.ultimoMesGerado.stringValue, '2026-12');
    const idRec = recs[0].caminho.split('/').pop();
    const lancs = await esperarValor(() => documentosNoEmulador('lancamentos'), (d) => d.some((l) => l.caminho.endsWith(`/${idRec}_2026-12`)));
    const gerado = lancs.find((l) => l.caminho.endsWith(`/${idRec}_2026-12`));
    assert.equal(gerado.campos.data.stringValue, '2026-12-20');
    assert.equal(gerado.campos.recorrenciaId.stringValue, idRec);

    await p().goto(`${URL_APP}/recorrencias`);
    await p().getByText('Saídas por mês').waitFor();
    const resumo = await esperarValor(async () => (await p().locator('.resumo').textContent()).replace(/\u00a0/g, ' '), (t) => /R\$ 18\.000,00 por ano/.test(t));
    assert.match(resumo, /R\$ 18\.000,00 por ano/);
    await p().getByRole('list', { name: 'Saídas recorrentes' }).getByText('Aluguel').waitFor();
  });

  it('recorrente de entrada (Pensão) no dia útil anterior', async () => {
    await p().getByRole('radio', { name: /Entradas/ }).click();
    await p().getByRole('button', { name: 'Nova entrada' }).click();
    const d = p().getByRole('dialog');
    await janelaPronta(p());
    await d.getByLabel('Descrição').fill('Pensão');
    await d.getByLabel('Valor (R$)').fill('800,00');
    await d.getByRole('combobox', { name: 'Categoria' }).click();
    await p().getByRole('option', { name: 'Pensão' }).click();
    // dia 2: em jan/2027 cai num sábado -> dia útil anterior = 31/12/2026
    await d.getByLabel('Todo dia').fill('2');
    await d.getByRole('combobox', { name: 'Se cair em fim de semana ou feriado' }).click();
    await p().getByRole('option', { name: 'Dia útil anterior' }).click();
    await d.getByText(/Próximas datas:.*31\/12/).waitFor();
    await d.getByRole('button', { name: 'Salvar' }).click();
    await p().getByText('Recorrente salva.').waitFor();
    const item = p().getByRole('list', { name: 'Entradas recorrentes' }).getByRole('button', { name: /Pensão/ });
    await item.getByText(/dia útil anterior/).waitFor();
    await item.getByText(/Próxima: 31\/12/).waitFor();

    const recs = await esperarValor(() => documentosNoEmulador('recorrencias'), (r) => r.some((x) => x.campos.descricao?.stringValue === 'Pensão'));
    const rec = recs.find((x) => x.campos.descricao.stringValue === 'Pensão');
    assert.equal(rec.campos.diaUtil.stringValue, 'anterior');
    const idRec = rec.caminho.split('/').pop();
    // dezembro: dia 2 é quarta -> lançado em 02/12
    const lancs = await esperarValor(() => documentosNoEmulador('lancamentos'), (l) => l.some((x) => x.caminho.endsWith(`/${idRec}_2026-12`)));
    assert.equal(lancs.find((x) => x.caminho.endsWith(`/${idRec}_2026-12`)).campos.data.stringValue, '2026-12-02');
    await capturar(p(), 'v15-recorrentes');
  });

  it('previsão de saldo: seguro para gastar e 12 meses', async () => {
    await p().goto(`${URL_APP}/previsao`);
    await p().getByText(/Seguro para gastar até/).first().waitFor();
    assert.equal(await p().locator('table tbody tr').count(), 12);
    // janeiro: aluguel de 1.500 previsto (conta fixa ainda não gerada)
    const jan = p().locator('table tbody tr').nth(1);
    const textoJan = await esperarValor(async () => (await jan.textContent()).replace(/\u00a0/g, ' '), (t) => /jan\/2027.*R\$ 1\.500,00/.test(t));
    assert.match(textoJan, /jan\/2027.*R\$ 1\.500,00/);
    await capturar(p(), 'v11-previsao');
  });

  it('importa extrato OFX: novo, já lançado e sem duplicar ao importar de novo', async () => {
    const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261218<TRNAMT>-25.00<FITID>t1<MEMO>UBER *TRIP
</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261219<TRNAMT>-80.00<FITID>t2<MEMO>UBER *TRIP VIAGEM
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const antes = await contar('lancamentos');
    await p().goto(`${URL_APP}/importar`);
    await p().getByRole('combobox', { name: 'Conta ou cartão' }).click();
    await p().getByRole('option', { name: 'Conta corrente', exact: true }).click();
    await p().locator('input[type=file]').setInputFiles({ name: 'extrato.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(ofx) });
    await p().getByText(/1 novo\(s\) · 1 já lançado\(s\) · 0 já importado\(s\)/).waitFor();
    // o novo veio com categoria pela regra "uber"
    const linhaNova = p().locator('tbody tr').filter({ hasText: 'VIAGEM' });
    assert.match(await linhaNova.textContent(), /Transporte/);
    await capturar(p(), 'v11-importar');
    await p().getByRole('button', { name: /Importar 2 selecionado/ }).click();
    await p().getByText('1 lançamento(s) importado(s); 1 conciliado(s).').waitFor();
    assert.equal(await esperarValor(() => contar('lancamentos'), (n) => n === antes + 1), antes + 1);

    await p().locator('input[type=file]').setInputFiles({ name: 'extrato.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(ofx) });
    await p().getByText(/0 novo\(s\) · 0 já lançado\(s\) · 2 já importado\(s\)/).waitFor();
  });

  it('conferir saldo com o banco cria ajuste e o saldo passa a bater', async () => {
    await p().goto(`${URL_APP}/painel`);
    await p().getByRole('button', { name: 'Conferir saldo de Conta corrente' }).click();
    const dialogo = p().getByRole('dialog');
    await janelaPronta(p());
    await dialogo.getByLabel('Saldo que o banco mostra hoje (R$)').fill('400,00');
    await dialogo.getByRole('button', { name: 'Criar ajuste' }).click();
    await p().getByText('Saldo de Conta corrente ajustado.').waitFor();
    const linha = p().locator('li').filter({ hasText: 'Conta corrente' }).first();
    await esperarValor(async () => (await linha.textContent()).replace(/ /g, ' '), (t) => t.includes('R$ 400,00'));
    assert.match((await linha.textContent()).replace(/ /g, ' '), /R\$ 400,00/);
    const ajustes = await esperarValor(async () => (await documentosNoEmulador('lancamentos')).filter((l) => l.campos.tipo.stringValue === 'ajuste'), (l) => l.length > 0);
    assert.equal(ajustes.length, 1);
  });

  it('calculadoras: menu, aportes mensais e as demais', async () => {
    await p().goto(`${URL_APP}/calculadoras`);
    await p().getByRole('link', { name: /Aportes mensais/ }).click();
    // Quanto vou ter: R$ 1.000/mês, 12% a.a., 10 anos, sem inicial nem aumento -> ~R$ 221.930
    await preencher(p(), 'Valor inicial (R$)', '0');
    await preencher(p(), 'Aporte por mês (R$)', '1.000,00');
    await preencher(p(), 'Rendimento ao ano (%)', '12');
    await preencher(p(), 'Prazo (anos)', '10');
    await preencher(p(), 'Aumento do aporte por ano (%)', '0');
    const final = p().locator('.numero').filter({ hasText: 'Valor final' }).locator('strong').first();
    const txt = await esperarValor(async () => (await final.textContent()).replace(/\u00a0/g, ' '), (t) => /221\.9\d\d/.test(t));
    assert.match(txt, /221\.9\d\d/);
    // Quanto aportar para R$ 100.000 em 5 anos
    await p().getByRole('radio', { name: 'Quanto aportar' }).click();
    await preencher(p(), 'Quero chegar a (R$)', '100.000,00');
    await preencher(p(), 'Prazo (anos)', '5');
    await p().getByText('Aporte necessário por mês').waitFor();
    // Em quanto tempo
    await p().getByRole('radio', { name: 'Em quanto tempo' }).click();
    await p().getByText('Tempo até chegar').waitFor();

    await p().goto(`${URL_APP}/calculadoras?c=investimentos`);
    await p().locator('table tbody tr').first().waitFor();
    assert.equal(await p().locator('table tbody tr').count(), 3); // computador: tabela
    assert.match(await p().locator('table tbody tr').first().textContent(), /melhor/);
    await p().goto(`${URL_APP}/calculadoras?c=avista`);
    await p().getByText(/Melhor à vista|Melhor parcelado|Tanto faz/).waitFor();
    await p().goto(`${URL_APP}/calculadoras?c=independencia`);
    await p().getByText('Patrimônio necessário').waitFor();
    await p().goto(`${URL_APP}/calculadoras?c=reserva`);
    await p().getByText('Reserva ideal').waitFor();
    await p().goto(`${URL_APP}/calculadoras?c=poder`);
    await p().getByText('Perda de poder de compra').waitFor();
    await p().goto(`${URL_APP}/calculadoras?c=financiar`);
    await p().getByText('Juntando a mesma parcela').waitFor();

    await p().goto(`${URL_APP}/calculadoras?c=dividas`);
    await preencher(p(), 'Saldo devedor (R$)', '5.000,00');
    await preencher(p(), 'Juros ao mês (%)', '12');
    await preencher(p(), 'Parcela mínima (R$)', '500,00');
    await p().getByText(/Quita em/).first().waitFor();

    await p().goto(`${URL_APP}/calculadoras?c=desafio`);
    await esperarValor(async () => (await p().locator('.total').textContent()).replace(/\u00a0/g, ' '), (t) => t.includes('R$ 6.890,00'));
    await p().getByRole('button', { name: 'Criar meta com este valor' }).click();
    const metas = await esperarValor(() => documentosNoEmulador('metas'), (d) => d.length === 1);
    assert.equal(metas[0].campos.valorHoje.integerValue, '689000');
  });

  it('lembretes: no navegador avisa que é só no Android', async () => {
    await p().goto(`${URL_APP}/ajustes`);
    await p().getByText('Disponível no app Android').waitFor();
  });

  it('extrato: meses futuros mostram recorrentes previstas; ajustar e pular só um mês', async () => {
    const recs = await documentosNoEmulador('recorrencias');
    const aluguel = recs.find((r) => r.campos.descricao.stringValue === 'Aluguel');
    const idRec = aluguel.caminho.split('/').pop();

    await p().goto(`${URL_APP}/extrato`);
    await p().getByRole('button', { name: 'Próximo mês' }).click();
    const previstos = p().getByRole('region', { name: 'Previstos (recorrentes)' });
    const item = previstos.getByRole('button', { name: 'Ajustar Aluguel só neste mês' });
    await item.getByText(/20\/01/).waitFor();
    await capturar(p(), 'v18-extrato-previstos');

    // Ajusta só janeiro: 1.600,00
    await item.click();
    const d = p().getByRole('dialog');
    await d.getByText('Ajustar só janeiro de 2027').waitFor();
    await janelaPronta(p());
    await d.getByLabel('Valor (R$)').fill('1.600,00');
    await d.getByRole('button', { name: 'Salvar só este mês' }).click();
    await p().getByText('Ajustado só neste mês.').waitFor();
    const jan = await esperarValor(async () => (await documentosNoEmulador('lancamentos')).find((l) => l.caminho.endsWith(`/${idRec}_2027-01`)), (l) => !!l);
    assert.equal(jan.campos.valor.integerValue, '160000');
    assert.equal(jan.campos.recorrenciaId.stringValue, idRec);
    // a recorrente continua igual
    const depois = (await documentosNoEmulador('recorrencias')).find((r) => r.caminho.endsWith(`/${idRec}`));
    assert.equal(depois.campos.valor.integerValue, '150000');
    // em janeiro passa a ser um lançamento normal (sai dos previstos)
    assert.equal(await previstos.getByRole('button', { name: 'Ajustar Aluguel só neste mês' }).count(), 0);
    await p().locator('.dia').getByText('Aluguel').waitFor();

    // Fevereiro: pular
    await p().getByRole('button', { name: 'Próximo mês' }).click();
    await previstos.getByRole('button', { name: 'Ajustar Aluguel só neste mês' }).click();
    await p().getByRole('dialog').getByRole('button', { name: 'Pular este mês' }).click();
    await p().getByText('Não vai lançar neste mês.').waitFor();
    const fev = await esperarValor(async () => (await documentosNoEmulador('lancamentos')).find((l) => l.caminho.endsWith(`/${idRec}_2027-02`)), (l) => !!l?.campos.excluidoEm?.stringValue);
    assert.ok(fev.campos.excluidoEm.stringValue);
    assert.equal(await p().getByRole('button', { name: 'Ajustar Aluguel só neste mês' }).count(), 0);

    // Meses passados não mostram previstos
    await p().goto(`${URL_APP}/extrato`);
    // dezembro ainda tem a Pensão de janeiro prevista para 31/12 (dia útil anterior)
    await p().getByRole('region', { name: 'Previstos (recorrentes)' }).getByText('Pensão').waitFor();
    await p().getByRole('button', { name: 'Mês anterior' }).click();
    await p().getByText('novembro de 2026').waitFor();
    await p().getByRole('region', { name: 'Previstos (recorrentes)' }).waitFor({ state: 'detached' });
  });

  it('quem já tinha configurado sem "Pensão" ganha a categoria uma vez (entrada e saída)', async () => {
    // Simula um usuário antigo: renomeia as "Pensão" que vieram no padrão.
    const cats = await documentosNoEmulador('categorias');
    const pensoes = cats.filter((c) => c.campos.nome?.stringValue === 'Pensão');
    assert.equal(pensoes.length, 2);
    for (const c of pensoes) {
      const url = `${FIRESTORE}/v1/${c.caminho}?updateMask.fieldPaths=nome&updateMask.fieldPaths=atualizadoEm`;
      const r = await fetch(url, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { nome: { stringValue: 'Antiga' }, atualizadoEm: { timestampValue: new Date(Date.now() + 60000).toISOString() } } }),
      });
      assert.equal(r.status, 200);
    }
    // A 1ª abertura traz os nomes novos do servidor; a conferência (uma por abertura) os vê na 2ª.
    await p().goto(`${URL_APP}/painel`);
    await p().waitForTimeout(1500);
    await p().reload();
    const novas = await esperarValor(
      () => documentosNoEmulador('categorias'),
      (d) => ['padrao-pensao-saida', 'padrao-pensao-entrada'].every((id) => d.some((c) => c.caminho.endsWith(`/${id}`))),
      10000,
    );
    assert.equal(novas.filter((c) => c.campos.nome?.stringValue === 'Pensão').length, 2);
    // abrir de novo não duplica
    await p().reload();
    await p().waitForTimeout(1500);
    assert.equal((await documentosNoEmulador('categorias')).filter((c) => c.campos.nome?.stringValue === 'Pensão').length, 2);
  });

  it('nenhum erro do Angular', () => {
    assert.deepEqual(b.erros, []);
  });
});
