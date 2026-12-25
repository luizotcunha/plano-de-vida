/** Atualização do app Android pelos Releases do GitHub. */
export interface VersaoNova {
  versao: string;
  url: string;
  sha256: string;
}

/** Compara versões "1.2.3": positivo se a > b. */
export function compararVersao(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/**
 * Versão nova a partir da resposta de /releases/latest, ou nulo se não houver:
 * a tag precisa ser maior que a instalada e o release precisa ter o APK com SHA-256.
 */
export function versaoNovaDoRelease(release: unknown, instalada: string): VersaoNova | null {
  const r = release as { tag_name?: string; assets?: { name?: string; browser_download_url?: string; digest?: string | null }[] } | null;
  const versao = /^v(\d+\.\d+\.\d+)$/.exec(r?.tag_name ?? '')?.[1];
  if (!versao || compararVersao(versao, instalada) <= 0) return null;
  const apk = r?.assets?.find((a) => a.name === `plano-de-vida-${versao}.apk`);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(apk?.digest ?? '')?.[1];
  return apk?.browser_download_url && sha256 ? { versao, url: apk.browser_download_url, sha256 } : null;
}
