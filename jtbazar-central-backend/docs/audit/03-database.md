# 03 - Database Audit (Prisma / MySQL)

**Scope:** `E:\Personal doc\jtbazar-central-backend` Prisma schema, init migration, schema diff/migrate status, and supporting route evidence.  
**Audit mode:** READ-ONLY. No schema/migrations/config modified. No real DB data touched.  

## Verification tags

- `[VERIFIED-BY-RUNNING]` - command executed in this audit session.
- `[READ-ONLY]` - derived from static file inspection.
- `[NOT-VERIFIED]` - cannot be proven safely from available evidence/commands.

## Safe command evidence

| Command | Result | Tag |
|---|---|---|
| `npm run prisma:validate` (`package.json:15`, run in backend root) | `The schema at prisma\schema.prisma is valid 🚀` | `[VERIFIED-BY-RUNNING]` |
| `npm run prisma:migrate:status` (`package.json:18`) | Datasource MySQL `jtbazar_dev@127.0.0.1:3307`; 1 migration found; `Database schema is up to date!` | `[VERIFIED-BY-RUNNING]` |
| `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | `No difference detected.` Exit code 0 | `[VERIFIED-BY-RUNNING]` |
| `SHOW CREATE TABLE` against clearly separate test DB | Not executed - no separate test DB identified/provided; audit must not touch real DB | `[NOT-VERIFIED]` |
| `prisma db pull` | Not executed - forbidden because it writes schema | `[NOT-VERIFIED]` |

## Stage C findings

### C1 - Schema/migration is internally consistent with configured dev DB

- Prisma datasource/provider is MySQL (`prisma/schema.prisma:8-10`) `[READ-ONLY]`.
- Init migration creates the same core tables/enums/FKs/uniques as schema (`prisma/migrations/20261129000000_init/migration.sql:1-1191`, continues to end of file; 1091 lines total) `[READ-ONLY]`.
- `migrate diff` reported no difference and migrate status reported up-to-date on `jtbazar_dev@127.0.0.1:3307` `[VERIFIED-BY-RUNNING]`. This confirms schema-to-configured-datasource parity, but it is **not** proof of production DB parity because the datasource is a dev DB name and no separate test/prod-safe introspection was performed `[NOT-VERIFIED]`.

### C2 - Money fields are Decimal in Prisma/migration (positive), but JS money handling is still risky

- Money-like fields use `Decimal(12,2)` / `Decimal(5,2)` in schema: `Product.price/vendorBasePrice/commissionAmount/supplierCost/fulfillmentExpense/minimumProfit/foodUnitPrice/discountPercent/commissionPercent` (`schema.prisma:632,646-648,660-667`), `Order.subtotal/deliveryFee/discountAmount/total` (`schema.prisma:852-855`), `OrderItem.unitPrice/lineTotal/collectedAmount/vendorBasePriceSnapshot/commissionPercentSnapshot/commissionAmountSnapshot` (`schema.prisma:913-925`), `PaymentTransaction.amount` (`schema.prisma:952`), `DeliveryBatch.deliveryFee` (`schema.prisma:1025`), `DeliveryBatchOrder.feeAllocated` (`schema.prisma:1047`), `DriverAssignment.codCollectedAmount/cashReconciledAmount` (`schema.prisma:1094,1096`), `RefundRecord.amount` (`schema.prisma:1195`), `SettlementBatch.amount` (`schema.prisma:1220`), `SettlementItem.grossAmount/commissionAmount/payoutAmount` (`schema.prisma:1245-1247`), `Promotion.discountPercent` (`schema.prisma:1275`), `ProductCampaign.discountPercent/bundlePrice` (`schema.prisma:1322,1325`) `[READ-ONLY]`.
- Migration mirrors Decimal types (`migration.sql:146,184-185,198-200,212-214,217-219,257,377-380,423-425,430,433-435,454,522,541,586,588,675,695,718-720,746,792,795`) `[READ-ONLY]`.
- Risk remains because API code converts Decimals to JS numbers for calculation/serialization: `orders.routes.ts:32-35 money()` rounds via `Math.round(parsed*100)/100`; `admin.routes.ts:87-95 num/decimalNumber()` converts Decimal objects through `Number(toString())`; settlement/refund/manual-order math uses JS number arithmetic (`admin.routes.ts:1662-1671,2273-2277,2379-2391`) `[READ-ONLY]`. See `08-money.md` for severity.

### C3 - Required business-rule objects: present/partial/missing

| Required object | Status | Evidence | Tag |
|---|---|---|---|
| `vendor_kind` / vendor type | **Partial / naming drift** | `SellerProfile.vendorType String? @db.VarChar(40)` exists (`schema.prisma:593`; `migration.sql:155`), and customer/vendor routes expose `vendor_type` (`src/routes/vendor.routes.ts:115`, `src/routes/customer.routes.ts:575,611`). No enum; no explicit `ecommerce|home_food` constraint in schema. No active-order guard or admin-only change workflow found in backend routes by static grep. | `[READ-ONLY]` |
| Home-food menu / daily availability / prep time | **Partial** | Category has `isFoodCategory` (`schema.prisma:557`). Product has `isDailyItem`, `dailyAvailableQuantity`, `dailyMinimumQuantity`, `dailyAvailableOn`, `dailyStatus`, food fields and `foodMetadata` (`schema.prisma:651-664`). Seller has `preparationMinutes`, `shopIsOpen`, `minimumOrderValue`, `shopHours` (`schema.prisma:584-602`). No dedicated home-food menu model; no dedicated daily-menu scheduling table; food separation is mostly flags/fields. | `[READ-ONLY]` |
| `order_events` / immutable order history table | **Missing** | No `OrderEvent`/`order_events` model in schema (`schema.prisma:840-1506` full scan). `DriverEvent` exists only for driver assignments (`schema.prisma:1116-1131`), not general order lifecycle history. Audit log exists but is generic (`schema.prisma:1447-1460`). | `[READ-ONLY]` |
| Ledger entries for money | **Missing as ledger** | `PaymentTransaction`, `RefundRecord`, `SettlementBatch`, `SettlementItem` exist (`schema.prisma:947-962,1189-1256`), but no double-entry/immutable ledger model (no `LedgerEntry`, `LedgerAccount`, debit/credit, balance). | `[READ-ONLY]` |
| Commission snapshots on order items | **Partial** | `OrderItem.vendorBasePriceSnapshot/commissionPercentSnapshot/commissionAmountSnapshot` exist (`schema.prisma:923-925`). Customer checkout creates order items without populating these snapshots (`src/routes/orders.routes.ts:478-491`). Admin manual order sets only `vendorBasePriceSnapshot = unit_price` (`src/routes/admin.routes.ts:1687`). Settlement recomputes commission from `lineTotal * commissionPercentSnapshot` and falls back to 0 when snapshot null (`src/routes/admin.routes.ts:2380-2391`). | `[READ-ONLY]` |
| Idempotency key | **Partial** | `Order.idempotencyKey` and unique `(customerId, idempotencyKey)` exist (`schema.prisma:874,896`; `migration.sql:399,407`). Checkout checks existing order by `customerId+idempotencyKey` before pricing/transaction (`src/routes/orders.routes.ts:428-441`). Good start, but unique allows multiple NULLs and there is no request-hash/conflict detection for same key with different payload. | `[READ-ONLY]` |
| Platform-owned seller record | **Missing / not explicit** | `Product.sellerId` nullable (`schema.prisma:626,672`), admin can create/update products with no seller (`src/routes/admin.routes.ts:414,454`), but no dedicated platform seller profile/flag, no no-commission enforcement rule tied to platform ownership identity. `SellerProfile` has no `isPlatformOwned` field (`schema.prisma:566-621`). | `[READ-ONLY]` |
| Driver `company_name` | **Present** | `DriverApplication.companyName` exists (`schema.prisma:1070`; `migration.sql:562`) and admin route updates it (`src/routes/admin.routes.ts:1859-1867`). | `[READ-ONLY]` |

### C4 - Foreign keys, onDelete, unique, indexes

**Positive / present** `[READ-ONLY]`:
- FKs are broadly present in migration for major relations (`migration.sql:978-1191+`). Prisma models declare relations with `onDelete` behaviors including Cascade/SetNull (`schema.prisma` relation fields throughout, e.g. `OrderItem.order` Cascade, product/seller SetNull `schema.prisma:932-936`).
- Unique constraints/indexes present for key identities: `User.email/googleSubject` (`schema.prisma:395-396`), `Category.slug`, `SellerProfile.userId/slug`, `Product.slug`, `Order.orderNumber`, `Order.customerId+idempotencyKey`, `VendorPickup.orderId+sellerId`, `DriverApplication.userId`, `DriverAssignment.orderId`, `DeliveryOtpSecret.assignmentId`, `SettlementItem.orderItemId`, `RefreshToken.tokenHash`, `PushToken.token`, `NotificationOutbox.dedupeKey`, `StorageObject.storageKey`, `AppSetting.key` (`schema.prisma` corresponding `@unique/@@unique` lines; migration equivalents).
- Review uniqueness exists: `@@unique([buyerId, orderId, targetType, productId, sellerId])` (`schema.prisma:786`; `migration.sql:317`).

**Gaps / risks** `[READ-ONLY]`:
- **SKU uniqueness missing.** `Product.sku` and `ProductVariant.sku` are nullable varchar with no unique index (`schema.prisma:629,714`; migration has no SKU unique). Business rule asks for SKU uniqueness; current schema allows duplicates/null collisions by design.
- **Idempotency unique is nullable.** `Order.idempotencyKey` nullable + composite unique (`schema.prisma:874,896`) means rows with NULL key are not deduplicated; MySQL unique behavior with NULLs should be treated carefully.
- **No DB-level money non-negative/check constraints.** Decimal columns allow negative values unless app enforces; schema/migration show no CHECK constraints for totals, quantities-as-money, commissions, refunds.
- **Review uniqueness includes nullable columns.** Unique on `productId/sellerId` nullable can permit duplicates depending on MySQL/engine/null semantics; needs runtime DB behavior verification `[NOT-VERIFIED]`.
- **OrderItem has no unique idempotency/business key** preventing duplicate item rows for same order/product/variant in manual/admin paths except app logic `[READ-ONLY]`.
- **Potential missing indexes for hot paths**: `Order.customerId`, `OrderItem.productId`, `OrderItem.orderId+sellerId` composite, `RefundRecord.status`, `Case.buyerId`, `DriverEvent.orderId`, `Notification.relatedOrderId` not explicitly indexed (some may be covered by FK behavior depending on engine, but Prisma schema does not declare them). `[NOT-VERIFIED]` for actual MySQL index presence beyond migration.

### C5 - Enums / status fields

- Schema uses Prisma enums for most status domains (`schema.prisma:12-391`). This is positive for constrained values, but enum changes require migrations and can be rigid for workflow evolution `[READ-ONLY]`.
- Notable non-enum/status string: `ProductDeletionRequest.status String @default("PENDING") @db.VarChar(20)` (`schema.prisma:797`; `migration.sql:328`) - bypasses DB enum safety `[READ-ONLY]`.
- `OrderStatus` includes `SHIPPED` but delivery rule states delivery always by JTBazar with pickup/OTP/proof/COD flow; shipped semantics may conflict with business model (`schema.prisma:100-108`) `[READ-ONLY]`.
- `PaymentMethod` includes non-COD methods (`BANK_TRANSFER`, `CARD`, `CASH`, `OTHER`) while rule says COD only (`schema.prisma:110-117`) `[READ-ONLY]`.

### C6 - Dead/duplicate/risky tables

- **Potential duplicate concepts:** `DeliveryBatch.deliveryFee` + `DeliveryBatchOrder.feeAllocated` + `Order.deliveryFee` create multiple fee representations (`schema.prisma:852-853,1025,1047`); risk of divergence `[READ-ONLY]`.
- **Generic audit log vs missing domain event log:** `AuditLog` exists (`schema.prisma:1447-1460`) but cannot substitute immutable `order_events` with actor/transition semantics required by business rule `[READ-ONLY]`.
- **Legacy/migration evidence present outside backend:** `E:\Personal doc\jt-bazar-dev\front-ecommerce\supabase\migrations` exists in workspace (seen from workspace root listing) `[READ-ONLY]`. Not inspected deeply here; treat as read-only legacy evidence only.

## Full ER summary (domain-grouped)

### Identity / Access
- `User` 1---* `UserRole`; self refs for suspension/assignment/review actors (`schema.prisma:393-472`).
- `User` 1---* `RefreshToken`, 1---* `MfaFactor`, 1---* `AuthChallenge` (`schema.prisma:474-519`).
- `User` 1---1 `SellerProfile` (`schema.prisma:416,568,606`).
- `User` 1---1 `DriverApplication` (`schema.prisma:419,1056-1080`).
- `CustomerDriverAccess` 1---1 `User` (`schema.prisma:1133-1142`).

### Catalog / Seller
- `Category` self-tree parent/children; 1---* `Product` (`schema.prisma:544-564,671`).
- `SellerProfile` 1---* `Product`, `Promotion`, `VendorPickup`, `Case`, `Review`, `ProductDeletionRequest`, `SettlementBatch/Item`, `OrderItem`, `SupportTicket` (`schema.prisma:609-619`).
- `Product` 1---* `ProductMedia`, `ProductVariant`, `Inventory`, `InventoryMovement`, `Review`, deletion requests, order/cart/wishlist/campaign items (`schema.prisma:674-684`).
- `ProductVariant` 1---* Inventory/Movement/OrderItem/Cart/Wishlist (`schema.prisma:723-729`).
- `Inventory` unique `(productId, variantId)`; tracks stock per product/variant (`schema.prisma:733-746`).

### Cart / Wishlist / Discovery
- `CartItem` unique `(userId,productId,variantId)`; FK to user/product/variant (`schema.prisma:810-824`).
- `WishlistItem` unique `(userId,productId,variantId)` (`schema.prisma:826-838`).
- Promotions: `Promotion`, `HomepageHero`, `ProductCampaign` + `ProductCampaignItem` join (`schema.prisma:1258-1347`).
- `NewsletterSubscriber` standalone (`schema.prisma:1349-1355`).

### Orders / Payments / Fulfillment
- `Order` 1---* `OrderItem`, `PaymentTransaction`, `AdminOrderNote`, `OrderCancellationRequest`, `VendorPickup`, `DriverAssignment`, `DriverEvent`, `DeliveryOtpSecret`, `Case`, `RefundRecord`, `SettlementItem`, `Review`, `Notification` (`schema.prisma:881-895`).
- `OrderItem` links Order/Product/Variant/Seller/DeliveryBatch; has snapshots, fulfillment/delivery status, commission snapshot fields (`schema.prisma:902-945`).
- `DeliveryBatch` 1---* `DeliveryBatchOrder` and `OrderItem` and `DriverAssignment` (`schema.prisma:1019-1054`).
- `VendorPickup` unique `(orderId,sellerId)` (`schema.prisma:1002-1017`).
- `DriverAssignment` unique `orderId`; 1---* `DriverEvent`; optional 1---1 `DeliveryOtpSecret` (`schema.prisma:1082-1158`).

### Post-purchase / Money / Support
- `Case` tied to order/item/buyer/seller; 1---* `RefundRecord` (`schema.prisma:1160-1215`).
- `SettlementBatch` 1---* `SettlementItem`; `SettlementItem.orderItemId` unique (`schema.prisma:1217-1256`).
- `SupportTicket` 1---* `SupportMessage` (`schema.prisma:1357-1391`).

### Notifications / Audit / Storage / Settings
- `Notification`, `PushToken`, `NotificationOutbox` for in-app/push/email queue (`schema.prisma:1393-1445`).
- `AuditLog` generic actor/entity/action log (`schema.prisma:1447-1460`).
- `StorageObject` 1---* `StorageCleanupJob` (`schema.prisma:1462-1496`).
- `AppSetting` key/value JSON (`schema.prisma:1498-1506`).

## Top database risks (Stage C)

1. **Missing domain audit/money primitives:** no `order_events` and no ledger table; money history is fragmented across payment/refund/settlement records `[READ-ONLY]`.
2. **Commission snapshot gap in checkout/manual flows:** snapshot columns exist but are not reliably populated on order creation; settlement can silently compute 0 commission when snapshot missing `[READ-ONLY]`.
3. **Business-rule schema gaps:** no explicit `vendor_kind` enum/workflow constraints, no platform-owned seller identity, SKU not unique, idempotency key nullable/not payload-bound `[READ-ONLY]`.
4. **Status-model drift vs business rules:** DB allows non-COD payment methods and shipped/order statuses that conflict with COD/JTBazar-delivery model `[READ-ONLY]`.
5. **Runtime DB parity unproven beyond configured dev DB:** migrate status/diff were run against `jtbazar_dev@127.0.0.1:3307`; no separate test DB `SHOW CREATE TABLE` or production-safe evidence `[VERIFIED-BY-RUNNING]/[NOT-VERIFIED]`.
