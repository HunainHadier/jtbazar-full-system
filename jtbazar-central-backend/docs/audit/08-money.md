# 08 - Money Audit

**Scope:** price/discount/delivery fee/commission/total/refund/payout calculations in backend routes/services and relevant frontend storefront calculations.  
**Audit mode:** READ-ONLY. No code/schema/data changes.

## Verification tags

- `[VERIFIED-BY-RUNNING]` - command executed in this audit session.
- `[READ-ONLY]` - static code inspection.
- `[NOT-VERIFIED]` - not proven by runtime/test.

## Evidence baseline

- Prisma schema validated and migration diff/status clean against configured dev DB (`jtbazar_dev@127.0.0.1:3307`) `[VERIFIED-BY-RUNNING]`; see `03-database.md`.
- Money columns are mostly Prisma `Decimal` in schema/migration `[READ-ONLY]` (`schema.prisma:632-667,852-855,913-925,952,1025,1047,1094,1096,1195,1220,1245-1247`; `migration.sql` corresponding columns).

## Money flow inventory

| Flow | Where calculated | Inputs | Rounding / type | Snapshot/persistence | Risks | Evidence |
|---|---|---|---|---|---|---|
| Product customer price from vendor base + commission | Vendor product create/update/food fields | `vendorBasePrice/base`, commission rate from settings/category override | JS `Number`, `toFixed(2)` for commission and final price | Persists `vendorBasePrice`, `price`, `commissionPercent`, `commissionAmount` on Product | Commission rate looked up at create/update time; future rate changes do not rewrite historical orders but also product price semantics depend on stored fields. JS float/rounding. | `[READ-ONLY]` `vendor.routes.ts:78-87,130-146,341-355,449-459,483-495,546-562,588-617` |
| Cart/order line pricing | Customer checkout pricing | Variant override or `product.price`, `product.discountPercent`, active campaigns (FLASH/SEASONAL/CUSTOM/BOGO/BUNDLE) | `money()` = `Math.round(parsed*100)/100`; campaign math in JS numbers | Stores `OrderItem.unitPrice/lineTotal/productSnapshot` only; **does not store commission snapshots** | Rounding drift possible on multi-qty/campaigns; campaign selection is "best line total" but not auditable by snapshot fields beyond productSnapshot JSON. | `[READ-ONLY]` `orders.routes.ts:32-35,196-306,478-491` |
| Delivery fee quote | Checkout/delivery quote endpoint | `store.delivery_fee`, `store.delivery_pricing` slabs, haversine distance, `store.free_delivery_enabled` | JS number math, `money()` rounding | Order stores `deliveryFee` and total; delivery quote response returned separately | Quote computed before transaction and again not locked by signed quote; free-delivery setting checked separately (`isFreeDeliveryEnabled`) causing extra read/race window. Distance slab selection picks last slab when beyond max. | `[READ-ONLY]` `orders.routes.ts:111-171,173-180,443-447,462-466` |
| Order totals | Customer checkout | `subtotal=sum(lineTotal)`, `fee`, `discountAmount=0`, `total=subtotal+fee` | `money()` | Persists Order subtotal/deliveryFee/discountAmount/total and PaymentTransaction amount=total | No server-side validation against client cart total except server recalculation from DB products; discountAmount always 0 despite campaign discounts being applied in line totals. | `[READ-ONLY]` `orders.routes.ts:443-447,462-470,513-521,546-553` |
| Manual/admin order totals | Admin manual order create/update | item `unit_price*quantity`, `delivery_fee`, `discount_amount`, optional `paid_amount` | JS numbers via `num()`; total `Math.max(0, subtotal+deliveryFee-discount)` | Persists Order totals, OrderItems, PaymentTransaction PAID when `paid_amount>0` | No rounding normalization with money() helper; manual order can set arbitrary prices/snapshots; `vendorBasePriceSnapshot=item.unit_price` may be wrong for commission base semantics. | `[READ-ONLY]` `admin.routes.ts:1648-1695` |
| Admin COD collection | Admin collect endpoint | `amounts[]` per item | `num()` sum | Updates OrderItem.collectedAmount/collectedAt; creates PaymentTransaction PAID amount=sum(amounts); does **not** update Order.paymentStatus in shown code | Partial/mismatch risk: collected amounts can diverge from order total; no validation that amounts <= line totals/order total. | `[READ-ONLY]` `admin.routes.ts:1511-1527` |
| Refund amount validation/create | Admin refunds | Refund `amount`, case delivered item `lineTotal`, prior non-cancelled/failed refunds | JS number sums with epsilon `+0.01` | Creates RefundRecord PENDING; status updates later | Only checks against selected order item line total; no check against order payment/captured amount; no currency conversion; multiple refunds can race without transaction-level aggregate lock beyond app logic. | `[READ-ONLY]` `admin.routes.ts:2259-2302` |
| Settlement calculation | Admin settlements | Delivered unsettled OrderItems for seller; `lineTotal`, `commissionPercentSnapshot` | JS floating-point arithmetic; no money() rounding | Creates SettlementBatch.amount and SettlementItem gross/commission/payout | **Critical:** commission computed as `lineTotal * commissionPercentSnapshot / 100`; if snapshot null, commission becomes 0 (`?? 0`) causing overpayout. Payout uses `(1-percent/100)` formula; batch amount uses `gross-commission` recomputed separately - possible penny drift. No check that snapshots exist. | `[READ-ONLY]` `admin.routes.ts:2369-2397` |
| Frontend cart/checkout totals | Frontend storefront | `getCartLineUnitPrice`, product price/discount, delivery quote/settings | JS number arithmetic in UI; formatting via `formatPKR` | UI only; backend recalculates on order placement | UI can drift from backend for campaign/discount/delivery timing; frontend previously had/has Supabase-era services in repo (legacy paths seen) - migration parity risk. | `[READ-ONLY]` `front-ecommerce/src/pages/CartPage.tsx:22,53`; `front-ecommerce/src/pages/CheckoutPage.tsx:189-191,412-415`; `front-ecommerce/src/services/orders/orderService.ts:13-14,44-46,147-148` |

## Specific audit checks

### Commission

- **Default/configurable commission exists:** settings keys include `store.commission_percent` and category overrides `store.category_commission.{id}` (`admin.routes.ts:2403,2458-2483`; `vendor.routes.ts:79-87,299-305`). `[READ-ONLY]`
- **Vendor commission can be disabled:** admin seller commission patch sets `commissionEnabled` but also sets `commissionPercent: enabled ? 0 : 0` on all seller products (`admin.routes.ts:1189-1198`) - disabling commission does not restore prior percents and always writes 0. `[READ-ONLY]`
- **Commission snapshot on order item:** columns exist (`schema.prisma:923-925`) but checkout does not populate them (`orders.routes.ts:478-491`). Manual order populates only `vendorBasePriceSnapshot` (`admin.routes.ts:1687`). Settlements depend on `commissionPercentSnapshot` and default to 0 (`admin.routes.ts:2380,2390-2391`). `[READ-ONLY]`
- **Hard-coded commission defaults:** default fallback `10` in vendor commission preview (`vendor.routes.ts:86` comment in grep context shows `?? values.get(...) ?? 10` from line 86) and admin settings default UI/read may return 0/10 depending path; needs confirmation. `[READ-ONLY]` (see `vendor.routes.ts:79-87`).

### Price/discount/total

- Product discount percent stored on Product (`schema.prisma:661`) and applied in checkout pricing (`orders.routes.ts:266-267`). `[READ-ONLY]`
- Campaign discounts applied in checkout as best single campaign per line (`orders.routes.ts:269-284`), but no discount snapshot fields on OrderItem except productSnapshot JSON; Order.discountAmount stored as 0 (`orders.routes.ts:464`). `[READ-ONLY]`
- Frontend checkout states campaign savings are verified on place order and final amount confirmed after campaign savings (`front-ecommerce/src/pages/CheckoutPage.tsx:415`). `[READ-ONLY]`

### Delivery fee

- Delivery fee computed by `deliveryQuote()` using standard setting or distance slabs from `AppSetting` (`orders.routes.ts:120-171`). `[READ-ONLY]`
- Free delivery toggled by `store.free_delivery_enabled` (`orders.routes.ts:111-114,446`). `[READ-ONLY]`
- Multi-vendor/food delivery complexity is only partially represented; checkout takes one delivery quote for cart and stores one order-level `deliveryFee` (`orders.routes.ts:443-447`). No per-seller/per-vendor delivery split in customer checkout. `[READ-ONLY]`
- Batch model has `DeliveryBatch.deliveryFee` and `DeliveryBatchOrder.feeAllocated` (`schema.prisma:1025,1047`), but customer checkout path does not use them. `[READ-ONLY]`

### Refund/payout

- RefundRecord amount Decimal (`schema.prisma:1195`), validated against delivered item line total and prior refunds (`admin.routes.ts:2263-2277`). `[READ-ONLY]`
- SettlementBatch/SettlementItem store gross/commission/payout (`schema.prisma:1220,1245-1247`); settlement creation computes from delivered unsettled items (`admin.routes.ts:2369-2397`). `[READ-ONLY]`
- No ledger entries/double-entry accounting model; refund/settlement/payment are separate tables without unified money ledger `[READ-ONLY]`.

### Float / rounding / mismatch

- **JS floating point used widely:** `money()` uses `Math.round(parsed*100)/100` (`orders.routes.ts:33-35`); `vendor.routes.ts` uses `Number((... ).toFixed(2))` for commissions/prices (`vendor.routes.ts:352-354,494,561,616`); admin uses `num()` returning JS number and direct arithmetic (`admin.routes.ts:87-95,1662-1671,2273-2277,2379-2391`). `[READ-ONLY]`
- **Rounding inconsistency:** some paths round to 2dp, others sum raw JS numbers then store Decimal; settlement commission and payout both rounded by JS math but not consistently normalized. `[READ-ONLY]`
- **Frontend/backend mismatch risk:** frontend computes subtotal/delivery display from current settings/quote (`CheckoutPage.tsx:189-191,412-415`), backend recomputes authoritative totals on order create (`orders.routes.ts:443-553`). This is good if backend authoritative, but campaign discount presentation and delivery quote staleness can confuse users. `[READ-ONLY]`

## Top money risks

1. **Commission snapshot not populated in customer checkout** - settlements default missing `commissionPercentSnapshot` to 0, risking vendor overpayment/platform revenue loss. `[READ-ONLY]` (`orders.routes.ts:478-491`, `admin.routes.ts:1687,2380-2391`)
2. **JS float arithmetic for money** across order, refund, settlement, commission calculations; Decimal DB storage does not prevent runtime rounding errors. `[READ-ONLY]`
3. **No unified money ledger** - payments/refunds/settlements/COD reconciliation are fragmented; hard to audit invariants. `[READ-ONLY]`
4. **Delivery fee model incomplete for multi-vendor/food rules** - single order-level fee quote; batch fee allocation exists in schema but not integrated into checkout. `[READ-ONLY]`
5. **Manual/admin money paths are powerful and weakly constrained** - manual orders and COD collection can set/record amounts without strong invariants or order paymentStatus synchronization. `[READ-ONLY]` (`admin.routes.ts:1511-1527,1648-1695`)

## Not verified / safe limitations

- No runtime order placement/settlement/refund execution against a separate test DB was performed. `[NOT-VERIFIED]`
- No production MySQL `SHOW CREATE TABLE`/data audit performed. `[NOT-VERIFIED]`
- Frontend audit was sampled to key checkout/cart/order service files, not exhaustive across all apps. `[NOT-VERIFIED]`
