import path from 'node:path';
import express from 'express';
import { env } from './config/env';
import { requestContext } from './middleware/requestContext';
import { applySecurityMiddleware } from './middleware/security';
import { errorHandler, notFound } from './middleware/errorHandler';
import routes from './routes';
import fileRoutes from './routes/file.routes';

export function createApp() {
  const app = express();

  applySecurityMiddleware(app);
  app.use(requestContext);
  // Local development uploads are sent as base64 JSON. 12 MB covers a 5 MB
  // customer image / 10 MB evidence image plus base64 overhead.
  app.use(express.json({ limit: '12mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api/v1', routes);
  app.use('/files', fileRoutes);
  // Only buckets intended for catalog/storefront delivery are mounted
  // anonymously. Private uploads are reachable through the signed routes only.
  for (const bucket of ['product-images', 'product-videos', 'shop-images', 'public-media'] as const) {
    app.use(`/files/${bucket}`, express.static(path.resolve(env.LOCAL_STORAGE_DIR, bucket), {
      fallthrough: true,
      dotfiles: 'deny',
      index: false,
    }));
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
