import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { Role, UserStatus, SellerStatus, PublicationStatus, ModerationStatus } from '@prisma/client';
import { loadAuditTestEnv } from './auditDbGuard';

loadAuditTestEnv();

const STATE_PATH = path.resolve(__dirname, '.audit-seed-state.json');
const TEST_EMAIL_SUFFIX = '@test.local';
const TEST_EMAIL_PREFIX = 'audit+';
const TEST_NAME_PREFIX = 'audit-';

const SETTINGS: Record<string, unknown> = {
  'store.delivery_fee': 0,
  'store.free_delivery_enabled': true,
  'store.commission_percent': 10,
  'store.cod_enabled': true,
  'store.return_window_days': 7,
  'store.additional_delivery_fee': 0,
  'store.delivery_pricing': {
    origin_lat: 31.5204,
    origin_lng: 74.3587,
    slabs: [{ max_km: 1000, fee: 0 }],
  },
};

type SavedSetting = { key: string; value: unknown; existed: boolean };

async function connect() {
  const { prisma } = await import('../src/config/database');
  return prisma;
}

function isTestEmail(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(TEST_EMAIL_PREFIX) && value.endsWith(TEST_EMAIL_SUFFIX));
}

async function ensureUser(
  prisma: Awaited<ReturnType<typeof connect>>,
  email: string,
  role: Role,
  status: UserStatus = UserStatus.ACTIVE,
  googleOnly = false,
) {
  if (!isTestEmail(email)) throw new Error(`BLOCKED: seed email ${email} is not tagged audit+*@test.local.`);
  const passwordHash = googleOnly
    ? null
    : email === 'audit+totp@test.local'
      ? 'audit-totp-password-hash'
      : 'audit-seed-password-hash';
  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      passwordHash,
      googleSubject: googleOnly ? `audit-google-sub-${email}` : null,
      fullName: `${TEST_NAME_PREFIX}${email.split('+')[1].split('@')[0]}`,
      status,
      roles: { create: [{ role }] },
    },
    update: {
      passwordHash,
      googleSubject: googleOnly ? `audit-google-sub-${email}` : null,
      fullName: `${TEST_NAME_PREFIX}${email.split('+')[1].split('@')[0]}`,
      status,
    },
  });
  // Scoped to this tagged test user only.
  await prisma.userRole.deleteMany({ where: { userId: user.id } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  return user;
}

export async function seed() {
  const prisma = await connect();
  const totp = await import('../src/modules/auth/totp');
  const crypto = await import('../src/modules/auth/crypto');

  const passwordHash = await bcrypt.hash('AuditTest123!', 12);
  const users = [
    { email: 'audit+customer@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+vendor@test.local', role: Role.VENDOR, status: UserStatus.ACTIVE },
    { email: 'audit+admin@test.local', role: Role.ADMIN, status: UserStatus.ACTIVE },
    { email: 'audit+driver@test.local', role: Role.DRIVER, status: UserStatus.ACTIVE },
    { email: 'audit+suspended@test.local', role: Role.CUSTOMER, status: UserStatus.SUSPENDED },
    { email: 'audit+totp@test.local', role: Role.ADMIN, status: UserStatus.ACTIVE },
    { email: 'audit+reset-totp@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+reset-recovery@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+reset-plain@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+reset-session@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+password-change@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+suspend-target@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+mfa-enable@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+mfa-disable@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE },
    { email: 'audit+google-only@test.local', role: Role.CUSTOMER, status: UserStatus.ACTIVE, googleOnly: true },
  ];

  const saved: SavedSetting[] = [];
  for (const key of Object.keys(SETTINGS)) {
    const existing = await prisma.appSetting.findUnique({ where: { key } });
    saved.push({ key, value: existing?.value ?? null, existed: Boolean(existing) });
  }
  fs.writeFileSync(STATE_PATH, JSON.stringify(saved, null, 2), 'utf8');

  for (const item of users) {
    const googleOnly = 'googleOnly' in item && item.googleOnly === true;
    await ensureUser(prisma, item.email, item.role, item.status, googleOnly);
    if (!googleOnly) {
      await prisma.user.update({ where: { email: item.email }, data: { passwordHash } });
    }
  }

  for (const email of ['audit+totp@test.local', 'audit+reset-totp@test.local', 'audit+mfa-disable@test.local']) {
    const totpUser = await prisma.user.findUniqueOrThrow({ where: { email } });
    const secret = totp.generateTotpSecret();
    await prisma.mfaFactor.upsert({
      where: { userId_type: { userId: totpUser.id, type: 'TOTP' } },
      create: {
        userId: totpUser.id,
        type: 'TOTP',
        secretEncrypted: crypto.encryptSecret(secret),
        enabled: true,
        verifiedAt: new Date(),
      },
      update: {
        secretEncrypted: crypto.encryptSecret(secret),
        enabled: true,
        verifiedAt: new Date(),
      },
    });
  }

  const vendor = await prisma.user.findUniqueOrThrow({ where: { email: 'audit+vendor@test.local' } });
  const seller = await prisma.sellerProfile.upsert({
    where: { userId: vendor.id },
    create: {
      userId: vendor.id,
      shopName: 'audit-seed-shop',
      slug: 'audit-seed-shop',
      description: 'Tagged Step 0 seed seller',
      currentAddress: 'audit-123 Street, Lahore',
      completeAddress: 'audit-123 Street, Lahore',
      shopHours: {},
      status: SellerStatus.APPROVED,
      vendorType: 'ecommerce',
      commissionEnabled: true,
    },
    update: { status: SellerStatus.APPROVED, vendorLocked: false },
  });

  const category = await prisma.category.upsert({
    where: { slug: 'audit-seed-category' },
    create: { name: 'audit-seed-category', slug: 'audit-seed-category', isActive: true, isFoodCategory: false },
    update: { name: 'audit-seed-category', isActive: true, isFoodCategory: false },
  });

  const product = await prisma.product.upsert({
    where: { slug: 'audit-seed-product' },
    create: {
      name: 'audit-seed-product',
      slug: 'audit-seed-product',
      sku: 'audit-seed-sku',
      price: 1000,
      sellerId: seller.id,
      categoryId: category.id,
      publicationStatus: PublicationStatus.PUBLISHED,
      moderationStatus: ModerationStatus.APPROVED,
      trackInventory: true,
      vendorBasePrice: 1000,
      commissionPercent: 10,
    },
    update: {
      name: 'audit-seed-product',
      price: 1000,
      publicationStatus: PublicationStatus.PUBLISHED,
      moderationStatus: ModerationStatus.APPROVED,
      vendorBasePrice: 1000,
      commissionPercent: 10,
    },
  });
  const inventory = await prisma.inventory.findFirst({
    where: { productId: product.id, variantId: null },
  });
  if (inventory) {
    await prisma.inventory.update({ where: { id: inventory.id }, data: { quantity: 100 } });
  } else {
    await prisma.inventory.create({ data: { productId: product.id, variantId: null, quantity: 100 } });
  }

  for (const [key, value] of Object.entries(SETTINGS)) {
    await prisma.appSetting.upsert({
      where: { key },
      create: { key, value: value as never },
      update: { value: value as never },
    });
  }

  await prisma.$disconnect();
  console.log('seeded tagged Step 0 fixtures on local jtbazar_dev at 127.0.0.1:3307');
}

export async function cleanup() {
  const prisma = await connect();

  // Delete only tagged test rows; every deleteMany has an explicit scoped where.
  await prisma.order.deleteMany({
    where: {
      OR: [
        { customer: { email: { startsWith: TEST_EMAIL_PREFIX, endsWith: TEST_EMAIL_SUFFIX } } },
        { customerEmail: { startsWith: TEST_EMAIL_PREFIX, endsWith: TEST_EMAIL_SUFFIX } },
        { customerName: { startsWith: TEST_NAME_PREFIX } },
      ],
    },
  });
  await prisma.supportTicket.deleteMany({
    where: {
      OR: [
        { requester: { email: { startsWith: TEST_EMAIL_PREFIX, endsWith: TEST_EMAIL_SUFFIX } } },
        { requesterName: { startsWith: TEST_NAME_PREFIX } },
        { subject: { startsWith: TEST_NAME_PREFIX } },
      ],
    },
  });
  await prisma.notificationOutbox.deleteMany({
    where: {
      OR: [
        { recipientEmail: { startsWith: TEST_EMAIL_PREFIX, endsWith: TEST_EMAIL_SUFFIX } },
        { recipient: { email: { startsWith: TEST_EMAIL_PREFIX, endsWith: TEST_EMAIL_SUFFIX } } },
      ],
    },
  });
  await prisma.productCampaign.deleteMany({
    where: { name: { startsWith: TEST_NAME_PREFIX } },
  });
  await prisma.promotion.deleteMany({
    where: {
      OR: [
        { title: { startsWith: TEST_NAME_PREFIX } },
        { couponCode: { startsWith: TEST_NAME_PREFIX } },
      ],
    },
  });
  await prisma.storageObject.deleteMany({
    where: { storageKey: { startsWith: TEST_NAME_PREFIX } },
  });
  await prisma.product.deleteMany({
    where: {
      OR: [
        { name: { startsWith: TEST_NAME_PREFIX } },
        { slug: { startsWith: TEST_NAME_PREFIX } },
        { sku: { startsWith: TEST_NAME_PREFIX } },
      ],
    },
  });
  await prisma.category.deleteMany({
    where: {
      OR: [
        { name: { startsWith: TEST_NAME_PREFIX } },
        { slug: { startsWith: TEST_NAME_PREFIX } },
      ],
    },
  });
  await prisma.sellerProfile.deleteMany({
    where: {
      OR: [
        { user: { email: { startsWith: TEST_EMAIL_PREFIX, endsWith: TEST_EMAIL_SUFFIX } } },
        { shopName: { startsWith: TEST_NAME_PREFIX } },
        { slug: { startsWith: TEST_NAME_PREFIX } },
      ],
    },
  });
  await prisma.user.deleteMany({
    where: {
      OR: [
        { email: { startsWith: TEST_EMAIL_PREFIX, endsWith: TEST_EMAIL_SUFFIX } },
        { fullName: { startsWith: TEST_NAME_PREFIX } },
      ],
    },
  });

  if (fs.existsSync(STATE_PATH)) {
    const saved = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')) as SavedSetting[];
    for (const entry of saved) {
      if (entry.existed) {
        await prisma.appSetting.upsert({
          where: { key: entry.key },
          create: { key: entry.key, value: entry.value as never },
          update: { value: entry.value as never },
        });
      } else {
        await prisma.appSetting.deleteMany({ where: { key: entry.key } });
      }
    }
    fs.unlinkSync(STATE_PATH);
  }

  const storageRoot = process.env.LOCAL_STORAGE_DIR;
  if (storageRoot && fs.existsSync(storageRoot)) {
    for (const entry of fs.readdirSync(storageRoot, { withFileTypes: true })) {
      if (entry.name.includes(TEST_NAME_PREFIX)) {
        fs.rmSync(path.join(storageRoot, entry.name), { recursive: true, force: true });
      }
    }
  }

  await prisma.$disconnect();
  console.log('removed tagged Step 0 test rows and restored settings');
}

async function main() {
  const command = process.argv[2] || 'seed';
  if (command === '--cleanup') await cleanup();
  else if (command === 'seed') await seed();
  else throw new Error(`Unknown seed command: ${command}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
