// Gera uma fonte de ícones Material Symbols só com os ícones usados no app
// (a fonte completa tem 4 MB). Rodar ao usar um ícone novo:
//   node scripts/icones.mjs [caminho do python com fonttools]
// Requer fonttools (pip install fonttools brotli).
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const python = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'python3';
const nomes = new Set();
function varrer(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) varrer(p);
    else if (/\.(ts|html)$/.test(f) && !f.endsWith('.spec.ts')) {
      const t = readFileSync(p, 'utf8');
      for (const m of t.matchAll(/<mat-icon[^>]*>\s*([a-z0-9_]+)\s*<\/mat-icon>/g)) nomes.add(m[1]);
      for (const m of t.matchAll(/icone: '([a-z0-9_]+)'/g)) nomes.add(m[1]);
      for (const m of t.matchAll(/icone="([a-z0-9_]+)"/g)) nomes.add(m[1]);
      // <mat-icon>{{ cond ? 'a' : 'b' }}</mat-icon>
      for (const m of t.matchAll(/<mat-icon[^>]*>\s*\{\{([^}]*)\}\}\s*<\/mat-icon>/g)) {
        for (const q of m[1].matchAll(/'([a-z0-9_]+)'/g)) nomes.add(q[1]);
      }
    }
  }
}
varrer('src/app');
const lista = [...nomes].sort();
if (process.argv.includes('--conferir')) {
  const salvos = readFileSync('public/fonts/icones.txt', 'utf8').trim().split(/\r?\n/);
  const faltando = lista.filter((n) => !salvos.includes(n));
  if (faltando.length) {
    console.error(`Ícones sem fonte: ${faltando.join(', ')}. Rode: node scripts/icones.mjs`);
    process.exit(1);
  }
  console.log(`Fonte de ícones em dia (${lista.length} ícones).`);
  process.exit(0);
}
writeFileSync('public/fonts/icones.txt', lista.join('\n') + '\n');
execFileSync(python, ['scripts/icones.py'], { stdio: 'inherit' });
console.log(`${lista.length} ícones: ${lista.join(', ')}`);
