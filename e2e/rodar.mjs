// Sobe o "ng serve" (que usa o emulador), roda os testes de ponta a ponta e encerra.
// Uso: npm run e2e  (o emulador é iniciado pelo firebase emulators:exec)
import { spawn } from 'node:child_process';

const servidor = spawn('npx', ['ng', 'serve', '--port', '4300'], { stdio: ['ignore', 'pipe', 'inherit'], detached: true });
let saida = '';
await new Promise((resolver, rejeitar) => {
  const t = setTimeout(() => rejeitar(new Error('ng serve não subiu')), 180000);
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
  env: { ...process.env, URL_APP: 'http://localhost:4300' },
});
const codigo = await new Promise((r) => teste.on('exit', r));
try {
  process.kill(-servidor.pid, 'SIGTERM');
} catch {}
process.exit(codigo ?? 1);
