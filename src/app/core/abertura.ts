/** Tela de abertura (HTML e estilos no index.html, para aparecer antes do app). */
const elemento = () => document.getElementById('abertura');

export function textoDaAbertura(texto: string): void {
  const el = elemento()?.querySelector('.abertura-texto');
  if (el) el.textContent = texto;
}

export function fecharAbertura(): void {
  const el = elemento();
  if (!el) return;
  el.classList.add('saindo');
  setTimeout(() => el.remove(), 200);
}

/** O app não abriu (ex.: caiu a internet ao baixar): explica e deixa tentar de novo. */
export function falhaNaAbertura(): void {
  const el = elemento();
  if (!el || el.classList.contains('falhou')) return;
  textoDaAbertura('Não foi possível abrir o app. Confira a internet e tente de novo.');
  el.classList.add('falhou');
}
