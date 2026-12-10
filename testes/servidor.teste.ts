import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('a regra de segurança do site libera exatamente o script que está no index.html', () => {
  const scripts = [...readFileSync('index.html', 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!), regra = readFileSync('servidor/Caddyfile', 'utf8');
  assert.equal(scripts.length, 1);
  assert.ok(regra.includes(`'sha256-${createHash('sha256').update(scripts[0]!).digest('base64')}'`), 'mudou o script do index.html: atualize o sha256 no Caddyfile');
});
