# Phase 2 — Centralized MySQL Data Model

Schema: `prisma/schema.prisma`
First migration: `prisma/migrations/20261129000000_init/migration.sql`
Validation: `npx prisma validate` — passed.

## Exact table count: 48

The model is intentionally normalized. Duplicate Supabase-era tables (`buyer_complaints` vs `marketplace_cases`, manual vs normal driver/OTP tables) were merged into single lifecycle tables.

| Domain | Tables | Count | Why |
|---|---|---:|---|
| Identity, auth, profile | `User`, `UserRole`, `RefreshToken`, `MfaFactor`, `AuthChallenge`, `Address` | 6 | One identity store for web/vendor/admin/mobile; hashed refresh tokens and single-use challenges; reusable addresses. |
| Catalog and inventory | `Category`, `SellerProfile`, `Product`, `ProductMedia`, `ProductVariant`, `Inventory`, `InventoryMovement`, `ProductDeletionRequest`, `CartItem`, `WishlistItem`, `Review` | 11 | Product/variant/media split keeps catalog queryable; inventory ledger records every stock change instead of overwriting silently. |
| Ordering and fulfillment | `Order`, `OrderItem`, `PaymentTransaction`, `AdminOrderNote`, `OrderCancellationRequest`, `VendorPickup`, `DeliveryBatch`, `DeliveryBatchOrder`, `DriverApplication`, `DriverAssignment`, `DriverEvent`, `CustomerDriverAccess`, `DeliveryOtpSecret` | 13 | Single order state machine with `source = WEBSITE / ANDROID / MANUAL`; shared pickup/batch/driver flow replaces duplicate normal/manual tables. |
| Post-sale and finance | `Case`, `RefundRecord`, `SettlementBatch`, `SettlementItem` | 4 | One case table for return/refund/complaint/damage/wrong-item; auditable refunds and seller settlements. |
| Engagement and content | `Promotion`, `HomepageHero`, `ProductCampaign`, `ProductCampaignItem`, `NewsletterSubscriber`, `SupportTicket`, `SupportMessage`, `Notification`, `PushToken` | 9 | Promotions, campaigns and support are first-class entities with moderation/status fields; notification records are separate from delivery workers. |
| Infrastructure and config | `NotificationOutbox`, `AuditLog`, `StorageObject`, `StorageCleanupJob`, `AppSetting` | 5 | Transactional outbox, append-only audit trail, tracked local/R2 storage objects and DB-backed configuration replace hard-coded IDs and ad-hoc config. |

## Integrity and safety properties

- 48 `CREATE TABLE` statements in the initial migration.
- 105 foreign-key constraints with explicit `ON DELETE` / `ON UPDATE` behavior.
- 80 declared indexes/unique indexes.
- UUIDs from existing clients remain `CHAR(36)`.
- Money uses `DECIMAL(12,2)` PKR; timestamps use `DATETIME(6)` UTC.
- `JSON` is used only where the old schema used JSON/arrays, with Zod validation planned at API boundaries.
- No plaintext OTP, Google subject leak or refresh-token columns: `otpHash`, `codeHash`, `tokenHash`, `secretEncrypted` and unique `googleSubject` only.
- `AuthChallenge.codeHash` is nullable because MFA challenges verify TOTP against the encrypted factor secret instead of storing an email OTP code.
- No service-role or Supabase-specific table/function in the SQL.
- Prisma 7 datasource URL lives in `prisma.config.ts` via `DATABASE_URL`; the schema file has no `url`.

## Migration application

The migration SQL was generated offline from the schema. It has **not** been applied to any database.

To apply locally:

```bash
cp .env.example .env
# Fill DATABASE_URL with the local jtbazar_app password only.
npm run prisma:migrate
```

`prisma migrate dev` must only ever target `127.0.0.1:3307/jtbazar_dev`. Production Supabase and any live database remain out of scope.
