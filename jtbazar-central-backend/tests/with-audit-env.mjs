// Runs a command after loading .env.test through the Step 0 DB guard.
// Usage: node tests/with-audit-env.mjs <command...>
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import dotenv from 'dotenv';

const envPath = path.resolve(process.cwd(), '.env.test');
if (!fs.existsSync(envPath)) {
  throw new Error('BLOCKED: .env.test was not found. Refusing to run without approved DB config.');
}
const loaded = dotenv.config({ path: envPath, override: true });
if (loaded.error) throw new Error(`BLOCKED: could not load .env.test: ${loaded.error.message}`);

const url = new URL(process.env.DATABASE_URL || '');
if (url.protocol !== 'mysql:') throw new Error(`BLOCKED: protocol ${url.protocol} is not allowed.`);
if (!new Set(['127.0.0.1', 'localhost']).has(url.hostname.toLowerCase())) {
  throw new Error(`BLOCKED: host ${url.hostname} is not allowed.`);
}
if (url.port !== '3307') throw new Error(`BLOCKED: port ${url.port || '(default)'} is not allowed.`);
if (decodeURIComponent(url.pathname.replace(/^\//, '')) !== 'jtbazar_dev') {
  throw new Error('BLOCKED: database is not jtbazar_dev.');
}

const command = process.argv.slice(2).join(' ');
if (!command) throw new Error('Usage: node tests/with-audit-env.mjs <command...>');

const child = spawn(command, {
  shell: true,
  stdio: 'inherit',
  env: process.env,
});
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
