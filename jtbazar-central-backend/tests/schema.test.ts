import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const schemaPath = resolve(process.cwd(), 'prisma/schema.prisma');
const migrationPaths = [
  resolve(process.cwd(), 'prisma/migrations/20261129000000_init/migration.sql'),
  resolve(
    process.cwd(),
    'prisma/migrations/20261129190000_step1_auth_session_hardening/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261129200000_step2_google_bridge_replay/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261130010000_google_only_password_credential/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261130020000_product_deletion_history_preserve/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261130100000_cart_wishlist_variant_key/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261130110000_customer_address_default_key/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261130120000_checkout_cod_suborders/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261130150000_order_management_lifecycle/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261130153000_order_item_fulfillment_enum/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261130160000_dual_acceptance_platform_takeover/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261201000000_manual_order_management/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261202000000_promotions_marketing_manager/migration.sql',
  ),
  resolve(
    process.cwd(),
    'prisma/migrations/20261203000000_mobile_promotion_artwork/migration.sql',
  ),
];

const schema = readFileSync(schemaPath, 'utf8');
const migrationSql = migrationPaths.map((path) => readFileSync(path, 'utf8')).join('\n');
const envExample = readFileSync(resolve(process.cwd(), '.env.example'), 'utf8');
const auditDoc = readFileSync(resolve(process.cwd(), 'docs/AUDIT.md'), 'utf8');

const modelNames = [...schema.matchAll(/^model\s+([A-Za-z0-9_]+)/gm)].map((match) => match[1]);
const tableStatements = migrationSql.match(/^CREATE TABLE /gm) ?? [];
const foreignKeys = migrationSql.match(/FOREIGN KEY /g) ?? [];
const indexes = migrationSql.match(/^\s+(?:UNIQUE INDEX|INDEX) /gm) ?? [];

describe('Phase 2 — Prisma data model', () => {
  it('defines exactly 58 purposeful tables', () => {
    // The lifecycle migration adds OrderEvent and StockUnavailableReport;
    // the dual-acceptance migration adds PlatformTakeover, manual-order adds ManualOrderDraft,
    // and the marketing migration adds the vendor request and request-event tables.
    expect(modelNames).toHaveLength(58);
    expect(tableStatements).toHaveLength(56);
    expect(new Set(modelNames).size).toBe(58);
  });

  it('covers every planned domain with explicit ownership', () => {
    const requiredModels = [
      'User',
      'UserRole',
      'Address',
      'SellerProfile',
      'Product',
      'Inventory',
      'Order',
      'Suborder',
      'OrderItem',
      'DriverAssignment',
      'Case',
      'RefundRecord',
      'Promotion',
      'VendorBannerRequest',
      'VendorBannerRequestEvent',
      'SupportTicket',
      'NotificationOutbox',
      'AuditLog',
      'StorageObject',
      'AppSetting',
    ];

    for (const model of requiredModels) {
      expect(modelNames).toContain(model);
    }
  });

  it('uses referential integrity and indexes instead of loose JSON arrays', () => {
    expect(foreignKeys.length).toBeGreaterThanOrEqual(100);
    expect(indexes.length).toBeGreaterThanOrEqual(70);
    expect(migrationSql).toContain('ON DELETE CASCADE');
    expect(migrationSql).toContain('ON UPDATE CASCADE');
    expect(schema).toMatch(/defaultScopeKey\s+String\?\s+@unique\s+@db\.Char\(36\)/);
    expect(migrationSql).toContain('Address_defaultScopeKey_key');
    expect(schema).toMatch(/idempotencyFingerprint\s+String\?\s+@db\.Char\(64\)/);
    expect(schema).toMatch(/model Suborder \{/);
    expect(migrationSql).toContain('Suborder_orderId_ownerKey_key');
    expect(migrationSql).toContain('OrderItem_suborderId_fkey');
    expect(migrationSql).toMatch(/Inventory_quantity_nonnegative_chk.*quantity.*>= 0/s);
    expect(migrationSql).toContain('DEFAULT CHARACTER SET utf8mb4');
  });

  it('never stores plaintext OTPs, refresh tokens or service-role access', () => {
    expect(schema).toContain('otpHash');
    expect(schema).toContain('googleSubject');
    expect(schema).toContain('codeHash   String?');
    expect(schema).not.toMatch(/otpCode|otp_code/i);
    expect(schema).toMatch(/tokenHash\s+String\s+@unique\s+@db\.Char\(64\)/);
    expect(migrationSql).not.toMatch(/SUPABASE|service_role/i);
    expect(auditDoc).toContain('No repository was edited');
  });

  it('unifies duplicate legacy domains', () => {
    expect(schema).toContain('model Case {');
    expect(schema).not.toContain('model BuyerComplaint');
    expect(schema).toContain('source                      OrderSource');
    expect(schema).toContain('caseKind       CaseKind');
    expect(schema).toContain('model DeliveryOtpSecret {');
  });

  it('moves the datasource URL out of the schema for Prisma 7', () => {
    const datasource = schema.match(/datasource db \{([\s\S]*?)\}/)?.[1] ?? '';
    expect(datasource).not.toMatch(/url\s*=/);
    expect(datasource).toContain('provider = "mysql"');
  });

  it('keeps local-only storage and disabled R2 as the default', () => {
    expect(envExample).toContain('mysql://jtbazar_app:CHANGE_ME@127.0.0.1:3307/jtbazar_dev');
    expect(envExample).toContain('STORAGE_DRIVER=local');
    expect(envExample).toContain('R2_ENABLED=false');
    expect(envExample).not.toMatch(/root\s*:/i);
  });
});
