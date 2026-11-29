import { Router } from 'express';
import { checkDatabase } from '../config/database';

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
  if (db.status !== 'up') {
    res.status(503).json({ status: 'not_ready', checks: { db } });
    return;
  }
  res.status(200).json({ status: 'ready', checks: { db } });
});

export default router;
