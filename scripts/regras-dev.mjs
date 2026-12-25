// Gera firestore.dev.rules (só para o emulador) a partir de firestore.rules.
// No emulador o "dono" é o usuário de teste com e-mail dono@teste.local,
// já que o UID do login de teste muda a cada vez.
import { readFileSync, writeFileSync } from 'node:fs';

const EMAIL_DONO_TESTE = 'dono@teste.local';
const original = readFileSync('firestore.rules', 'utf8');
const linha = "return uid == 'UID_DO_DONO'; // DONO";
if (!original.includes(linha)) {
  console.error('firestore.rules: linha do dono não encontrada.');
  process.exit(1);
}
const dev = original.replace(
  linha,
  `return request.auth.token.email == '${EMAIL_DONO_TESTE}' && request.auth.token.email_verified == true; // DONO (emulador)`,
);
writeFileSync(
  'firestore.dev.rules',
  '// GERADO por scripts/regras-dev.mjs. Não editar. Só para o emulador.\n' + dev,
);
console.log(`firestore.dev.rules gerado (dono de teste: ${EMAIL_DONO_TESTE}).`);
