import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 3 }),
  disconnectDatabase: vi.fn().mockResolvedValue(undefined),
  prisma: {},
}));

import { createApp } from '../src/app';

describe('Health API', () => {
  const app = createApp();

  it('returns liveness with database status', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.service).toBe('jtbazar-central-backend');
    expect(response.body.checks.db.status).toBe('up');
    expect(response.headers['x-trace-id']).toBeDefined();
  });

  it('exposes an OpenAPI document', async () => {
    const response = await request(app).get('/api/v1/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe('3.0.3');
    expect(response.body.paths['/health']).toBeDefined();
  });

  it('returns the standard error envelope for unknown routes', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.traceId).toBeDefined();
  });
});
