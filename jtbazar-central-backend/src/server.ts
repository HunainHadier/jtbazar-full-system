import { createServer } from 'node:http';
import { createApp } from './app';
import { disconnectDatabase } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import { startStorageCleanupWorker, stopStorageCleanupWorker } from './modules/storage/cleanup';
import { createRealtimeServer, stopRealtimeServer } from './modules/realtime/server';
import { flushLogs, logEvent } from './modules/logging';

const app = createApp();

const server = createServer(app);
createRealtimeServer(server);
server.listen(env.PORT, () => {
  logger.info('JTBazar backend started', {
    port: env.PORT,
    environment: env.NODE_ENV,
    storageDriver: env.STORAGE_DRIVER,
    r2Enabled: env.R2_ENABLED,
  });
  void startStorageCleanupWorker();
  logEvent({
    eventType: 'system.started',
    category: 'job',
    severity: 'info',
    entityType: 'application',
    entityId: 'central-backend',
    action: 'startup',
    status: 'success',
    metadata: { port: env.PORT, environment: env.NODE_ENV },
  });
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutting down JTBazar backend', { signal });
  void stopRealtimeServer().then(async () => {
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    stopStorageCleanupWorker();
    await flushLogs();
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
