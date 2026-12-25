import { describe, expect, it } from 'vitest';
import { compararVersao, versaoNovaDoRelease } from './atualizacao';

const hash = 'a'.repeat(64);
const release = (tag: string, digest: string | null = `sha256:${hash}`) => ({
  tag_name: tag,
  assets: [
    { name: 'outro.txt', browser_download_url: 'https://x/outro.txt', digest },
    { name: `plano-de-vida-${tag.slice(1)}.apk`, browser_download_url: 'https://x/app.apk', digest },
  ],
});

describe('atualização do app', () => {
  it('compara versões por número, não por texto', () => {
    expect(compararVersao('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compararVersao('1.9.0', '1.9.0')).toBe(0);
    expect(compararVersao('1.8.9', '1.9.0')).toBeLessThan(0);
  });

  it('acha o APK de uma versão maior que a instalada', () => {
    expect(versaoNovaDoRelease(release('v1.10.0'), '1.9.0')).toEqual({ versao: '1.10.0', url: 'https://x/app.apk', sha256: hash });
  });

  it('ignora versão igual ou menor, release sem APK, sem hash ou resposta inesperada', () => {
    expect(versaoNovaDoRelease(release('v1.9.0'), '1.9.0')).toBeNull();
    expect(versaoNovaDoRelease(release('v1.8.0'), '1.9.0')).toBeNull();
    expect(versaoNovaDoRelease(release('v2.0.0', null), '1.9.0')).toBeNull();
    expect(versaoNovaDoRelease({ tag_name: 'v2.0.0', assets: [] }, '1.9.0')).toBeNull();
    expect(versaoNovaDoRelease({ message: 'Not Found' }, '1.9.0')).toBeNull();
    expect(versaoNovaDoRelease(null, '1.9.0')).toBeNull();
  });
});
