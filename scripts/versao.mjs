// Versão do app nos três lugares em que ela aparece.
//   npm run versao 1.11.1              grava
//   node scripts/versao.mjs --conferir  confere se estão iguais
import { readFileSync, writeFileSync } from 'node:fs';

const arquivos = {
  'package.json': /("version": ")([^"]+)(")/,
  'src/app/versao.ts': /(VERSAO_APP = ')([^']+)(')/,
  'public/versao.json': /("versao": ")([^"]+)(")/,
};
const arg = process.argv[2];
if (arg === '--conferir') {
  const versoes = Object.entries(arquivos).map(([a, re]) => [a, re.exec(readFileSync(a, 'utf8'))?.[2]]);
  if (new Set(versoes.map((v) => v[1])).size !== 1) {
    console.error('Versões diferentes:', Object.fromEntries(versoes));
    process.exit(1);
  }
  console.log(`Versão ${versoes[0][1]}.`);
} else if (/^\d+\.\d+\.\d+$/.test(arg ?? '')) {
  for (const [a, re] of Object.entries(arquivos)) writeFileSync(a, readFileSync(a, 'utf8').replace(re, `$1${arg}$3`));
  console.log(`Versão ${arg} gravada.`);
} else {
  console.error('Uso: npm run versao 1.2.3');
  process.exit(1);
}
