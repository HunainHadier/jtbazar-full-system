import type { Server as HttpServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { NotificationAudience, Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { verifyAccessToken } from '../auth/tokens';
import { logEvent } from '../logging';
import { createClient } from 'redis';
import { createAdapter } from '@socket.io/redis-adapter';
import { RedisAdapterLifecycle } from './redisLifecycle';

let io: SocketServer | null = null;
let timer: NodeJS.Timeout | null = null;
let redisPub: ReturnType<typeof createClient> | null = null;
let redisSub: ReturnType<typeof createClient> | null = null;
let redisConfigured = false;
const redisLifecycle = new RedisAdapterLifecycle();
let redisConnectPromise: Promise<void> | null = null;

export function validateRedisUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!['redis:', 'rediss:'].includes(parsed.protocol) || !parsed.hostname) return null;
    return trimmed;
  } catch {
    return null;
  }
}

export function isSocketAdmissionAllowed(redisIsConfigured: boolean, redisIsReady: boolean): boolean {
  return !redisIsConfigured || redisIsReady;
}

function allowedOrigins(): string[] {
  const raw = env.SOCKET_ALLOWED_ORIGINS.trim() || env.CORS_ALLOWED_ORIGINS.trim();
  return raw ? raw.split(',').map((value) => value.trim()).filter(Boolean) : [];
}

async function authenticateSocket(token: unknown) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('UNAUTHENTICATED');
  let claims;
  try {
    claims = verifyAccessToken(token.trim());
  } catch {
    throw new Error('INVALID_ACCESS_TOKEN');
  }
  const session = await prisma.refreshToken.findFirst({
    where: { familyId: claims.sessionId, userId: claims.userId },
    orderBy: { createdAt: 'desc' },
    select: { revokedAt: true, expiresAt: true, aal: true, mfaVerified: true, user: { select: { id: true, status: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) throw new Error('SESSION_REVOKED');
  if (session.user.status !== 'ACTIVE') throw new Error('ACCOUNT_NOT_ACTIVE');
  const roles = await prisma.userRole.findMany({ where: { userId: claims.userId }, select: { role: true } });
  const roleNames = [...new Set([...claims.roles, ...roles.map((row) => row.role)])];
  return { claims, roleNames };
}

export function createRealtimeServer(httpServer: HttpServer): SocketServer {
  if (io) return io;
  redisConfigured = Boolean(env.REDIS_URL.trim());
  const redisUrl = redisConfigured ? validateRedisUrl(env.REDIS_URL) : null;
  if (redisConfigured && !redisUrl) throw new Error('REDIS_URL must be a valid redis:// or rediss:// URL');
  const origins = allowedOrigins();
  io = new SocketServer(httpServer, {
    cors: origins.length ? { origin: origins, credentials: true } : { origin: false },
  });
  if (redisConfigured && redisUrl) {
    redisPub = createClient({ url: redisUrl });
    redisSub = redisPub.duplicate();
    const updateRedisState = (transition: string) => {
      const wasReady = realtimeRedisStatus().ready;
      const installAdapter = () => {
        const previousAdapter = io!.of('/').adapter;
        if (typeof previousAdapter.close === 'function') {
          void Promise.resolve(previousAdapter.close()).catch((error) => {
            logger.warn('Previous Socket.IO adapter close failed during Redis recovery', { reason: error instanceof Error ? error.name : 'AdapterCloseError' });
          });
        }
        io!.adapter(createAdapter(redisPub!, redisSub!));
      };
      let ready = false;
      try {
        if (redisPub && redisSub) {
          redisLifecycle.update('publisher', redisPub.isReady, installAdapter);
          ready = redisLifecycle.update('subscriber', redisSub.isReady, installAdapter);
        }
      } catch (error) {
        logger.error('Socket.IO Redis adapter installation failed', { reason: error instanceof Error ? error.name : 'AdapterError' });
      }
      if (ready !== wasReady) {
        logger[ready ? 'info' : 'warn'](`Socket Redis ${ready ? 'ready' : 'degraded'}`, { mode: ready ? 'multi-instance' : 'unavailable', transition });
        if (!ready) io?.disconnectSockets(true);
      }
    };
    for (const [client, label] of [[redisPub, 'publisher'], [redisSub, 'subscriber']] as const) {
      client.on('error', (error) => {
        updateRedisState(`${label}-error`);
        logger.error(`Socket Redis ${label} error`, { reason: error instanceof Error ? error.name : 'RedisError' });
      });
      client.on('ready', () => {
        logger.info(`Socket Redis ${label} connected`);
        updateRedisState(`${label}-ready`);
      });
      client.on('reconnecting', () => {
        updateRedisState(`${label}-reconnecting`);
        logger.warn(`Socket Redis ${label} reconnecting`);
      });
      client.on('end', () => {
        updateRedisState(`${label}-end`);
      });
    }
    // node-redis owns reconnect retries after the initial connect attempt. A failed
    // initial Promise does not prevent later `ready` events from installing adapter.
    redisConnectPromise = Promise.all([redisPub.connect(), redisSub.connect()])
      .then(() => { updateRedisState('initial-connect'); })
      .catch((error) => {
        updateRedisState('initial-connect-failed');
        logger.error('Socket.IO Redis unavailable; socket admission is gated', { reason: error instanceof Error ? error.name : 'RedisConnectionError' });
      });
  } else {
    logger.info('Socket.IO running in single-instance mode', { redis: 'disabled' });
  }

  io.use(async (socket, next) => {
    if (!isSocketAdmissionAllowed(redisConfigured, realtimeRedisStatus().ready)) {
      next(new Error('REALTIME_NOT_READY'));
      return;
    }
    try {
      const auth = await authenticateSocket(socket.handshake.auth?.token);
      socket.data.userId = auth.claims.userId;
      socket.data.roles = auth.roleNames;
      next();
    } catch (error) {
      next(error instanceof Error ? error : new Error('SOCKET_AUTH_REJECTED'));
    }
  });

  io.on('connection', (socket) => {
    const userId = String(socket.data.userId);
    const roles = socket.data.roles as string[];
    void socket.join(`user:${userId}`);

    socket.on('subscribe:vendor', async (ack?: (response: { ok: boolean; error?: string }) => void) => {
      try {
        if (!roles.includes('SELLER') && !roles.includes('VENDOR')) throw new Error('FORBIDDEN');
        const seller = await prisma.sellerProfile.findUnique({ where: { userId }, select: { id: true, status: true } });
        if (!seller) throw new Error('FORBIDDEN');
        await socket.join(`vendor:${seller.id}`);
        ack?.({ ok: true });
      } catch (error) {
        ack?.({ ok: false, error: error instanceof Error ? error.message : 'FORBIDDEN' });
      }
    });

    socket.on('subscribe:admin', async (ack?: (response: { ok: boolean; error?: string }) => void) => {
      if (!roles.includes('ADMIN')) {
        ack?.({ ok: false, error: 'FORBIDDEN' });
        return;
      }
      await socket.join('admin');
      ack?.({ ok: true });
    });
  });

  startRealtimeDispatcher();
  return io;
}

function roomForAudience(event: { audience: NotificationAudience; userId: string | null; sellerId: string | null }): string | null {
  if (event.audience === NotificationAudience.ADMIN) return 'admin';
  if (event.audience === NotificationAudience.VENDOR && event.sellerId) return `vendor:${event.sellerId}`;
  if (event.audience === NotificationAudience.CUSTOMER && event.userId) return `user:${event.userId}`;
  return null;
}

async function dispatchBatch(): Promise<void> {
  if (!io || (redisConfigured && !realtimeRedisStatus().ready)) return;
  const rows = await prisma.$queryRaw<Array<{
    id: string; sequence: bigint; name: string; audience: NotificationAudience;
    userId: string | null; sellerId: string | null; payload: unknown;
    attempts: number; createdAt: Date;
  }>>(Prisma.sql`
    SELECT id, sequence, name, audience, userId, sellerId, payload, attempts, createdAt
    FROM RealtimeEvent
    WHERE status = 'PENDING' AND nextAttemptAt <= UTC_TIMESTAMP(6)
    ORDER BY sequence ASC LIMIT 100
  `);
  if (!rows.length) return;
  for (const row of rows) {
    const claimed = await prisma.$executeRaw(Prisma.sql`
      UPDATE RealtimeEvent SET status = 'PROCESSING', updatedAt = UTC_TIMESTAMP(6)
      WHERE id = ${row.id} AND status = 'PENDING'
    `);
    if (claimed !== 1) continue;
    const room = roomForAudience(row);
    if (!room) {
      await prisma.$executeRaw(Prisma.sql`
        UPDATE RealtimeEvent SET status = 'DEAD_LETTER', lastError = 'No authorized room.', updatedAt = UTC_TIMESTAMP(6) WHERE id = ${row.id}
      `);
      continue;
    }
    try {
      io.to(room).emit(row.name, {
        id: row.id,
        sequence: row.sequence.toString(),
        name: row.name,
        createdAt: row.createdAt.toISOString(),
        payload: row.payload,
      });
      await prisma.$executeRaw(Prisma.sql`
        UPDATE RealtimeEvent SET status = 'SENT', deliveredAt = UTC_TIMESTAMP(6), lastError = NULL, updatedAt = UTC_TIMESTAMP(6) WHERE id = ${row.id}
      `);
    } catch (error) {
      const attempts = row.attempts + 1;
      const status = attempts >= 5 ? 'DEAD_LETTER' : 'PENDING';
      const delaySeconds = Math.min(60 * 2 ** attempts, 3600);
      await prisma.$executeRaw(Prisma.sql`
        UPDATE RealtimeEvent SET status = ${status}, attempts = ${attempts},
          nextAttemptAt = DATE_ADD(UTC_TIMESTAMP(6), INTERVAL ${delaySeconds} SECOND),
          lastError = ${error instanceof Error ? error.message.slice(0, 1000) : 'Delivery failed.'},
          updatedAt = UTC_TIMESTAMP(6)
        WHERE id = ${row.id}
      `);
      logger.error('Realtime event delivery failed', { eventId: row.id, eventName: row.name });
      logEvent({
        eventType: 'notification.realtime_delivery_failed',
        category: 'notification',
        severity: status === 'DEAD_LETTER' ? 'error' : 'warn',
        entityType: 'realtime_event',
        entityId: row.id,
        action: 'realtime_dispatch',
        status: status === 'DEAD_LETTER' ? 'dead_letter' : 'retry',
        metadata: { eventName: row.name, attempt: attempts },
      });
    }
  }
}

function startRealtimeDispatcher() {
  if (timer) return;
  timer = setInterval(() => {
    void dispatchBatch().catch((error) => {
      logger.error('Realtime dispatcher failed', { error: error instanceof Error ? error.message : 'Unknown error' });
      logEvent({
        eventType: 'job.realtime_dispatcher.failed',
        category: 'job',
        severity: 'error',
        entityType: 'background_job',
        entityId: 'realtime_dispatcher',
        action: 'dispatch_batch',
        status: 'failed',
        metadata: { reason: error instanceof Error ? error.name : 'UnknownError' },
      });
    });
  }, 5_000);
}

export function realtimeRedisStatus() {
  return redisConfigured
    ? { configured: true, ready: redisLifecycle.isReady(), adapterInstalled: redisLifecycle.isAdapterInstalled(), mode: redisLifecycle.isReady() ? 'multi-instance' : 'degraded' as const }
    : { configured: false, ready: true, adapterInstalled: false, mode: 'single-instance' as const };
}

export function stopRealtimeServer(): Promise<void> {
  if (timer) { clearInterval(timer); timer = null; }
  redisLifecycle.reset();
  const closeClient = async (client: typeof redisPub) => {
    if (!client) return;
    if (client.isOpen) {
      try { await client.quit(); }
      catch { await client.disconnect(); }
    } else {
      await client.disconnect();
    }
  };
  const closeRedis = Promise.all([
    closeClient(redisPub),
    closeClient(redisSub),
  ]).then(() => { redisPub = null; redisSub = null; redisConnectPromise = null; redisLifecycle.reset(); redisConfigured = false; });
  const closeIo = io ? new Promise<void>((resolve) => io!.close(() => { io = null; resolve(); })) : Promise.resolve();
  return Promise.all([closeIo, closeRedis]).then(() => undefined);
}
