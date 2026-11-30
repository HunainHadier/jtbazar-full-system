import { createApp } from './app';
import { disconnectDatabase } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import { startStorageCleanupWorker, stopStorageCleanupWorker } from './modules/storage/cleanup';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info('JTBazar backend started', {
    port: env.PORT,
    environment: env.NODE_ENV,
    storageDriver: env.STORAGE_DRIVER,
    r2Enabled: env.R2_ENABLED,
  });
  void startStorageCleanupWorker();
});

function shutdown(signal: string): void {
  logger.info('Shutting down JTBazar backend', { signal });
  server.close(async () => {
    stopStorageCleanupWorker();
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
