/**
 * Linhas de texto de um PDF, na ordem do documento. Tudo acontece no aparelho:
 * o arquivo não é enviado a lugar nenhum. A biblioteca (grande) só é baixada
 * aqui; roda na própria página porque os arquivos são pequenos.
 */
export async function linhasDoPdf(arquivo: Blob): Promise<string[]> {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    // @ts-expect-error a biblioteca não traz os tipos deste arquivo
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
  ]);
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
  const tarefa = pdf.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), verbosity: 0 });
  try {
    const doc = await tarefa.promise;
    const linhas: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      let linha = '';
      for (const i of items) {
        if (!('str' in i)) continue;
        linha += i.str;
        if (i.hasEOL) {
          linhas.push(linha);
          linha = '';
        }
      }
      linhas.push(linha);
    }
    return linhas;
  } catch (e) {
    throw new Error((e as Error).name === 'PasswordException' ? 'Este PDF tem senha. Baixe sem senha ou use OFX/CSV.' : 'Não consegui abrir este PDF. Baixe o arquivo de novo.');
  } finally {
    void tarefa.destroy();
  }
}
