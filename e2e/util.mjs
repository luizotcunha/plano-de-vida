// Utilitários dos testes de ponta a ponta.
import { chromium } from 'playwright-core';

export const URL_APP = process.env.URL_APP ?? 'http://localhost:4300';
export const FIRESTORE = `http://${process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'}`;
export const PROJETO = 'demo-plano-de-vida';
const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome-stable';

export async function limparBanco() {
  await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
}

/** Documentos de uma coleção em todos os usuários (acesso de administrador do emulador). */
export async function documentosNoEmulador(colecao) {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents:runQuery`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: colecao, allDescendants: true }] } }),
  });
  const linhas = await r.json();
  return linhas.filter((l) => l.document).map((l) => ({ caminho: l.document.name, campos: l.document.fields }));
}

/** Liga o app ao emulador deste grupo de testes e define a espera máxima de cada passo. */
export async function prepararContexto(contexto) {
  contexto.setDefaultTimeout(Number(process.env.E2E_ESPERA ?? 30000));
  const porta = (v, padrao) => Number((v ?? '').split(':').pop()) || padrao;
  const portas = { firestore: porta(process.env.FIRESTORE_EMULATOR_HOST, 8080), auth: porta(process.env.FIREBASE_AUTH_EMULATOR_HOST, 9099) };
  await contexto.addInitScript((x) => (globalThis.__portasEmulador = x), portas);
}

export async function abrirNavegador(opcoes = {}) {
  const navegador = await chromium.launch({ executablePath: CHROME, headless: true });
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, ...opcoes });
  await prepararContexto(contexto);
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on('pageerror', (e) => erros.push(`${pagina.url()}: ${e.message}`));
  pagina.on('console', (m) => {
    // Do próprio Angular, sem efeito: o ouvinte de validade do campo dispara antes da primeira atualização.
    if (m.text().includes('NG0950') && m.text().includes('onAnimationStart')) return;
    if (m.type() === 'error' && m.text().includes('ERROR')) erros.push(`${pagina.url()}: ${m.text().split('\n').slice(0, 14).join('\n')}`);
  });
  return { navegador, contexto, pagina, erros };
}

export async function entrarComo(pagina, email, destino = '/ajustes') {
  await pagina.goto(`${URL_APP}/entrar`);
  await pagina.waitForFunction(() => '__entrarComoTeste' in window);
  await pagina.evaluate((e) => window.__entrarComoTeste(e), email);
  await pagina.goto(`${URL_APP}${destino}`);
}

/** Escolhe uma opção num mat-select identificado pelo rótulo. */
export async function escolher(escopo, pagina, rotulo, opcao) {
  await escopo.getByRole('combobox', { name: rotulo }).click();
  await pagina.getByRole('option', { name: opcao, exact: true }).click();
}

/**
 * Espera a janela aberta terminar de montar. O que o robô digita no mesmo
 * instante em que ela aparece se perde (campo ainda não ligado ao formulário).
 */
export async function janelaPronta(pagina) {
  await pagina.locator('mat-dialog-container').waitFor();
  await pagina.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))));
}

/** Preenche um campo pelo rótulo (limpa antes). */
export async function preencher(escopo, rotulo, valor) {
  const campo = escopo.getByLabel(rotulo, { exact: true });
  await campo.fill('');
  await campo.fill(valor);
}

/** Captura de tela opcional (CAPTURAS=pasta), para conferir o visual. */
export async function capturar(pagina, nome) {
  const pasta = process.env.CAPTURAS;
  if (!pasta) return;
  await pagina.waitForTimeout(400);
  await pagina.screenshot({ path: `${pasta}/${nome}.png`, fullPage: true });
}

/** Repete a leitura até a condição valer (a tela atualiza logo depois da ação). */
export async function esperarValor(ler, condicao, tempo = 5000) {
  const fim = Date.now() + tempo;
  let valor = await ler();
  while (!condicao(valor) && Date.now() < fim) {
    await new Promise((r) => setTimeout(r, 100));
    valor = await ler();
  }
  return valor;
}

/** Escolhe um botão (chip) num grupo de opções (Categoria, Conta, Data...). */
export async function escolherOpcao(escopo, grupo, nome) {
  await escopo.getByRole('listbox', { name: grupo }).getByRole('option', { name: nome, exact: true }).click();
}

/** Texto da opção escolhida num grupo de botões. */
export async function opcaoEscolhida(escopo, grupo) {
  const opcao = escopo.getByRole('listbox', { name: grupo }).getByRole('option', { selected: true }).first();
  // texto sem os nomes dos ícones
  return opcao.evaluate((el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll('mat-icon, app-icone-categoria').forEach((i) => i.remove());
    return (c.textContent ?? '').trim();
  });
}

/** PDF simples, uma linha de texto por item (para testar a importação). */
export function pdfDeLinhas(linhas) {
  const texto = (l) => l.replace(/[\\()]/g, '\\$&');
  const fluxo = Buffer.from(`BT /F1 8 Tf 40 800 Td 10 TL\n${linhas.map((l) => `(${texto(l)}) Tj T*`).join('\n')}\nET`, 'latin1');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  const partes = [Buffer.from('%PDF-1.4\n')];
  const posicoes = [];
  let tamanho = partes[0].length;
  const por = (b) => (partes.push(b), (tamanho += b.length));
  objetos.forEach((o, i) => {
    posicoes.push(tamanho);
    por(Buffer.from(`${i + 1} 0 obj\n`));
    if (o) por(Buffer.from(o));
    else por(Buffer.concat([Buffer.from(`<< /Length ${fluxo.length} >>\nstream\n`), fluxo, Buffer.from('\nendstream')]));
    por(Buffer.from('\nendobj\n'));
  });
  const inicio = tamanho;
  por(Buffer.from(`xref\n0 6\n0000000000 65535 f \n${posicoes.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${inicio}\n%%EOF`));
  return Buffer.concat(partes);
}
