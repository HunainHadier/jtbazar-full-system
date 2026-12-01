import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/database', () => ({
  checkDatabase: vi.fn(), disconnectDatabase: vi.fn(),
  prisma: { $transaction: vi.fn(), supportTicket: { findFirst: vi.fn(), create: vi.fn() }, notificationOutbox: { create: vi.fn() } },
}));

import { prisma } from '../src/config/database';
import { createApp } from '../src/app';

const db = prisma as unknown as Record<string, any>;
const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
  db.supportTicket.findFirst.mockResolvedValue(null);
  db.supportTicket.create.mockResolvedValue({ id: '7d81392d-38f6-41df-a7d0-64d9305bc6d8', status: 'OPEN', subject: 'Help' });
  db.notificationOutbox.create.mockResolvedValue({ id: 'outbox-1' });
});

describe('Guest support requests', () => {
  it('records a guest ticket and sends no immediate account deletion', async () => {
    const response = await request(app).post('/api/v1/public/support/tickets').send({
      requester_name: 'Guest User', requester_email: 'guest@example.com', subject: 'Order question', message: 'I need help with an order number 123.',
    });
    expect(response.status).toBe(201);
    expect(response.body.ticket.id).toBe('7d81392d-38f6-41df-a7d0-64d9305bc6d8');
    expect(db.supportTicket.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ requesterId: null, requesterEmail: 'guest@example.com' }) }));
  });

  it('returns the existing active request for a recent duplicate', async () => {
    db.supportTicket.findFirst.mockResolvedValue({ id: '7d81392d-38f6-41df-a7d0-64d9305bc6d8', status: 'OPEN', subject: 'Order question' });
    const response = await request(app).post('/api/v1/public/support/tickets').send({
      requester_name: 'Guest User', requester_email: 'guest@example.com', subject: 'Order question', message: 'I need help with an order number 123.',
    });
    expect(response.status).toBe(200);
    expect(response.body.duplicate).toBe(true);
    expect(db.supportTicket.create).not.toHaveBeenCalled();
  });

  it('validates guest email and request content', async () => {
    const response = await request(app).post('/api/v1/public/support/tickets').send({
      requester_name: 'X', requester_email: 'not-email', subject: 'x', message: 'short',
    });
    expect(response.status).toBe(400);
    expect(db.supportTicket.create).not.toHaveBeenCalled();
  });

  it('records deletion requests as reviewable tickets without deleting users', async () => {
    const response = await request(app).post('/api/v1/public/account-deletion-requests').send({
      requester_name: 'Guest User', requester_email: 'guest@example.com', subject: 'Account deletion request', message: 'Please review my account deletion request.',
    });
    expect(response.status).toBe(201);
    expect(db.supportTicket.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ requesterId: null, subject: 'Account deletion request' }) }));
  });
});
