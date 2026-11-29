import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

export const AUDIT_DATABASE_NAME = 'jtbazar_dev';
export const AUDIT_ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost']);
export const AUDIT_ALLOWED_PORT = '3307';

let loaded = false;

/**
 * Loads .env.test and fails closed unless the target is the approved local dev DB.
 * This guard is used by tests, seeds and verification scripts; it never reaches
 * any host or database name outside the owner-approved boundary.
 */
export function loadAuditTestEnv(): URL {
  if (loaded && process.env.DATABASE_URL) {
    return assertAuditDatabaseUrl(process.env.DATABASE_URL);
  }

  const candidates = [
    path.resolve(process.cwd(), '.env.test'),
    path.resolve(__dirname, '..', '.env.test'),
  ];
  const envPath = candidates.find((candidate) => fs.existsSync(candidate));
  if (!envPath) {
    throw new Error('BLOCKED: .env.test was not found. Refusing to run without approved DB config.');
  }

  const result = dotenv.config({ path: envPath, override: true });
  if (result.error) {
    throw new Error(`BLOCKED: could not load .env.test: ${result.error.message}`);
  }
  loaded = true;
  return assertAuditDatabaseUrl(process.env.DATABASE_URL);
}

export function assertAuditDatabaseUrl(value?: string | null): URL {
  if (!value) {
    throw new Error('BLOCKED: DATABASE_URL is missing.');
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('BLOCKED: DATABASE_URL is not a valid URL.');
  }

  if (url.protocol !== 'mysql:') {
    throw new Error(`BLOCKED: protocol ${url.protocol} is not allowed.`);
  }
  if (!AUDIT_ALLOWED_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(`BLOCKED: host ${url.hostname} is not allowed.`);
  }
  if (url.port !== AUDIT_ALLOWED_PORT) {
    throw new Error(`BLOCKED: port ${url.port || '(default)'} is not allowed.`);
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (database !== AUDIT_DATABASE_NAME) {
    throw new Error(`BLOCKED: database ${database} is not allowed.`);
  }
  return url;
}
