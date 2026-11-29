// Shared helpers for the seven JTBazar E2E flow scripts.
// Step 0 test artifact: all rows are tagged audit-* / audit+*@test.local.
// It refuses to run unless the approved local dev DB is explicitly confirmed.
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';

const envPath = path.resolve(process.cwd(), '.env.test');
if (!fs.existsSync(envPath)) {
  throw new Error('BLOCKED: .env.test was not found. Refusing to run without approved DB config.');
}
const loaded = dotenv.config({ path: envPath, override: true });
if (loaded.error) throw new Error(`BLOCKED: could not load .env.test: ${loaded.error.message}`);

const APPROVED_HOSTS = new Set(['127.0.0.1', 'localhost']);
const APPROVED_DB = 'jtbazar_dev';
const APPROVED_PORT = '3307';

export const BASE_URL = process.env.E2E_BASE_URL || 'http://127.0.0.1:4000/api/v1';

export function assertApprovedLocalDb() {
  const raw = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error('BLOCKED: no approved DATABASE_URL was supplied.');

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('BLOCKED: DATABASE_URL is not a valid URL.');
  }
  if (url.protocol !== 'mysql:') throw new Error(`BLOCKED: protocol ${url.protocol} is not allowed.`);
  if (!APPROVED_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(`BLOCKED: host ${url.hostname} is not allowed.`);
  }
  if (url.port !== APPROVED_PORT) throw new Error(`BLOCKED: port ${url.port || '(default)'} is not allowed.`);

  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (database !== APPROVED_DB) throw new Error(`BLOCKED: database ${database} is not allowed.`);

  if (process.env.E2E_CONFIRM_ISOLATED !== '1') {
    throw new Error('BLOCKED: set E2E_CONFIRM_ISOLATED=1 to confirm local dev test data only.');
  }
  const secret = process.env.E2E_JWT_SECRET || process.env.JWT_ACCESS_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('BLOCKED: JWT secret must be at least 32 characters.');
  }
  return url;
}

let prisma;
export function db() {
  const url = assertApprovedLocalDb();
  if (!prisma) {
    const adapter = new PrismaMariaDb({
      host: url.hostname,
      port: Number(url.port),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.replace(/^\//, '')),
      connectionLimit: 5,
    });
    prisma = new PrismaClient({ adapter });
  }
  return prisma;
}

export async function disconnect() {
  if (prisma) await prisma.$disconnect();
}

export function tokenFor(user, roles = ['CUSTOMER'], aal = 'aal2') {
  const secret = assertApprovedLocalDb() && (process.env.E2E_JWT_SECRET || process.env.JWT_ACCESS_SECRET);
  return jwt.sign(
    {
      userId: user.id,
      sessionId: `audit-${user.id}`,
      roles,
      aal,
      mfaVerified: true,
      amr: [{ method: 'pwd' }, { method: 'otp' }],
    },
    secret,
    { expiresIn: '15m', issuer: 'jtbazar-central-backend', audience: 'jtbazar-clients' },
  );
}

export async function api(path, { method = 'GET', token, body, query } = {}) {
  const url = new URL(`${BASE_URL}${path}`);
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  });
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!response.ok) {
    const error = new Error(`${method} ${path} -> ${response.status} ${text.slice(0, 500)}`);
    error.status = response.status;
    error.body = parsed;
    throw error;
  }
  return parsed;
}

export function must(condition, message) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

export function uid(prefix = 'audit') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function ensureUser(email, roles = ['CUSTOMER']) {
  if (!email.startsWith('audit+') || !email.endsWith('@test.local')) {
    throw new Error(`BLOCKED: test email ${email} is not tagged audit+*@test.local.`);
  }
  const client = db();
  let user = await client.user.findUnique({ where: { email } });
  if (!user) {
    user = await client.user.create({
      data: {
        email,
        passwordHash: 'audit-password-hash-not-used',
        fullName: `audit-${email.split('+')[1].split('@')[0]}`,
        status: 'ACTIVE',
        roles: { create: roles.map((role) => ({ role })) },
      },
    });
  }
  return user;
}

export async function ensureCategory(name, isFoodCategory = false) {
  const client = db();
  const auditName = name.startsWith('audit-') ? name : `audit-${name}`;
  const slug = uid('category');
  return client.category.create({
    data: { name: auditName, slug, isActive: true, isFoodCategory },
  });
}

export async function ensureSeller(user, overrides = {}) {
  const client = db();
  const existing = await client.sellerProfile.findUnique({ where: { userId: user.id } });
  if (existing) {
    return client.sellerProfile.update({
      where: { id: existing.id },
      data: { status: 'APPROVED', vendorLocked: false, ...overrides },
    });
  }
  const slug = uid('shop');
  return client.sellerProfile.create({
    data: {
      userId: user.id,
      shopName: `audit-${slug}`,
      slug,
      description: 'Tagged Step 0 seeded seller',
      currentAddress: 'audit-123 Street, Lahore',
      completeAddress: 'audit-123 Street, Lahore',
      shopHours: {},
      status: 'APPROVED',
      vendorType: 'ecommerce',
      ...overrides,
    },
  });
}

export async function ensureProduct({ sellerId = null, categoryId = null, price = 1000, commissionPercent = 10, ...overrides }) {
  const client = db();
  const slug = uid('product');
  const product = await client.product.create({
    data: {
      name: `audit-${slug}`,
      slug,
      sku: uid('sku'),
      price,
      sellerId,
      categoryId,
      publicationStatus: 'PUBLISHED',
      moderationStatus: 'APPROVED',
      trackInventory: true,
      vendorBasePrice: price,
      commissionPercent,
      ...overrides,
    },
  });
  await client.inventory.create({
    data: { productId: product.id, variantId: null, quantity: overrides.dailyAvailableQuantity ?? 100 },
  });
  return product;
}

export function orderBody({ customer, items, couponCode }) {
  const body = {
    customer_name: 'audit-Customer',
    customer_phone: '03001234567',
    customer_email: customer.email,
    shipping_address: {
      recipient_name: 'audit-Customer',
      phone: '03001234567',
      address_line_1: 'audit-123 Street',
      city: 'Lahore',
      province: 'Punjab',
      postal_code: '54000',
      latitude: 31.5204,
      longitude: 74.3587,
    },
    items,
    idempotency_key: uid('idem'),
    delivery_lat: 31.5204,
    delivery_lng: 74.3587,
    delivery_location_name: 'audit-Address',
    platform: 'website',
  };
  if (couponCode) body.coupon_code = couponCode;
  return body;
}

export async function placeOrder(token, customer, items, couponCode) {
  return api('/orders', { method: 'POST', token, body: orderBody({ customer, items, couponCode }) });
}

export async function markDeliveredFixture(orderItemId) {
  // Fixture only: the centralized API has no driver OTP/proof completion endpoint.
  // This is a tagged test-data write used to reach settlement/refund paths.
  return db().orderItem.update({
    where: { id: orderItemId },
    data: { deliveryStatus: 'DELIVERED', vendorFulfillmentStatus: 'DELIVERED' },
  });
}

export async function runFlow(name, fn) {
  try {
    assertApprovedLocalDb();
    console.log(`[RUN] ${name}`);
    await fn();
    console.log(`[PASS] ${name}`);
  } catch (error) {
    console.error(`[FAIL] ${name}: ${error && error.message ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    await disconnect();
  }
}
