import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { env } from './env';
import { logger } from './logger';

function mysqlConnectionConfig(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'mysql:') {
    throw new Error('DATABASE_URL must use the mysql:// scheme');
  }

  const database = parsed.pathname.replace(/^\//, '');
  if (!database) {
    throw new Error('DATABASE_URL must include a database name');
  }

  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';

  return {
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
    connectionLimit: 5,
    // MySQL 8 can require RSA key retrieval for password authentication when
    // TLS is not configured. Permit this only over the local loopback network.
    ...(isLoopback ? { allowPublicKeyRetrieval: true } : {}),
  };
}

const adapter = new PrismaMariaDb(mysqlConnectionConfig(env.DATABASE_URL));

export const prisma = new PrismaClient({
  adapter,
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export interface DatabaseCheck {
  status: 'up' | 'down';
  latencyMs: number;
  error?: string;
}

export async function checkDatabase(): Promise<DatabaseCheck> {
  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1 AS ok`;
    return { status: 'up', latencyMs: Date.now() - startedAt };
  } catch (error) {
    logger.error('Database health check failed', {
      reason: error instanceof Error ? error.name : 'UnknownError',
    });
    return { status: 'down', latencyMs: Date.now() - startedAt, error: 'Database unavailable' };
  }
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
