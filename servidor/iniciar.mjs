// Liga o site (Caddy) e a entrada do MCP no mesmo contêiner. Se um cair, o contêiner reinicia inteiro.
import { spawn } from 'node:child_process';

const site = spawn('caddy', ['run', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile'], { stdio: 'inherit' });
site.on('error', (e) => { console.error(e.message); process.exit(1); });
site.on('exit', (codigo) => process.exit(codigo ?? 1));
for (const sinal of ['SIGTERM', 'SIGINT']) process.on(sinal, () => site.kill(sinal));
await import('./mcp.mjs');
