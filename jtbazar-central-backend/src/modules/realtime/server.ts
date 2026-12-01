import type { Server as HttpServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { NotificationAudience, Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { verifyAccessToken } from '../auth/tokens';
import { createClient } from 'redis';
import { createAdapter } from '@socket.io/redis-adapter';

let io: SocketServer | null = null;
let timer: NodeJS.Timeout | null = null;
let redisPub: ReturnType<typeof createClient> | null = null;
let redisSub: ReturnType<typeof createClient> | null = null;
let redisReady = false;
let redisConfigured = false;

export function validateRedisUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!['redis:', 'rediss:'].includes(parsed.protocol)) return null;
    return trimmed;
  } catch {
    return null;
  }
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
  const origins = allowedOrigins();
  io = new SocketServer(httpServer, {
    cors: origins.length ? { origin: origins, credentials: true } : { origin: false },
  });
  if (env.REDIS_URL.trim()) {
    redisConfigured = true;
    const redisUrl = validateRedisUrl(env.REDIS_URL);
    if (!redisUrl) throw new Error('REDIS_URL must use redis:// or rediss://');
    redisPub = createClient({ url: redisUrl });
    redisSub = redisPub.duplicate();
    redisPub.on('error', (error) => {
      redisReady = false;
      logger.error('Socket Redis publisher connection error', { reason: error instanceof Error ? error.name : 'RedisError' });
    });
    redisSub.on('error', (error) => {
      redisReady = false;
      logger.error('Socket Redis subscriber connection error', { reason: error instanceof Error ? error.name : 'RedisError' });
    });
    redisPub.on('ready', () => logger.info('Socket Redis publisher connected'));
    redisSub.on('ready', () => logger.info('Socket Redis subscriber connected'));
    redisPub.on('reconnecting', () => logger.warn('Socket Redis publisher reconnecting'));
    redisSub.on('reconnecting', () => logger.warn('Socket Redis subscriber reconnecting'));
    void Promise.all([redisPub.connect(), redisSub.connect()])
      .then(() => {
        io!.adapter(createAdapter(redisPub!, redisSub!));
        redisReady = true;
        logger.info('Socket.IO Redis adapter enabled');
      })
      .catch((error) => {
        redisReady = false;
        logger.error('Socket.IO Redis adapter unavailable', { reason: error instanceof Error ? error.name : 'RedisConnectionError' });
      });
  } else {
    logger.info('Socket.IO running in single-instance mode', { redis: 'disabled' });
  }

  io.use(async (socket, next) => {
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
  if (!io) return;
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
    }
  }
}

function startRealtimeDispatcher() {
  if (timer) return;
  timer = setInterval(() => { void dispatchBatch().catch((error) => logger.error('Realtime dispatcher failed', { error: error instanceof Error ? error.message : 'Unknown error' })); }, 5_000);
}

export function realtimeRedisStatus() {
  return redisConfigured
    ? { configured: true, ready: redisReady }
    : { configured: false, ready: true };
}

export function stopRealtimeServer(): Promise<void> {
  if (timer) { clearInterval(timer); timer = null; }
  const closeRedis = Promise.all([
    redisPub?.isOpen ? redisPub.quit().catch(() => redisPub!.disconnect()) : Promise.resolve(),
    redisSub?.isOpen ? redisSub.quit().catch(() => redisSub!.disconnect()) : Promise.resolve(),
  ]).then(() => { redisPub = null; redisSub = null; });
  const closeIo = io ? new Promise<void>((resolve) => io!.close(() => { io = null; resolve(); })) : Promise.resolve();
  return Promise.all([closeIo, closeRedis]).then(() => undefined);
}
