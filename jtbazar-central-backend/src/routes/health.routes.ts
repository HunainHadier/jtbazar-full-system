import { Router } from 'express';
import { checkDatabase } from '../config/database';
import { realtimeRedisStatus } from '../modules/realtime/server';

const router = Router();

router.get('/', async (_req, res) => {
  const db = await checkDatabase();
  res.status(200).json({
    status: db.status === 'up' ? 'ok' : 'degraded',
    service: 'jtbazar-central-backend',
    version: '0.1.0',
    timestamp: new Date().toISOString(),
    checks: { db },
  });
});

router.get('/ready', async (_req, res) => {
  const db = await checkDatabase();
  const redis = realtimeRedisStatus();
  if (db.status !== 'up' || (redis.configured && !redis.ready)) {
    res.status(503).json({ status: 'not_ready', checks: { db, redis } });
    return;
  }
  res.status(200).json({ status: 'ready', checks: { db, redis } });
});

export default router;
