import { OutboxStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  isConfigured: vi.fn(() => true),
  findMany: vi.fn(),
  updateMany: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../src/config/database', () => ({
  prisma: {
    notificationOutbox: {
      findMany: mocks.findMany,
      updateMany: mocks.updateMany,
      update: mocks.update,
    },
  },
}));

vi.mock('../src/modules/notifications/mailer', () => ({
  isEmailDeliveryConfigured: mocks.isConfigured,
  sendEmail: mocks.sendEmail,
}));

import { encryptSecret } from '../src/modules/auth/crypto';
import { tick } from '../src/modules/notifications/worker';

const outboxRow = {
  id: 'outbox-1',
  attempts: 0,
  recipientEmail: 'buyer@example.com',
  subject: 'Your JTBazar verification code',
  payload: {
    purpose: 'LOGIN_OTP',
    encryptedCode: encryptSecret('123456'),
    expiresInSeconds: 600,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isConfigured.mockReturnValue(true);
  mocks.findMany.mockReset();
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.update.mockResolvedValue({});
  mocks.sendEmail.mockResolvedValue(undefined);
});

function queueRow() {
  mocks.findMany
    .mockResolvedValueOnce([{ id: outboxRow.id }])
    .mockResolvedValueOnce([outboxRow]);
}

describe('SMTP outbox worker', () => {
  it('decrypts the OTP and marks the row as sent', async () => {
    queueRow();
    await tick();

    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'buyer@example.com',
      text: expect.stringContaining('123456'),
      html: expect.stringContaining('background:#173f32'),
    }));
    const sent = mocks.sendEmail.mock.calls[0][0] as { html: string };
    expect(sent.html).toContain('123456');
    expect(sent.html).toContain('© JTBazar. All rights reserved.');
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: outboxRow.id },
      data: expect.objectContaining({ status: OutboxStatus.SENT }),
    });
  });

  it('retries a failed delivery with backoff and no plaintext code in the error', async () => {
    queueRow();
    mocks.sendEmail.mockRejectedValueOnce(new Error('SMTP connection failed'));
    await tick();

    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: outboxRow.id },
      data: expect.objectContaining({
        status: OutboxStatus.PENDING,
        attempts: 1,
        lastError: 'SMTP connection failed',
      }),
    });
  });

  it('delivers non-OTP outbox rows with the branded order template', async () => {
    const orderRow = {
      id: 'outbox-order',
      attempts: 0,
      recipientEmail: 'buyer@example.com',
      subject: 'Order JT-1 placed',
      payload: { event: 'order_placed', order_number: 'JT-1', total: 999 },
    };
    mocks.findMany
      .mockResolvedValueOnce([{ id: orderRow.id }])
      .mockResolvedValueOnce([orderRow]);

    await tick();

    const sent = mocks.sendEmail.mock.calls[0][0] as { text: string; html: string };
    expect(sent.text).toContain('Your Order Is Confirmed');
    expect(sent.html).toContain('JT-1');
    expect(sent.html).toContain('background:#f4f6f3');
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: orderRow.id },
      data: expect.objectContaining({ status: OutboxStatus.SENT }),
    });
  });

  it('does nothing while SMTP delivery is disabled', async () => {
    mocks.isConfigured.mockReturnValueOnce(false);
    await tick();
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
