// Sobe o "ng serve" (que usa o emulador), roda os testes de ponta a ponta e encerra.
// Uso: npm run e2e  (o emulador é iniciado pelo firebase emulators:exec)
import { execFileSync, spawn } from 'node:child_process';
import { servir } from './servidor-estatico.mjs';

// Build de produção com service worker apontando para o emulador (teste do PWA).
execFileSync('npx', ['ng', 'build', '--configuration', 'pwa-teste'], { stdio: 'inherit' });
const estatico = await servir('dist/pwa-teste/browser', 4301);

const servidor = spawn('npx', ['ng', 'serve', '--port', '4300', '--no-hmr'], { stdio: ['ignore', 'pipe', 'inherit'], detached: true });
let saida = '';
await new Promise((resolver, rejeitar) => {
  const t = setTimeout(() => rejeitar(new Error('ng serve não subiu')), 180000);
  servidor.on('exit', (codigo) => rejeitar(new Error(`ng serve terminou (código ${codigo}); a porta 4300 está ocupada?`)));
  servidor.stdout.on('data', (d) => {
    saida += d;
    if (/Local:\s+http/.test(saida)) {
      clearTimeout(t);
      resolver();
    }
  });
});

const teste = spawn('node', ['--test', '--test-concurrency=1', process.env.E2E_ARQUIVOS ?? 'e2e/*.test.mjs'], {
  stdio: 'inherit',
  env: { ...process.env, URL_APP: 'http://localhost:4300', URL_PWA: 'http://127.0.0.1:4301' },
});
const codigo = await new Promise((r) => teste.on('exit', r));
try {
  process.kill(-servidor.pid, 'SIGTERM');
} catch {}
estatico.close();
process.exit(codigo ?? 1);
