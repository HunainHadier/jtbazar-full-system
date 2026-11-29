# 04 - API Map Audit

**Scope:** every Express endpoint in `jtbazar-central-backend` plus every client call found in the website, vendor dashboard, admin dashboard adapter, and Android app.  
**Audit mode:** READ-ONLY. No source, client, schema, config, or database state was changed.  
**Path prefixes:** `backend:` = `E:\Personal doc\jtbazar-central-backend`; `web:` = `E:\Personal doc\jt-bazar-dev\front-ecommerce`; `vendor-ui:` = `E:\Personal doc\jt-bazar-dev\jt-vendor-dashboard`; `admin-ui:` = `E:\Personal doc\jt-bazar-dev\admin-dashboard-ecommers\ecommers-admin-dashboard`; `android:` = `E:\Personal doc\jt-bazar-dev\jtbazar-ecommer-mobile-app`.

## Verification tags

- `[VERIFIED-BY-RUNNING]` - safe read-only command or existing test suite executed in this audit session.
- `[READ-ONLY]` - static source inspection; no runtime request was sent.
- `[NOT-VERIFIED]` - runtime/production behavior or cross-service reachability not safely proven.

## Command evidence

| Command | Result | Tag |
|---|---|---|
| Inline Node route extractor over `backend:src/routes/*.ts` and `backend:src/routes/index.ts` | `266` endpoint registrations found | `[VERIFIED-BY-RUNNING]` |
| Inline Node client-call extractor over web/vendor/admin/Android source | counts shown in each client section | `[VERIFIED-BY-RUNNING]` |
| `npm test -- --reporter=dot` in backend root | 14 files / 105 tests passed; route tests mock `../src/config/database` (`backend:tests/admin.routes.test.ts:4-32`, `backend:tests/vendor.routes.test.ts:4-20`, `backend:tests/orders.routes.test.ts:15-35`) | `[VERIFIED-BY-RUNNING]` |
| Live HTTP / DB probes | Not executed: real DB writes forbidden and no isolated seeded test DB was provided | `[NOT-VERIFIED]` |

## D0 - Mount points and global middleware

| Mount | Evidence | Notes | Tag |
|---|---|---|---|
| `/api/v1` | `backend:src/app.ts:20`, `backend:src/routes/index.ts:16-25` | All nested routers except `/files` | `[READ-ONLY]` |
| `/files` | `backend:src/app.ts:21-26`, `backend:src/routes/file.routes.ts:10-64` | Signed-file routes plus static upload tree in the same path namespace | `[READ-ONLY]` |
| `/api/v1/admin` | `backend:src/routes/admin.routes.ts:48-49` | Global `requireAdmin` on all 136 rows | `[READ-ONLY]` |
| `/api/v1/customer`, `/api/v1/orders`, `/api/v1/vendor` | `backend:src/routes/customer.routes.ts:19-20`, `backend:src/routes/orders.routes.ts:29-30`, `backend:src/routes/vendor.routes.ts:37-38` | Global `requireAuth`; vendor routes add per-route `requireVendor` where shown | `[READ-ONLY]` |
| `/api/v1/auth/google` | `backend:src/routes/auth.routes.ts:30`, `backend:src/routes/google.routes.ts:10-25` | Nested router, no `requireAuth`; custom bridge cookie | `[READ-ONLY]` |

## D1 - Complete backend endpoint inventory

Total registrations: **266**. Auth column includes file-level middleware; roles column describes the effective check. Response shape is the literal `res.json`/`res.send` expression, truncated for readability. `[READ-ONLY]`

| # | Method | Full path | Auth middleware | Roles / effective gate | Validation schema | Handler file:line | Response shape |
|---:|---|---|---|---|---|---|---|
| 1 | GET | `/api/v1/account/admin-status` | requireAuth | authenticated (any role) | - | `src/routes/account.routes.ts:63` | { isAdmin: roles.includes('ADMIN') } |
| 2 | GET | `/api/v1/account/profile` | requireAuth | authenticated (any role) | - | `src/routes/account.routes.ts:39` | { profile: mapProfile(user) } |
| 3 | POST | `/api/v1/account/profile` | requireAuth | authenticated (any role) | updateProfileSchema | `src/routes/account.routes.ts:49` | { profile: mapProfile(user) } |
| 4 | GET | `/api/v1/admin/account-suspensions` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1983` | await paged('auditLog', { where: { action: { in: [AuditAction.SUSPEND, AuditAction.RESTORE] } }, include: { actor: { select: { email: true, fullName:? |
| 5 | GET | `/api/v1/admin/audit-log` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:2506` | await paged('auditLog', { where: { ...(q.actor_id ? { actorId: q.actor_id } : {}), ...(q.action ? { action: upper(q.action) as AuditAction } : {}), .? |
| 6 | GET | `/api/v1/admin/campaigns` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1042` | await paged('productCampaign', { where: search ? { OR: [{ name: search }, { displayTitle: search }] } : {}, include: { items: { select: { productId: ? |
| 7 | POST | `/api/v1/admin/campaigns` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | campaignSchema | `src/routes/admin.routes.ts:1052` | 201 serialize(campaign) |
| 8 | DELETE | `/api/v1/admin/campaigns/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1091` | 204 binary/text body |
| 9 | PATCH | `/api/v1/admin/campaigns/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | campaignSchema | `src/routes/admin.routes.ts:1065` | serialize(campaign) |
| 10 | PATCH | `/api/v1/admin/campaigns/:id/status` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ status: z.enum(['draft', 'active', 'paused', 'archived']) }) }).passthrough() | `src/routes/admin.routes.ts:1080` | serialize(campaign) |
| 11 | GET | `/api/v1/admin/cases` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:2112` | await paged('case', { where: { ...(search ? { order: { orderNumber: search } } : {}), ...(q.status && q.status !== 'all' ? { status: upper(q.status) ? |
| 12 | PATCH | `/api/v1/admin/cases/:id/decision` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ decision: z.enum(['approved', 'rejected', 'resolved']), admin_decision: z.string().min(3).max(2000), }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:2134` | serialize(row) |
| 13 | GET | `/api/v1/admin/cases/:id/evidence-url` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2159` | { url: signedUrl('complaint-evidence', requested.replace(/^complaint-evidence\//, '')) } |
| 14 | GET | `/api/v1/admin/categories` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:723` | await paged('category', { where: search ? { OR: [{ name: search }, { slug: search }] } : {}, include: { parent: { select: { name: true } }, _count: {? |
| 15 | POST | `/api/v1/admin/categories` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ name: z.string().min(1).max(160), slug: z.string().min(1).max(160), parent_id: z.string().uuid().nullable().optional(), description: z.string? | `src/routes/admin.routes.ts:744` | 201 serialize(category) |
| 16 | PATCH | `/api/v1/admin/categories/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ name: z.string().min(1).max(160).optional(), slug: z.string().min(1).max(160).optional(), parent_id: z.string().uuid().nullable().optional(),? | `src/routes/admin.routes.ts:771` | serialize(category) |
| 17 | GET | `/api/v1/admin/customers` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1933` | await paged('user', { where: { roles: { some: { role: 'CUSTOMER' as any } }, ...(search ? { OR: [{ fullName: search }, { email: search }, { phone: se? |
| 18 | GET | `/api/v1/admin/customers/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1950` | serialize(customer) |
| 19 | PATCH | `/api/v1/admin/customers/:id/suspension` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ suspended: z.boolean(), reason: z.string().max(1000).optional(), }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:1966` | serialize(customer) |
| 20 | GET | `/api/v1/admin/drivers/:id/document-url` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1906` | { url: signedUrl('driver-documents', String(key).replace(/^driver-documents\//, '')) } |
| 21 | GET | `/api/v1/admin/drivers/:id/proof-url` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1921` | { url: signedUrl('delivery-proofs', assignment.deliveryProofPath.replace(/^delivery-proofs\//, '')) } |
| 22 | GET | `/api/v1/admin/drivers/applications` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1824` | await paged('driverApplication', { where: { ...(search ? { OR: [{ fullName: search }, { phone: search }] } : {}), ...(q.status && q.status !== 'all' ? |
| 23 | PATCH | `/api/v1/admin/drivers/applications/:id/company` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ company_name: z.string().max(150) }) }).passthrough() | `src/routes/admin.routes.ts:1859` | serialize(row) |
| 24 | PATCH | `/api/v1/admin/drivers/applications/:id/review` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ status: z.enum(['pending', 'approved', 'rejected', 'suspended']), note: z.string().max(1000).optional(), }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:1839` | serialize(application) |
| 25 | GET | `/api/v1/admin/drivers/assignments` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1869` | await paged('driverAssignment', { where: { ...(search ? { driver: { OR: [{ fullName: search }, { phone: search }] } } : {}), ...(q.status && q.status? |
| 26 | GET | `/api/v1/admin/drivers/cash` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1882` | serialize(rows) |
| 27 | POST | `/api/v1/admin/drivers/cash/reconcile` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ assignment_id: z.string().uuid(), amount: z.coerce.number().min(0), note: z.string().max(1000).optional(), }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:1893` | serialize(row) |
| 28 | GET | `/api/v1/admin/drivers/customers` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1801` | await paged('customerDriverAccess', { where: search ? { user: { OR: [{ fullName: search }, { phone: search }, { email: search }] } } : {}, include: {? |
| 29 | PATCH | `/api/v1/admin/drivers/customers/:id/access` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ enabled: z.boolean() }) }).passthrough() | `src/routes/admin.routes.ts:1811` | serialize(row) |
| 30 | GET | `/api/v1/admin/file-url` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2556` | { url: signedUrl(bucket, path) } |
| 31 | GET | `/api/v1/admin/finance-summary` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:248` | { days, collected_sales: collected, gross_sales: orders.reduce((sum, order) => sum + num(order.total), 0), cancelled_orders: orders.filter((order) =>? |
| 32 | GET | `/api/v1/admin/heroes` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:822` | await paged('homepageHero', { where: search ? { OR: [{ title: search }, { subtitle: search }] } : {}, orderBy: [{ displayOrder: 'asc' }, { createdAt:? |
| 33 | POST | `/api/v1/admin/heroes` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | heroSchema | `src/routes/admin.routes.ts:831` | 201 serialize(hero) |
| 34 | DELETE | `/api/v1/admin/heroes/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:850` | 204 binary/text body |
| 35 | PATCH | `/api/v1/admin/heroes/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | heroSchema | `src/routes/admin.routes.ts:840` | serialize(hero) |
| 36 | GET | `/api/v1/admin/inventory` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1756` | await paged('inventory', { where: search ? { product: { name: search } } : {}, include: { product: { select: { name: true, sku: true, trackInventory:? |
| 37 | POST | `/api/v1/admin/inventory/adjust` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ product_id: z.string().uuid(), variant_id: z.string().uuid().nullable().optional(), quantity: z.coerce.number().int().min(0), note: z.string(? | `src/routes/admin.routes.ts:1772` | serialize(inventory) |
| 38 | POST | `/api/v1/admin/inventory/bulk` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ adjustments: z.array(z.object({ product_id: z.string().uuid(), variant_id: z.string().uuid().nullable().optional(), quantity: z.coerce.number? | `src/routes/admin.routes.ts:1787` | { updated: rows.length, items: serialize(rows) } |
| 39 | GET | `/api/v1/admin/manual-orders` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1541` | await paged('order', { where, include: { items: true, payments: true }, orderBy: { createdAt: 'desc' }, }, q) |
| 40 | POST | `/api/v1/admin/manual-orders` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | manualOrderSchema | `src/routes/admin.routes.ts:1697` | 201 serialize(await saveManualOrder(req)) |
| 41 | DELETE | `/api/v1/admin/manual-orders/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1708` | 204 binary/text body |
| 42 | GET | `/api/v1/admin/manual-orders/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1719` | serialize(order) |
| 43 | PATCH | `/api/v1/admin/manual-orders/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | manualOrderSchema | `src/routes/admin.routes.ts:1701` | serialize(await saveManualOrder(req, id)) |
| 44 | POST | `/api/v1/admin/manual-orders/:id/assign-driver` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ driver_user_id: z.string().uuid(), item_ids: z.array(z.string().uuid()).optional(), }) }).passthrough() | `src/routes/admin.routes.ts:1603` | serialize(assignment) |
| 45 | GET | `/api/v1/admin/manual-orders/:id/fulfillment` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1559` | serialize({ order, assignment }) |
| 46 | GET | `/api/v1/admin/manual-orders/:id/otp` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1592` | { status: 'available', expires_at: assignment.otp.expiresAt.toISOString() } |
| 47 | POST | `/api/v1/admin/manual-orders/:id/otp/generate` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1575` | { generated: true, code } |
| 48 | GET | `/api/v1/admin/manual-orders/:id/proof-url` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1567` | { url: signedUrl('delivery-proofs', key) } |
| 49 | GET | `/api/v1/admin/manual-orders/drivers` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1551` | serialize(rows) |
| 50 | PATCH | `/api/v1/admin/manual-orders/items/:id/fulfillment` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ action: z.enum(['approve', 'reject', 'collected', 'ready', 'unpicked']), note: z.string().max(1000).optional(), }) }).passthrough() | `src/routes/admin.routes.ts:1624` | serialize(item) |
| 51 | GET | `/api/v1/admin/notifications` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:2008` | await paged('notification', { where: { userId: actor(req), audience: NotificationAudience.ADMIN }, orderBy: { createdAt: 'desc' }, }, q) |
| 52 | POST | `/api/v1/admin/notifications` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ recipient_user_ids: z.array(z.string().uuid()).min(1).max(500), title: z.string().min(1).max(180), body: z.string().min(1).max(2000), kind: z? | `src/routes/admin.routes.ts:2069` | { created: recipients.length } |
| 53 | PATCH | `/api/v1/admin/notifications/:id/read` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2016` | { read: true } |
| 54 | POST | `/api/v1/admin/notifications/broadcast` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ product_id: z.string().uuid().optional(), recipient_user_ids: z.array(z.string().uuid()).min(1).max(500), title: z.string().min(1).max(180), ? | `src/routes/admin.routes.ts:2092` | { created: recipients.length } |
| 55 | POST | `/api/v1/admin/notifications/read-all` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2025` | { updated: row.count } |
| 56 | GET | `/api/v1/admin/orders` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1453` | await paged('order', { where: orderWhere(q), include: { items: { include: { seller: { select: { shopName: true } } } } }, orderBy: { [orderField[fiel? |
| 57 | GET | `/api/v1/admin/orders/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1465` | serialize(order) |
| 58 | GET | `/api/v1/admin/orders/:id/batches` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1332` | serialize(rows) |
| 59 | POST | `/api/v1/admin/orders/:id/cod-collection` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ amounts: z.array(z.object({ id: z.string().uuid(), amount: z.coerce.number().min(0) })).min(1), }) }).passthrough() | `src/routes/admin.routes.ts:1512` | serialize(updated) |
| 60 | POST | `/api/v1/admin/orders/:id/confirm` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ delivery_date: z.string().optional(), window_start: z.string().nullable().optional(), window_end: z.string().nullable().optional(), note: z.s? | `src/routes/admin.routes.ts:1481` | serialize(order) |
| 61 | POST | `/api/v1/admin/orders/:id/notes` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ note: z.string().min(1).max(4000) }) }).passthrough() | `src/routes/admin.routes.ts:1530` | 201 serialize(note) |
| 62 | POST | `/api/v1/admin/orders/:id/reject` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ reason: z.string().min(3).max(1000) }) }).passthrough() | `src/routes/admin.routes.ts:1497` | serialize(order) |
| 63 | POST | `/api/v1/admin/orders/batches/:id/assign-driver` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ driver_user_id: z.string().uuid() }) }).passthrough() | `src/routes/admin.routes.ts:1396` | serialize(assignments) |
| 64 | POST | `/api/v1/admin/orders/batches/combined` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | batchSchema | `src/routes/admin.routes.ts:1392` | 201 serialize(await createBatch(body(req), actor(req))) |
| 65 | POST | `/api/v1/admin/orders/batches/find-customers` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ order_id: z.string().uuid(), customer_phone: z.string().max(32).optional(), }) }).passthrough() | `src/routes/admin.routes.ts:1343` | serialize(rows) |
| 66 | POST | `/api/v1/admin/orders/batches/followup` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | batchSchema | `src/routes/admin.routes.ts:1388` | 201 serialize(await createBatch(body(req), actor(req))) |
| 67 | GET | `/api/v1/admin/orders/drivers` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1299` | serialize(rows) |
| 68 | GET | `/api/v1/admin/orders/drivers/cash` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1308` | serialize(rows) |
| 69 | POST | `/api/v1/admin/orders/drivers/cash/reconcile` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ assignment_id: z.string().uuid(), amount: z.coerce.number().min(0), note: z.string().max(1000).optional(), }) }).passthrough() | `src/routes/admin.routes.ts:1319` | serialize(assignment) |
| 70 | POST | `/api/v1/admin/orders/items/:id/cancel` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ reason: z.string().min(3).max(500) }) }).passthrough() | `src/routes/admin.routes.ts:1420` | serialize(updated) |
| 71 | PATCH | `/api/v1/admin/orders/items/:id/stock` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ unavailable: z.boolean(), note: z.string().max(1000).optional(), arrange_days: z.coerce.number().int().min(0).max(90).optional(), }) }).passt? | `src/routes/admin.routes.ts:1438` | serialize(updated) |
| 72 | GET | `/api/v1/admin/orders/pickups/overdue` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1290` | serialize(rows) |
| 73 | GET | `/api/v1/admin/orders/vendors` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1283` | serialize(rows) |
| 74 | GET | `/api/v1/admin/orders/workflow-counts` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1269` | { all, pending, waiting_vendor: waitingVendor, ready_for_delivery: ready, shipped, partially_delivered: partial } |
| 75 | GET | `/api/v1/admin/overview` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:207` | { total_orders: orders, total_products: products, total_customers: customers, total_vendors: vendors, pending_vendor_approvals: pendingVendors, pendi? |
| 76 | GET | `/api/v1/admin/product-deletion-requests` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:691` | await paged('productDeletionRequest', { include: { product: { select: { name: true, media: { where: { isPrimary: true }, take: 1 } } }, seller: { sel? |
| 77 | PATCH | `/api/v1/admin/product-deletion-requests/:id/review` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ approve: z.boolean(), note: z.string().max(1000).optional() }) }).passthrough() | `src/routes/admin.routes.ts:702` | serialize(updated) |
| 78 | GET | `/api/v1/admin/product-videos` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:978` | await paged('productMedia', { where: { kind: 'VIDEO', ...(search ? { product: { name: search } } : {}) }, include: { product: { select: { name: true ? |
| 79 | POST | `/api/v1/admin/product-videos` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | videoSchema | `src/routes/admin.routes.ts:988` | 201 serialize(media) |
| 80 | DELETE | `/api/v1/admin/product-videos/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1006` | 204 binary/text body |
| 81 | GET | `/api/v1/admin/products` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:407` | await paged('product', { where, include: { category: { select: { name: true } }, seller: { select: { shopName: true } }, inventories: { take: 1 }, me? |
| 82 | POST | `/api/v1/admin/products` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | productInputSchema | `src/routes/admin.routes.ts:449` | 201 serialize(product) |
| 83 | DELETE | `/api/v1/admin/products/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:523` | 204 binary/text body |
| 84 | GET | `/api/v1/admin/products/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:433` | serialize(product) |
| 85 | PATCH | `/api/v1/admin/products/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | productInputSchema | `src/routes/admin.routes.ts:463` | serialize(product) |
| 86 | POST | `/api/v1/admin/products/:id/images` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | imageUploadSchema | `src/routes/admin.routes.ts:592` | 201 serialize(media) |
| 87 | POST | `/api/v1/admin/products/:id/inventory` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ product_id: z.string().uuid().optional(), variant_id: z.string().uuid().nullable().optional(), quantity: z.coerce.number().int().min(0), note? | `src/routes/admin.routes.ts:655` | serialize(result) |
| 88 | PATCH | `/api/v1/admin/products/:id/moderation` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ moderation_status: z.enum(['pending_review', 'approved', 'rejected', 'hidden', 'archived']), reason: z.string().max(1000).optional(), publish? | `src/routes/admin.routes.ts:498` | serialize(product) |
| 89 | PATCH | `/api/v1/admin/products/:id/status` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ publication_status: z.enum(['draft', 'published', 'archived']) }) }).passthrough() | `src/routes/admin.routes.ts:479` | serialize(product) |
| 90 | PATCH | `/api/v1/admin/products/:id/track-inventory` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ track_inventory: z.boolean() }) }).passthrough() | `src/routes/admin.routes.ts:677` | serialize(product) |
| 91 | PUT | `/api/v1/admin/products/:id/variants` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ variants: z.array(z.record(z.string(), z.unknown())) }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:536` | serialize(saved) |
| 92 | PATCH | `/api/v1/admin/products/hot-deal` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ product_ids: z.array(z.string().uuid()).min(1), discount_percent: z.coerce.number().min(0).max(100) }) }).passthrough() | `src/routes/admin.routes.ts:393` | { updated: result.count } |
| 93 | GET | `/api/v1/admin/products/hot-deal-options` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:375` | await paged('product', { where: { ...(search ? { OR: [{ name: search }, { slug: search }, { sku: search }] } : {}), sellerId: null, publicationStatus? |
| 94 | DELETE | `/api/v1/admin/products/images/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:617` | 204 binary/text body |
| 95 | PATCH | `/api/v1/admin/products/images/sort` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ ids: z.array(z.string().uuid()).min(1).max(20) }) }).passthrough() | `src/routes/admin.routes.ts:634` | { updated: ids.length } |
| 96 | DELETE | `/api/v1/admin/products/variants/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:568` | 204 binary/text body |
| 97 | GET | `/api/v1/admin/promotions` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:898` | await paged('promotion', { where: { ...(search ? { OR: [{ title: search }, { couponCode: search }] } : {}), ...(q.tab === 'vendor' ? { sellerId: { no? |
| 98 | POST | `/api/v1/admin/promotions` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | promotionSchema | `src/routes/admin.routes.ts:912` | 201 serialize(promotion) |
| 99 | DELETE | `/api/v1/admin/promotions/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:962` | 204 binary/text body |
| 100 | PATCH | `/api/v1/admin/promotions/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | promotionSchema | `src/routes/admin.routes.ts:921` | serialize(promotion) |
| 101 | POST | `/api/v1/admin/promotions/:id/review` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ status: z.enum(['approved', 'rejected']), rejection_reason: z.string().max(1000).optional(), }) }).passthrough() | `src/routes/admin.routes.ts:944` | serialize(promotion) |
| 102 | GET | `/api/v1/admin/push/recipients` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2033` | serialize({ customers, products }) |
| 103 | POST | `/api/v1/admin/push/test` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ recipient_user_ids: z.array(z.string().uuid()).max(500).optional(), title: z.string().min(1).max(180), body: z.string().min(1).max(2000), }).? | `src/routes/admin.routes.ts:2049` | { queued: tokens.length } |
| 104 | GET | `/api/v1/admin/refunds` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:2247` | await paged('refundRecord', { where: { ...(q.status && q.status !== 'all' ? { status: upper(q.status) as RefundStatus } : {}), ...(q.method && q.meth? |
| 105 | POST | `/api/v1/admin/refunds` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ case_id: z.string().uuid(), amount: z.coerce.number().min(0), method: z.enum(['cash', 'bank_transfer', 'wallet', 'card_gateway', 'other']), r? | `src/routes/admin.routes.ts:2262` | 201 serialize(row) |
| 106 | PATCH | `/api/v1/admin/refunds/:id/method` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ method: z.enum(['cash', 'bank_transfer', 'wallet', 'card_gateway', 'other']), reference: z.string().max(200).nullable().optional() }) }).pass? | `src/routes/admin.routes.ts:2304` | serialize(row) |
| 107 | PATCH | `/api/v1/admin/refunds/:id/status` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ status: z.enum(['completed', 'failed', 'cancelled']) }) }).passthrough() | `src/routes/admin.routes.ts:2290` | serialize(row) |
| 108 | GET | `/api/v1/admin/reports/export` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:272` | { ...result, truncated: result.page_size * (result.page + 1) >= 50000 } |
| 109 | GET | `/api/v1/admin/reviews` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1100` | await paged('review', { where: { ...(q.target ? { targetType: upper(q.target) } : {}), ...(q.target_id ? { OR: [{ productId: q.target_id }, { sellerI? |
| 110 | PATCH | `/api/v1/admin/reviews/:id/status` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ status: z.enum(['approved', 'rejected', 'pending']) }) }).passthrough() | `src/routes/admin.routes.ts:1113` | serialize(review) |
| 111 | GET | `/api/v1/admin/sellers` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1128` | await paged('sellerProfile', { where: { ...(search ? { OR: [{ shopName: search }, { slug: search }] } : {}), ...(q.status && q.status !== 'all' ? { s? |
| 112 | GET | `/api/v1/admin/sellers/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1141` | serialize(seller) |
| 113 | PATCH | `/api/v1/admin/sellers/:id/commission` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ enabled: z.boolean() }) }).passthrough() | `src/routes/admin.routes.ts:1189` | serialize(result) |
| 114 | GET | `/api/v1/admin/sellers/:id/document-url` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1212` | { url: signedUrl('vendor-documents', String(key).replace(/^vendor-documents\//, '')) } |
| 115 | PATCH | `/api/v1/admin/sellers/:id/lock` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ locked: z.boolean(), reason: z.string().max(1000).optional() }) }).passthrough() | `src/routes/admin.routes.ts:1175` | serialize(seller) |
| 116 | PATCH | `/api/v1/admin/sellers/:id/publishing` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ enabled: z.boolean() }) }).passthrough() | `src/routes/admin.routes.ts:1201` | serialize(seller) |
| 117 | PATCH | `/api/v1/admin/sellers/:id/review` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ status: z.enum(['pending', 'approved', 'rejected', 'suspended']), reason: z.string().max(1000).optional(), }) }).passthrough() | `src/routes/admin.routes.ts:1152` | serialize(updated) |
| 118 | POST | `/api/v1/admin/settlements` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ seller_id: z.string().uuid(), item_ids: z.array(z.string().uuid()).min(1).max(500), method: z.enum(['cash', 'bank_transfer', 'wallet', 'other? | `src/routes/admin.routes.ts:2373` | 201 serialize(row) |
| 119 | GET | `/api/v1/admin/settlements/balances` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2315` | serialize(sellers.map((seller) => ({ seller_id: seller.id, shop_name: seller.shopName, gross_sales: num(grouped.find((row) => row.sellerId === seller? |
| 120 | GET | `/api/v1/admin/settlements/batches` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:2351` | await paged('settlementBatch', { where: q.seller_id ? { sellerId: q.seller_id } : {}, include: { seller: { select: { shopName: true } }, items: true ? |
| 121 | GET | `/api/v1/admin/settlements/candidates` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:2335` | { page: 0, page_size: rows.length, count: rows.length, items: serialize(rows) } |
| 122 | GET | `/api/v1/admin/settlements/items` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:2360` | await paged('settlementItem', { where: q.seller_id ? { sellerId: q.seller_id } : {}, include: { seller: { select: { shopName: true } }, order: { sele? |
| 123 | GET | `/api/v1/admin/store-settings` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2406` | serialize(rows) |
| 124 | PATCH | `/api/v1/admin/store-settings` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ values: z.record(z.string(), z.unknown()), }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:2413` | serialize(rows) |
| 125 | GET | `/api/v1/admin/store-settings/commission` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2458` | serialize({ default_percent: defaultRate?.value ?? 0, categories, overrides }) |
| 126 | PATCH | `/api/v1/admin/store-settings/commission` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ default_percent: z.coerce.number().min(0).max(100).optional(), category_id: z.string().uuid().optional(), percent: z.coerce.number().min(0).m? | `src/routes/admin.routes.ts:2470` | serialize(writes) |
| 127 | GET | `/api/v1/admin/store-settings/delivery` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2432` | serialize(Object.fromEntries(rows.map((row) => [row.key, row.value]))) |
| 128 | PATCH | `/api/v1/admin/store-settings/delivery` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ delivery_fee: z.coerce.number().min(0).optional(), free_delivery_enabled: z.boolean().optional(), additional_delivery_fee: z.coerce.number().? | `src/routes/admin.routes.ts:2442` | serialize(values) |
| 129 | GET | `/api/v1/admin/store-settings/food-area` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2485` | serialize(Object.fromEntries(rows.map((row) => [row.key, row.value]))) |
| 130 | PATCH | `/api/v1/admin/store-settings/food-area` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ food_area: z.unknown().optional(), food_delivery_fee: z.coerce.number().min(0).optional(), }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:2492` | serialize(values) |
| 131 | GET | `/api/v1/admin/support/tickets` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:2173` | await paged('supportTicket', { where: { ...(search ? { OR: [{ subject: search }, { requesterEmail: search }, { requesterName: search }] } : {}), ...(? |
| 132 | PATCH | `/api/v1/admin/support/tickets/:id` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ subject: z.string().min(1).max(180).optional(), admin_response: z.string().max(4000).optional(), }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:2218` | serialize(row) |
| 133 | GET | `/api/v1/admin/support/tickets/:id/messages` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:2187` | serialize(rows) |
| 134 | POST | `/api/v1/admin/support/tickets/:id/messages` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ message: z.string().min(1).max(4000) }) }).passthrough() | `src/routes/admin.routes.ts:2194` | 201 serialize(row) |
| 135 | PATCH | `/api/v1/admin/support/tickets/:id/status` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ status: z.enum(['open', 'in_progress', 'resolved']) }) }).passthrough() | `src/routes/admin.routes.ts:2232` | serialize(row) |
| 136 | DELETE | `/api/v1/admin/uploads` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ bucket: z.string().min(1).max(80), storage_key: z.string().min(1).max(512), }).passthrough() }).passthrough() | `src/routes/admin.routes.ts:2544` | 204 binary/text body |
| 137 | POST | `/api/v1/admin/uploads` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | z.object({ body: z.object({ bucket: z.string().min(1).max(80), file_name: z.string().min(1).max(180), mime_type: z.string().min(1).max(80), base64: z.string().min(1), ow? | `src/routes/admin.routes.ts:2523` | 201 { ...serialize(object), url: uploaded.url, key: uploaded.key } |
| 138 | GET | `/api/v1/admin/vendor-pickups` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | genericListSchema | `src/routes/admin.routes.ts:1225` | await paged('vendorPickup', { where: q.status && q.status !== 'all' ? { status: upper(q.status) as VendorPickupStatus } : {}, include: { seller: { se? |
| 139 | POST | `/api/v1/admin/vendor-pickups/:id/collected` | requireAdmin | ADMIN; aal2; ACTIVE (requireAdmin) | - | `src/routes/admin.routes.ts:1237` | serialize(pickup) / serialize(updated) |
| 140 | POST | `/api/v1/auth/auth-method` | - | public | emailSchema | `src/routes/auth.routes.ts:119` | await getAuthMethod(body.email) |
| 141 | POST | `/api/v1/auth/google` | - | public + signed Google bridge cookie | googleSchema | `src/routes/auth.routes.ts:203` | result |
| 142 | GET | `/api/v1/auth/google/callback` | - | public | callbackSchema | `src/routes/google.routes.ts:99` | target.toString() / new URL(redirect).toString() |
| 143 | POST | `/api/v1/auth/google/consume` | - | public | - | `src/routes/google.routes.ts:164` | { accessToken, refreshToken, expiresInSeconds: Number(payload.expiresInSeconds) \|\| 900, refreshExpiresInSeconds: Number(payload.refreshExpiresInSecon? |
| 144 | GET | `/api/v1/auth/google/start` | - | public | startSchema | `src/routes/google.routes.ts:72` | `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` |
| 145 | POST | `/api/v1/auth/login/password` | - | public | passwordLoginSchema | `src/routes/auth.routes.ts:173` | result |
| 146 | POST | `/api/v1/auth/logout` | - | public | refreshSchema | `src/routes/auth.routes.ts:223` | 204 binary/text body |
| 147 | GET | `/api/v1/auth/me` | requireAuth | authenticated (any role) | - | `src/routes/auth.routes.ts:272` | { user } |
| 148 | POST | `/api/v1/auth/mfa/challenge` | requireAuth | authenticated (any role) | - | `src/routes/auth.routes.ts:165` | await createMfaChallengeForUser(req.auth!.userId, requestContext(req)) |
| 149 | POST | `/api/v1/auth/mfa/enable` | requireAuth -> requireAal2 | authenticated (any role) | enableMfaSchema | `src/routes/auth.routes.ts:262` | result |
| 150 | POST | `/api/v1/auth/mfa/setup` | requireAuth -> requireAal2 | authenticated (any role) | - | `src/routes/auth.routes.ts:251` | result |
| 151 | GET | `/api/v1/auth/mfa/status` | requireAuth | authenticated (any role) | - | `src/routes/auth.routes.ts:233` | { isAdmin: req.auth!.roles.includes('ADMIN'), aal: req.auth!.aal, factorId: factor?.id ?? null, mfaEnabled: factor?.enabled === true, } |
| 152 | POST | `/api/v1/auth/mfa/verify` | - | public | challengeSchema | `src/routes/auth.routes.ts:193` | result |
| 153 | POST | `/api/v1/auth/otp/send` | - | public | emailOtpSendSchema | `src/routes/auth.routes.ts:128` | await sendEmailOtp(body, requestContext(req)) |
| 154 | POST | `/api/v1/auth/otp/verify` | - | public | challengeSchema | `src/routes/auth.routes.ts:183` | result |
| 155 | POST | `/api/v1/auth/otp/verify-email` | - | public | emailOtpVerifySchema | `src/routes/auth.routes.ts:137` | await verifyEmailOtp(body, requestContext(req)) |
| 156 | POST | `/api/v1/auth/password/update` | requireAuth | authenticated (any role) | passwordUpdateSchema | `src/routes/auth.routes.ts:156` | await updatePassword(req.auth!.userId, body.password) |
| 157 | POST | `/api/v1/auth/password/verify` | - | public | passwordLoginSchema | `src/routes/auth.routes.ts:110` | await verifyPasswordOnly(body) |
| 158 | POST | `/api/v1/auth/recovery/request` | - | public | emailSchema | `src/routes/auth.routes.ts:146` | await requestPasswordRecovery(body, requestContext(req)) |
| 159 | POST | `/api/v1/auth/refresh` | - | public | refreshSchema | `src/routes/auth.routes.ts:213` | result |
| 160 | POST | `/api/v1/auth/register` | - | public | registerSchema | `src/routes/auth.routes.ts:100` | 201 { user } |
| 161 | GET | `/api/v1/catalog/campaigns` | - | public | - | `src/routes/catalog.routes.ts:167` | { campaigns: await listActiveCampaigns() } |
| 162 | GET | `/api/v1/catalog/heroes` | - | public | - | `src/routes/catalog.routes.ts:146` | { heroes: await listActiveHeroes() } |
| 163 | GET | `/api/v1/catalog/metadata` | - | public | - | `src/routes/catalog.routes.ts:60` | await listPublicMetadata() |
| 164 | POST | `/api/v1/catalog/newsletter` | - | public | newsletterSchema | `src/routes/catalog.routes.ts:182` | await subscribeNewsletter(body.email, body.source) |
| 165 | GET | `/api/v1/catalog/products` | - | public | productPageQuery | `src/routes/catalog.routes.ts:68` | await listPublicProducts({ page: query.page, pageSize: query.pageSize, categoryId: query.categoryId, categoryIds, sellerId: query.sellerId, search: q? |
| 166 | GET | `/api/v1/catalog/products/by-ids` | - | public | idsQuery | `src/routes/catalog.routes.ts:94` | { products: await listPublicProductsByIds(ids.split(',').filter(Boolean)) } |
| 167 | GET | `/api/v1/catalog/products/slug/:slug` | - | public | - | `src/routes/catalog.routes.ts:102` | 404 { error: { code: 'NOT_FOUND', message: 'Product not found.' } } / { product } |
| 168 | GET | `/api/v1/catalog/promotions` | - | public | promotionQuery | `src/routes/catalog.routes.ts:154` | { promotions: await listActivePromotions(position, { sellerId, platformWide: platformWide === undefined ? undefined : platformWide === 'true', }), } |
| 169 | GET | `/api/v1/catalog/shops` | - | public | - | `src/routes/catalog.routes.ts:114` | { shops: await listPublicShops() } |
| 170 | GET | `/api/v1/catalog/shops/:sellerId/categories` | - | public | sellerCategoriesParams | `src/routes/catalog.routes.ts:126` | { categoryIds: rows.map((row) => row.categoryId).filter((id): id is string => Boolean(id)) } |
| 171 | GET | `/api/v1/catalog/store-settings` | - | public | - | `src/routes/catalog.routes.ts:174` | { settings: await getStoreSettings() } |
| 172 | GET | `/api/v1/customer/account-status` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:480` | { status: user.status.toLowerCase(), suspension_reason: user.suspensionReason, suspended_until: iso(user.suspendedAt), } |
| 173 | GET | `/api/v1/customer/addresses` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:105` | { addresses: rows.map(mapAddress) } |
| 174 | POST | `/api/v1/customer/addresses` | requireAuth | authenticated (any role) | addressSchema | `src/routes/customer.routes.ts:113` | 201 { address: mapAddress(row) } |
| 175 | DELETE | `/api/v1/customer/addresses/:id` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:142` | 204 binary/text body |
| 176 | PUT | `/api/v1/customer/addresses/:id` | requireAuth | authenticated (any role) | addressSchema | `src/routes/customer.routes.ts:121` | { address: mapAddress(row) } |
| 177 | POST | `/api/v1/customer/addresses/:id/default` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:132` | { updated: true } |
| 178 | DELETE | `/api/v1/customer/cart` | requireAuth | authenticated (any role) | cartSchema | `src/routes/customer.routes.ts:416` | 204 binary/text body |
| 179 | GET | `/api/v1/customer/cart` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:365` | { items: rows } |
| 180 | POST | `/api/v1/customer/cart` | requireAuth | authenticated (any role) | cartSchema | `src/routes/customer.routes.ts:384` | { items: items.map((item) => ({ ...item, variantId: item.variantId ?? null })) } |
| 181 | POST | `/api/v1/customer/email-event` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:726` | { accepted: true } |
| 182 | GET | `/api/v1/customer/evidence-url` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:678` | { url: `/files/evidence?path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}` } |
| 183 | GET | `/api/v1/customer/file-url` | requireAuth | authenticated (any role) | signedUrlSchema | `src/routes/customer.routes.ts:697` | { url: `/files/signed?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}` } |
| 184 | GET | `/api/v1/customer/notifications` | requireAuth | authenticated (any role) | audienceSchema | `src/routes/customer.routes.ts:198` | { notifications: rows.map((row) => ({ id: row.id, kind: row.kind.toLowerCase(), title: row.title, body: row.body, related_order_id: row.relatedOrderI? |
| 185 | POST | `/api/v1/customer/notifications/:id/read` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:220` | { updated: true } |
| 186 | POST | `/api/v1/customer/notifications/read-all` | requireAuth | authenticated (any role) | audienceSchema | `src/routes/customer.routes.ts:228` | { updated: true } |
| 187 | POST | `/api/v1/customer/push-test` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:709` | { accepted: true } |
| 188 | DELETE | `/api/v1/customer/push-token` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:473` | 204 binary/text body |
| 189 | POST | `/api/v1/customer/push-token` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:461` | { registered: true } |
| 190 | GET | `/api/v1/customer/seller-profile` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:630` | { profile: row ? mapSellerProfile(row) : null } |
| 191 | POST | `/api/v1/customer/seller-profile` | requireAuth | authenticated (any role) | sellerSchema | `src/routes/customer.routes.ts:635` | 201 { profile: mapSellerProfile(row) } |
| 192 | PUT | `/api/v1/customer/seller-profile` | requireAuth | authenticated (any role) | sellerSchema | `src/routes/customer.routes.ts:648` | { profile: mapSellerProfile(row) } |
| 193 | POST | `/api/v1/customer/seller-profile/resubmit` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:660` | { profile: mapSellerProfile(row) } |
| 194 | GET | `/api/v1/customer/support/tickets` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:237` | { tickets: rows.map((row) => ({ id: row.id, user_id: row.requesterId, requester_name: row.requesterName, requester_email: row.requesterEmail, subject? |
| 195 | POST | `/api/v1/customer/support/tickets` | requireAuth | authenticated (any role) | ticketSchema | `src/routes/customer.routes.ts:268` | 201 { ticket: { id: row.id, user_id: row.requesterId, requester_name: row.requesterName, requester_email: row.requesterEmail, subject: row.subject, messa? |
| 196 | GET | `/api/v1/customer/support/tickets/:id/messages` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:311` | { messages: rows.map((row) => ({ id: row.id, ticket_id: row.ticketId, sender_id: row.senderId, sender_role: row.senderRole.toLowerCase(), message: ro? |
| 197 | POST | `/api/v1/customer/support/tickets/:id/messages` | requireAuth | authenticated (any role) | messageSchema | `src/routes/customer.routes.ts:337` | 201 { message: { id: row.id, ticket_id: row.ticketId, sender_id: row.senderId, sender_role: row.senderRole.toLowerCase(), message: row.message, created_a? |
| 198 | DELETE | `/api/v1/customer/uploads` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:451` | 204 binary/text body |
| 199 | POST | `/api/v1/customer/uploads` | requireAuth | authenticated (any role) | uploadSchema | `src/routes/customer.routes.ts:441` | 201 await saveBase64Upload(body.bucket, body.key, body.base64, body.mimeType, maxBytes) |
| 200 | DELETE | `/api/v1/customer/wishlist` | requireAuth | authenticated (any role) | wishlistSchema | `src/routes/customer.routes.ts:178` | 204 binary/text body |
| 201 | GET | `/api/v1/customer/wishlist` | requireAuth | authenticated (any role) | - | `src/routes/customer.routes.ts:147` | { items: rows.map((row) => ({ productId: row.productId, variantId: row.variantId })) } |
| 202 | POST | `/api/v1/customer/wishlist` | requireAuth | authenticated (any role) | wishlistSchema | `src/routes/customer.routes.ts:163` | 201 { added: true } |
| 203 | GET | `/api/v1/health` | - | public | - | `src/routes/health.routes.ts:6` | 200 { status: db.status === 'up' ? 'ok' : 'degraded', service: 'jtbazar-central-backend', version: '0.1.0', timestamp: new Date().toISOString(), checks: ? |
| 204 | GET | `/api/v1/health/ready` | - | public | - | `src/routes/health.routes.ts:17` | 503 { status: 'not_ready', checks: { db } } / 200 { status: 'ready', checks: { db } } |
| 205 | GET | `/api/v1/openapi.json` | - | public | - | `src/routes/index.ts:25` | openApiDocument |
| 206 | GET | `/api/v1/orders` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:556` | { orders: rows.map(mapOrder) } |
| 207 | POST | `/api/v1/orders` | requireAuth | authenticated (any role) | placeOrderSchema | `src/routes/orders.routes.ts:422` | { orderId: existing.id, orderNumber: existing.orderNumber, subtotal: money(existing.subtotal), deliveryFee: money(existing.deliveryFee), total: money? / 201 { orderId: order.id, orderNumber: order.orderNumber, subtotal: money(order.subtotal), deliveryFee: money(order.deliveryFee), total: money(order.total? |
| 208 | POST | `/api/v1/orders/:id/cancel` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:640` | { cancelled: true } |
| 209 | POST | `/api/v1/orders/:id/delivery-otp/request` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:669` | { accepted: true } |
| 210 | GET | `/api/v1/orders/:id/items` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:610` | { items: rows.map((row) => mapOrderItem(row, row.productId ? images.get(row.productId) ?? null : null)) } |
| 211 | GET | `/api/v1/orders/by-number/:orderNumber` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:566` | { order: null } / { order: { ...mapOrder(row), items: items.map((item) => mapOrderItem(item, item.productId ? images.get(item.productId) ?? null : null)), }, } |
| 212 | POST | `/api/v1/orders/cases` | requireAuth | authenticated (any role) | caseSchema | `src/routes/orders.routes.ts:776` | 201 { case: await mapCase(row) } |
| 213 | GET | `/api/v1/orders/cases/mine` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:765` | { cases } |
| 214 | POST | `/api/v1/orders/delivery-otp-eligible` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:622` | { orderIds: [] } / { orderIds: [...new Set(rows.map((row) => row.orderId))] } |
| 215 | GET | `/api/v1/orders/delivery-quote` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:173` | await deliveryQuote(lat, lng) |
| 216 | GET | `/api/v1/orders/items` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:585` | { items: {} } / { items: grouped } |
| 217 | GET | `/api/v1/orders/reviews` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:885` | { reviews: [] } / { reviews: rows.map((row) => ({ id: row.id, product_id: row.productId, order_id: row.orderId, buyer_id: row.buyerId, seller_id: row.sellerId, rating:? |
| 218 | POST | `/api/v1/orders/reviews` | requireAuth | authenticated (any role) | reviewSchema | `src/routes/orders.routes.ts:818` | 201 { review: { id: row.id, product_id: row.productId, order_id: row.orderId, buyer_id: row.buyerId, seller_id: row.sellerId, rating: row.rating, title: ? |
| 219 | GET | `/api/v1/orders/reviews/ownership` | requireAuth | authenticated (any role) | reviewOwnershipSchema | `src/routes/orders.routes.ts:955` | { isOwn: Boolean(targetSellerId && targetSellerId === ownSeller?.id) } |
| 220 | GET | `/api/v1/orders/reviews/reviewable` | requireAuth | authenticated (any role) | - | `src/routes/orders.routes.ts:914` | { orderId: null } / { orderId: orders.find((order) => eligible.has(order.id) && !reviewed.has(order.id))?.id ?? null } |
| 221 | GET | `/api/v1/reviews` | - | public | listSchema | `src/routes/reviews.routes.ts:17` | { reviews: rows.map((row) => ({ id: row.id, product_id: row.productId, seller_id: row.sellerId, order_id: row.orderId, buyer_id: row.buyerId, buyer_n? |
| 222 | GET | `/api/v1/vendor/case-evidence-url` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1186` | { url: `/files/signed?bucket=complaint-evidence&path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}` } |
| 223 | GET | `/api/v1/vendor/cases` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1132` | { cases: rows.map((row) => { let evidencePath: string \| null = null; for (const entry of asArray(row.evidence)) { if (typeof entry === 'string' && en? |
| 224 | POST | `/api/v1/vendor/cases/:id/reply` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1170` | { case: { id: updated.id, status: lower(updated.status), seller_response: updated.sellerResponse } } |
| 225 | GET | `/api/v1/vendor/categories` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:282` | { categories: rows.map((row) => ({ id: row.id, name: row.name, parent_id: row.parentId, is_food_category: row.isFoodCategory, })), } |
| 226 | GET | `/api/v1/vendor/commission-preview` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | commissionSchema | `src/routes/vendor.routes.ts:299` | { rate: await commissionRate(category_id ?? null) } |
| 227 | GET | `/api/v1/vendor/deletion-requests` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:532` | { requests: rows.map((row) => ({ product_id: row.productId, status: row.status.toLowerCase() })) } |
| 228 | GET | `/api/v1/vendor/file-url` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | signedUrlSchema | `src/routes/vendor.routes.ts:1594` | { url: `/files/signed?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(path)}&token=${encodeURIComponent(token)}` } |
| 229 | DELETE | `/api/v1/vendor/images/:id` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:733` | { deleted: true } |
| 230 | PATCH | `/api/v1/vendor/images/sort` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | sortImagesSchema | `src/routes/vendor.routes.ts:750` | { updated: ids.length } |
| 231 | GET | `/api/v1/vendor/inventory` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | inventoryQuery | `src/routes/vendor.routes.ts:775` | { inventory: rows.map((row) => ({ id: row.id, product_id: row.productId, variant_id: row.variantId, quantity: row.quantity, low_stock_threshold: row.? |
| 232 | POST | `/api/v1/vendor/inventory/adjust` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | adjustSchema | `src/routes/vendor.routes.ts:896` | { updated: true } |
| 233 | POST | `/api/v1/vendor/inventory/bulk` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | bulkStockSchema | `src/routes/vendor.routes.ts:869` | { updated: body.changes.length } |
| 234 | GET | `/api/v1/vendor/inventory/movements` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:919` | { movements: rows.map((row) => ({ id: row.id, product_id: row.productId, variant_id: row.variantId, quantity_delta: row.quantityDelta, movement_type:? |
| 235 | POST | `/api/v1/vendor/inventory/set` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | stockSchema | `src/routes/vendor.routes.ts:852` | { updated: true } |
| 236 | GET | `/api/v1/vendor/me` | requireAuth | authenticated (any role) | - | `src/routes/vendor.routes.ts:233` | { user, seller: seller ? mapSeller(seller as unknown as Record<string, any>) : null, suspension_reason: suspensionReason, suspension_unverified: fals? |
| 237 | GET | `/api/v1/vendor/orders` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | orderQuery | `src/routes/vendor.routes.ts:973` | { items: rows.map((row) => ({ ...mapOrderItem({ id: row.id, orderId: row.orderId, orderNumber: row.order.orderNumber, orderCreatedAt: row.order.creat? |
| 238 | POST | `/api/v1/vendor/orders/:id/ready` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1082` | { pickup_status: lower(pickup.status) } |
| 239 | GET | `/api/v1/vendor/orders/pickup-statuses` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | pickupStatusSchema | `src/routes/vendor.routes.ts:1071` | { statuses: [] } / { statuses: rows.map((row) => ({ order_id: row.orderId, status: lower(row.status) })) } |
| 240 | GET | `/api/v1/vendor/overview` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:250` | { summary: { total_products: products, live_products: products, pending_products: await prisma.product.count({ where: { sellerId, moderationStatus: M? |
| 241 | GET | `/api/v1/vendor/products` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:308` | { products: rows.map((row) => mapProduct(row as unknown as Record<string, any>)) } |
| 242 | POST | `/api/v1/vendor/products` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | productSchema | `src/routes/vendor.routes.ts:368` | 201 { product: mapProduct(row as unknown as Record<string, any>) } |
| 243 | PATCH | `/api/v1/vendor/products/:id` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | productSchema | `src/routes/vendor.routes.ts:397` | { product: mapProduct(row as unknown as Record<string, any>) } |
| 244 | PATCH | `/api/v1/vendor/products/:id/daily-availability` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | dailyAvailabilitySchema | `src/routes/vendor.routes.ts:442` | { product: mapProduct(row as unknown as Record<string, any>) } |
| 245 | POST | `/api/v1/vendor/products/:id/deletion-request` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:520` | 201 { request: { product_id: row.productId, status: row.status.toLowerCase() } } |
| 246 | POST | `/api/v1/vendor/products/:id/finalize` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:506` | { product: mapProduct(row as unknown as Record<string, any>) } |
| 247 | PATCH | `/api/v1/vendor/products/:id/food-details` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | foodDetailsSchema | `src/routes/vendor.routes.ts:476` | { product: mapProduct(row as unknown as Record<string, any>) } |
| 248 | GET | `/api/v1/vendor/products/:id/images` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:690` | { images: rows.map((row) => mapImage(row as unknown as Record<string, any>)) } |
| 249 | POST | `/api/v1/vendor/products/:id/images` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | imageUploadSchema | `src/routes/vendor.routes.ts:697` | 201 { image: mapImage(row as unknown as Record<string, any>) } |
| 250 | GET | `/api/v1/vendor/products/:id/variants` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:543` | { variants: variants.map((row) => ({ id: row.id, option_label: row.optionLabel, option_value: row.optionValue, sku: row.sku, price_override: row.pric? |
| 251 | PUT | `/api/v1/vendor/products/:id/variants` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | variantsSchema | `src/routes/vendor.routes.ts:584` | { saved: saved.length } |
| 252 | POST | `/api/v1/vendor/products/:id/visibility` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:421` | { product: mapProduct(row as unknown as Record<string, any>) } |
| 253 | GET | `/api/v1/vendor/promotions` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1214` | { promotions: rows.map((row) => mapPromotion(row as unknown as Record<string, any>)) } |
| 254 | POST | `/api/v1/vendor/promotions` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | promotionSchema | `src/routes/vendor.routes.ts:1264` | 201 { promotion: mapPromotion(row as unknown as Record<string, any>) } |
| 255 | DELETE | `/api/v1/vendor/promotions/:id` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1288` | { deleted: true } |
| 256 | PATCH | `/api/v1/vendor/promotions/:id` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | promotionSchema | `src/routes/vendor.routes.ts:1273` | { promotion: mapPromotion(row as unknown as Record<string, any>) } |
| 257 | GET | `/api/v1/vendor/reviews` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1307` | { products: products.map((row) => mapProduct(row as unknown as Record<string, any>)), reviews: reviews.map((row) => ({ id: row.id, source: row.target? |
| 258 | PATCH | `/api/v1/vendor/shop` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | shopSchema | `src/routes/vendor.routes.ts:1493` | { profile: mapSeller(row as unknown as Record<string, any>) } |
| 259 | GET | `/api/v1/vendor/support/tickets` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1368` | { tickets: rows.map((row) => mapTicket(row as unknown as Record<string, any>)) } |
| 260 | POST | `/api/v1/vendor/support/tickets` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | ticketSchema | `src/routes/vendor.routes.ts:1384` | 201 { ticket: mapTicket(row as unknown as Record<string, any>), id: row.id } |
| 261 | GET | `/api/v1/vendor/support/tickets/:id/messages` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1417` | { messages: rows.map((row) => ({ id: row.id, ticket_id: row.ticketId, sender_id: row.senderId, sender_role: lower(row.senderRole), message: row.messa? |
| 262 | POST | `/api/v1/vendor/support/tickets/:id/messages` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | supportMessageSchema | `src/routes/vendor.routes.ts:1441` | 201 { message: { id: row.id, ticket_id: row.ticketId, sender_id: row.senderId, sender_role: lower(row.senderRole), message: row.message, created_at: row.? |
| 263 | DELETE | `/api/v1/vendor/uploads` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | - | `src/routes/vendor.routes.ts:1577` | { deleted: true } |
| 264 | POST | `/api/v1/vendor/uploads` | requireAuth -> requireVendor | VENDOR; ACTIVE; APPROVED; unlocked; TOTP if enabled | uploadSchema | `src/routes/vendor.routes.ts:1535` | 201 { url: uploaded.url, path: uploaded.key, bucket: uploaded.bucket } |
| 265 | GET | `/files/evidence` | - | public | - | `src/routes/file.routes.ts:12` | binary/text body |
| 266 | GET | `/files/signed` | - | public | - | `src/routes/file.routes.ts:39` | binary/text body |

## D2 - Website client calls (83)

Wrapper: `web:src/lib/apiClient.ts:129-189`; base URL default `http://localhost:4000/api/v1` (`web:src/lib/apiClient.ts:1`). Count: `83` calls. `[VERIFIED-BY-RUNNING]`

| Caller file:line | Client call | Backend endpoint | Status |
|---|---|---|---|
| `web:src/components/auth/MfaGate.tsx:36` | `GET /auth/mfa/status` | GET /api/v1/auth/mfa/status (src/routes/auth.routes.ts:233) | MAPPED |
| `web:src/components/auth/MfaGate.tsx:49` | `POST /auth/mfa/setup` | POST /api/v1/auth/mfa/setup (src/routes/auth.routes.ts:251) | MAPPED |
| `web:src/components/auth/MfaGate.tsx:74` | `POST /auth/mfa/enable` | POST /api/v1/auth/mfa/enable (src/routes/auth.routes.ts:262) | MAPPED |
| `web:src/components/auth/MfaGate.tsx:78` | `POST /auth/mfa/challenge` | POST /api/v1/auth/mfa/challenge (src/routes/auth.routes.ts:165) | MAPPED |
| `web:src/components/auth/MfaGate.tsx:79` | `POST /auth/mfa/verify` | POST /api/v1/auth/mfa/verify (src/routes/auth.routes.ts:193) | MAPPED |
| `web:src/components/reviews/ReviewComposer.tsx:40` | `GET /orders/reviews/ownership?:arg` | GET /api/v1/orders/reviews/ownership (src/routes/orders.routes.ts:955) | MAPPED |
| `web:src/contexts/CartContext.tsx:30` | `GET /customer/cart` | GET /api/v1/customer/cart (src/routes/customer.routes.ts:365) | MAPPED |
| `web:src/contexts/CartContext.tsx:39` | `POST /customer/cart` | POST /api/v1/customer/cart (src/routes/customer.routes.ts:384) | MAPPED |
| `web:src/lib/upload.ts:28` | `POST /customer/uploads` | POST /api/v1/customer/uploads (src/routes/customer.routes.ts:441) | MAPPED |
| `web:src/lib/upload.ts:39` | `DELETE /customer/uploads?:arg` | DELETE /api/v1/customer/uploads (src/routes/customer.routes.ts:451) | MAPPED |
| `web:src/lib/upload.ts:45` | `GET /customer/file-url?:arg` | GET /api/v1/customer/file-url (src/routes/customer.routes.ts:697) | MAPPED |
| `web:src/pages/CheckoutPage.tsx:252` | `GET /orders/delivery-quote?:arg` | GET /api/v1/orders/delivery-quote (src/routes/orders.routes.ts:173) | MAPPED |
| `web:src/pages/PublicShopPage.tsx:40` | `GET /catalog/shops/:arg/categories` | GET /api/v1/catalog/shops/:sellerId/categories (src/routes/catalog.routes.ts:126) | MAPPED |
| `web:src/services/account/addressService.ts:41` | `GET /customer/addresses` | GET /api/v1/customer/addresses (src/routes/customer.routes.ts:105) | MAPPED |
| `web:src/services/account/addressService.ts:46` | `POST /customer/addresses` | POST /api/v1/customer/addresses (src/routes/customer.routes.ts:113) | MAPPED |
| `web:src/services/account/addressService.ts:51` | `PUT /customer/addresses/:arg` | PUT /api/v1/customer/addresses/:id (src/routes/customer.routes.ts:121) | MAPPED |
| `web:src/services/account/addressService.ts:56` | `POST /customer/addresses/:arg/default` | POST /api/v1/customer/addresses/:id/default (src/routes/customer.routes.ts:132) | MAPPED |
| `web:src/services/account/addressService.ts:60` | `DELETE /customer/addresses/:arg` | DELETE /api/v1/customer/addresses/:id (src/routes/customer.routes.ts:142) | MAPPED |
| `web:src/services/account/commerceEmailService.ts:13` | `POST /customer/email-event` | POST /api/v1/customer/email-event (src/routes/customer.routes.ts:726) | MAPPED |
| `web:src/services/account/notificationService.ts:8` | `GET /customer/notifications?:arg` | GET /api/v1/customer/notifications (src/routes/customer.routes.ts:198) | MAPPED |
| `web:src/services/account/notificationService.ts:15` | `GET /customer/account-status` | GET /api/v1/customer/account-status (src/routes/customer.routes.ts:480) | MAPPED |
| `web:src/services/account/notificationService.ts:35` | `POST /customer/notifications/:arg/read` | POST /api/v1/customer/notifications/:id/read (src/routes/customer.routes.ts:220) | MAPPED |
| `web:src/services/account/notificationService.ts:40` | `POST /customer/notifications/read-all?:arg` | POST /api/v1/customer/notifications/read-all (src/routes/customer.routes.ts:228) | MAPPED |
| `web:src/services/account/profileService.ts:32` | `GET /account/profile` | GET /api/v1/account/profile (src/routes/account.routes.ts:39) | MAPPED |
| `web:src/services/account/profileService.ts:44` | `POST /account/profile` | POST /api/v1/account/profile (src/routes/account.routes.ts:49) | MAPPED |
| `web:src/services/account/supportService.ts:19` | `GET /customer/support/tickets` | GET /api/v1/customer/support/tickets (src/routes/customer.routes.ts:237) | MAPPED |
| `web:src/services/account/supportService.ts:24` | `POST /customer/support/tickets` | POST /api/v1/customer/support/tickets (src/routes/customer.routes.ts:268) | MAPPED |
| `web:src/services/account/supportService.ts:33` | `POST /customer/email-event` | POST /api/v1/customer/email-event (src/routes/customer.routes.ts:726) | MAPPED |
| `web:src/services/account/supportService.ts:46` | `GET /customer/support/tickets/:arg/messages` | GET /api/v1/customer/support/tickets/:id/messages (src/routes/customer.routes.ts:311) | MAPPED |
| `web:src/services/account/supportService.ts:51` | `POST /customer/support/tickets/:arg/messages` | POST /api/v1/customer/support/tickets/:id/messages (src/routes/customer.routes.ts:337) | MAPPED |
| `web:src/services/account/wishlistService.ts:9` | `GET /customer/wishlist` | GET /api/v1/customer/wishlist (src/routes/customer.routes.ts:147) | MAPPED |
| `web:src/services/account/wishlistService.ts:17` | `POST /customer/wishlist` | POST /api/v1/customer/wishlist (src/routes/customer.routes.ts:163) | MAPPED |
| `web:src/services/account/wishlistService.ts:21` | `DELETE /customer/wishlist` | DELETE /api/v1/customer/wishlist (src/routes/customer.routes.ts:178) | MAPPED |
| `web:src/services/auth/authService.ts:42` | `GET /auth/me` | GET /api/v1/auth/me (src/routes/auth.routes.ts:272) | MAPPED |
| `web:src/services/auth/authService.ts:57` | `POST /auth/password/verify` | POST /api/v1/auth/password/verify (src/routes/auth.routes.ts:110) | MAPPED |
| `web:src/services/auth/authService.ts:66` | `POST /auth/otp/send` | POST /api/v1/auth/otp/send (src/routes/auth.routes.ts:128) | MAPPED |
| `web:src/services/auth/authService.ts:75` | `POST /auth/otp/verify-email` | POST /api/v1/auth/otp/verify-email (src/routes/auth.routes.ts:137) | MAPPED |
| `web:src/services/auth/authService.ts:88` | `POST /auth/otp/verify-email` | POST /api/v1/auth/otp/verify-email (src/routes/auth.routes.ts:137) | MAPPED |
| `web:src/services/auth/authService.ts:97` | `POST /auth/otp/verify-email` | POST /api/v1/auth/otp/verify-email (src/routes/auth.routes.ts:137) | MAPPED |
| `web:src/services/auth/authService.ts:107` | `GET /auth/me` | GET /api/v1/auth/me (src/routes/auth.routes.ts:272) | MAPPED |
| `web:src/services/auth/authService.ts:130` | `POST /auth/auth-method` | POST /api/v1/auth/auth-method (src/routes/auth.routes.ts:119) | MAPPED |
| `web:src/services/auth/authService.ts:139` | `POST /auth/login/password` | POST /api/v1/auth/login/password (src/routes/auth.routes.ts:173) | MAPPED |
| `web:src/services/auth/authService.ts:149` | `POST /auth/register` | POST /api/v1/auth/register (src/routes/auth.routes.ts:100) | MAPPED |
| `web:src/services/auth/authService.ts:159` | `POST /auth/otp/send` | POST /api/v1/auth/otp/send (src/routes/auth.routes.ts:128) | MAPPED |
| `web:src/services/auth/authService.ts:192` | `POST /auth/google/consume` | POST /api/v1/auth/google/consume (src/routes/google.routes.ts:164) | MAPPED |
| `web:src/services/auth/authService.ts:223` | `POST /auth/recovery/request` | POST /api/v1/auth/recovery/request (src/routes/auth.routes.ts:146) | MAPPED |
| `web:src/services/auth/authService.ts:233` | `POST /auth/password/update` | POST /api/v1/auth/password/update (src/routes/auth.routes.ts:156) | MAPPED |
| `web:src/services/auth/authService.ts:253` | `GET /account/profile` | GET /api/v1/account/profile (src/routes/account.routes.ts:39) | MAPPED |
| `web:src/services/auth/authService.ts:261` | `POST /account/profile` | POST /api/v1/account/profile (src/routes/account.routes.ts:49) | MAPPED |
| `web:src/services/auth/authService.ts:274` | `POST /auth/logout` | POST /api/v1/auth/logout (src/routes/auth.routes.ts:223) | MAPPED |
| `web:src/services/marketplace/productCampaignService.ts:40` | `GET /catalog/campaigns` | GET /api/v1/catalog/campaigns (src/routes/catalog.routes.ts:167) | MAPPED |
| `web:src/services/marketplace/promotionsService.ts:67` | `GET /catalog/heroes` | GET /api/v1/catalog/heroes (src/routes/catalog.routes.ts:146) | MAPPED |
| `web:src/services/marketplace/promotionsService.ts:92` | `GET /catalog/promotions:arg` | - | MISSING |
| `web:src/services/marketplace/promotionsService.ts:122` | `GET /catalog/promotions?:arg` | GET /api/v1/catalog/promotions (src/routes/catalog.routes.ts:154) | MAPPED |
| `web:src/services/marketplace/vendorService.ts:118` | `GET /customer/seller-profile` | GET /api/v1/customer/seller-profile (src/routes/customer.routes.ts:630) | MAPPED |
| `web:src/services/marketplace/vendorService.ts:150` | `POST /customer/seller-profile` | POST /api/v1/customer/seller-profile (src/routes/customer.routes.ts:635) | MAPPED |
| `web:src/services/marketplace/vendorService.ts:168` | `PUT /customer/seller-profile` | PUT /api/v1/customer/seller-profile (src/routes/customer.routes.ts:648) | MAPPED |
| `web:src/services/marketplace/vendorService.ts:182` | `POST /customer/seller-profile/resubmit` | POST /api/v1/customer/seller-profile/resubmit (src/routes/customer.routes.ts:660) | MAPPED |
| `web:src/services/notifications/webPush.ts:47` | `POST /customer/push-token` | POST /api/v1/customer/push-token (src/routes/customer.routes.ts:461) | MAPPED |
| `web:src/services/notifications/webPush.ts:58` | `DELETE /customer/push-token?:arg).toString()}` | DELETE /api/v1/customer/push-token (src/routes/customer.routes.ts:473) | MAPPED |
| `web:src/services/notifications/webPush.ts:68` | `POST /customer/push-test` | POST /api/v1/customer/push-test (src/routes/customer.routes.ts:709) | MAPPED |
| `web:src/services/orders/orderService.ts:15` | `POST /orders` | POST /api/v1/orders (src/routes/orders.routes.ts:422) | MAPPED |
| `web:src/services/orders/orderService.ts:50` | `GET /orders` | GET /api/v1/orders (src/routes/orders.routes.ts:556) | MAPPED |
| `web:src/services/orders/orderService.ts:56` | `POST /orders/delivery-otp-eligible` | POST /api/v1/orders/delivery-otp-eligible (src/routes/orders.routes.ts:622) | MAPPED |
| `web:src/services/orders/orderService.ts:61` | `POST /orders/:arg/cancel` | POST /api/v1/orders/:id/cancel (src/routes/orders.routes.ts:640) | MAPPED |
| `web:src/services/orders/orderService.ts:65` | `GET /orders/by-number/:arg` | GET /api/v1/orders/by-number/:orderNumber (src/routes/orders.routes.ts:566) | MAPPED |
| `web:src/services/orders/orderService.ts:70` | `GET /orders/:arg/items` | GET /api/v1/orders/:id/items (src/routes/orders.routes.ts:610) | MAPPED |
| `web:src/services/orders/orderService.ts:79` | `GET /orders/items?:arg).toString()}` | GET /api/v1/orders/items (src/routes/orders.routes.ts:585) | MAPPED |
| `web:src/services/orders/orderService.ts:86` | `GET /orders/cases/mine` | GET /api/v1/orders/cases/mine (src/routes/orders.routes.ts:765) | MAPPED |
| `web:src/services/orders/orderService.ts:129` | `POST /orders/cases` | POST /api/v1/orders/cases (src/routes/orders.routes.ts:776) | MAPPED |
| `web:src/services/orders/orderService.ts:143` | `GET /customer/evidence-url?:arg` | GET /api/v1/customer/evidence-url (src/routes/customer.routes.ts:678) | MAPPED |
| `web:src/services/orders/orderService.ts:152` | `POST /orders/:arg/delivery-otp/request` | POST /api/v1/orders/:id/delivery-otp/request (src/routes/orders.routes.ts:669) | MAPPED |
| `web:src/services/products/catalogService.ts:7` | `GET /catalog/metadata` | GET /api/v1/catalog/metadata (src/routes/catalog.routes.ts:60) | MAPPED |
| `web:src/services/products/catalogService.ts:71` | `GET /catalog/products?:arg` | GET /api/v1/catalog/products (src/routes/catalog.routes.ts:68) | MAPPED |
| `web:src/services/products/catalogService.ts:79` | `GET /catalog/products/slug/:arg` | GET /api/v1/catalog/products/slug/:slug (src/routes/catalog.routes.ts:102) | MAPPED |
| `web:src/services/products/catalogService.ts:90` | `GET /catalog/products/by-ids?ids=:arg` | GET /api/v1/catalog/products/by-ids (src/routes/catalog.routes.ts:94) | MAPPED |
| `web:src/services/products/reviewService.ts:46` | `POST /orders/reviews` | POST /api/v1/orders/reviews (src/routes/orders.routes.ts:818) | MAPPED |
| `web:src/services/products/reviewService.ts:62` | `POST /orders/reviews` | POST /api/v1/orders/reviews (src/routes/orders.routes.ts:818) | MAPPED |
| `web:src/services/products/reviewService.ts:73` | `GET /reviews?:arg` | GET /api/v1/reviews (src/routes/reviews.routes.ts:17) | MAPPED |
| `web:src/services/products/reviewService.ts:79` | `GET /reviews?:arg` | GET /api/v1/reviews (src/routes/reviews.routes.ts:17) | MAPPED |
| `web:src/services/products/reviewService.ts:88` | `GET /orders/reviews/reviewable?:arg` | GET /api/v1/orders/reviews/reviewable (src/routes/orders.routes.ts:914) | MAPPED |
| `web:src/services/store/newsletterService.ts:4` | `POST /catalog/newsletter` | POST /api/v1/catalog/newsletter (src/routes/catalog.routes.ts:182) | MAPPED |
| `web:src/services/store/storeSettingsService.ts:31` | `GET /catalog/store-settings` | GET /api/v1/catalog/store-settings (src/routes/catalog.routes.ts:174) | MAPPED |

## D3 - Vendor dashboard client calls (54)

Wrapper: `vendor-ui:src/lib/apiClient.ts:142-189`; base URL default `http://localhost:4000/api/v1` (`vendor-ui:src/lib/apiClient.ts:1`). Count: `54` calls. `[VERIFIED-BY-RUNNING]`

| Caller file:line | Client call | Backend endpoint | Status |
|---|---|---|---|
| `vendor-ui:src/components/auth/VendorMfaGate.tsx:42` | `GET /auth/mfa/status` | GET /api/v1/auth/mfa/status (src/routes/auth.routes.ts:233) | MAPPED |
| `vendor-ui:src/components/auth/VendorMfaGate.tsx:66` | `POST /auth/mfa/challenge` | POST /api/v1/auth/mfa/challenge (src/routes/auth.routes.ts:165) | MAPPED |
| `vendor-ui:src/components/auth/VendorMfaGate.tsx:93` | `POST /auth/mfa/verify` | POST /api/v1/auth/mfa/verify (src/routes/auth.routes.ts:193) | MAPPED |
| `vendor-ui:src/context/VendorAuthContext.tsx:41` | `GET /vendor/me` | GET /api/v1/vendor/me (src/routes/vendor.routes.ts:233) | MAPPED |
| `vendor-ui:src/lib/authService.ts:18` | `GET /auth/me` | GET /api/v1/auth/me (src/routes/auth.routes.ts:272) | MAPPED |
| `vendor-ui:src/lib/authService.ts:34` | `GET /auth/me` | GET /api/v1/auth/me (src/routes/auth.routes.ts:272) | MAPPED |
| `vendor-ui:src/lib/authService.ts:41` | `POST /auth/google/consume` | POST /api/v1/auth/google/consume (src/routes/google.routes.ts:164) | MAPPED |
| `vendor-ui:src/lib/authService.ts:52` | `POST /auth/logout` | POST /api/v1/auth/logout (src/routes/auth.routes.ts:223) | MAPPED |
| `vendor-ui:src/lib/upload.ts:30` | `POST /vendor/uploads` | POST /api/v1/vendor/uploads (src/routes/vendor.routes.ts:1535) | MAPPED |
| `vendor-ui:src/lib/upload.ts:40` | `DELETE /vendor/uploads?:arg` | DELETE /api/v1/vendor/uploads (src/routes/vendor.routes.ts:1577) | MAPPED |
| `vendor-ui:src/lib/upload.ts:46` | `GET /vendor/file-url?:arg` | GET /api/v1/vendor/file-url (src/routes/vendor.routes.ts:1594) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:57` | `POST /auth/password/verify` | POST /api/v1/auth/password/verify (src/routes/auth.routes.ts:110) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:66` | `POST /auth/otp/send` | POST /api/v1/auth/otp/send (src/routes/auth.routes.ts:128) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:75` | `POST /auth/otp/verify-email` | POST /api/v1/auth/otp/verify-email (src/routes/auth.routes.ts:137) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:99` | `POST /auth/auth-method` | POST /api/v1/auth/auth-method (src/routes/auth.routes.ts:119) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:150` | `GET /vendor/me` | GET /api/v1/vendor/me (src/routes/vendor.routes.ts:233) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:173` | `GET /customer/notifications?audience=vendor` | GET /api/v1/customer/notifications (src/routes/customer.routes.ts:198) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:186` | `POST /customer/notifications/read-all?audience=vendor` | POST /api/v1/customer/notifications/read-all (src/routes/customer.routes.ts:228) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:190` | `GET /vendor/promotions` | GET /api/v1/vendor/promotions (src/routes/vendor.routes.ts:1214) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:225` | `DELETE /vendor/promotions/:arg` | DELETE /api/v1/vendor/promotions/:id (src/routes/vendor.routes.ts:1288) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:286` | `POST /vendor/promotions` | POST /api/v1/vendor/promotions (src/routes/vendor.routes.ts:1264) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:305` | `PATCH /vendor/promotions/:arg` | PATCH /api/v1/vendor/promotions/:id (src/routes/vendor.routes.ts:1273) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:309` | `GET /vendor/products` | GET /api/v1/vendor/products (src/routes/vendor.routes.ts:308) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:329` | `GET /vendor/reviews` | GET /api/v1/vendor/reviews (src/routes/vendor.routes.ts:1307) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:334` | `GET /vendor/inventory?limit=1000` | GET /api/v1/vendor/inventory (src/routes/vendor.routes.ts:775) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:347` | `GET /vendor/orders?:arg` | GET /api/v1/vendor/orders (src/routes/vendor.routes.ts:973) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:352` | `GET /vendor/cases` | GET /api/v1/vendor/cases (src/routes/vendor.routes.ts:1132) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:357` | `POST /vendor/products/:arg/visibility` | POST /api/v1/vendor/products/:id/visibility (src/routes/vendor.routes.ts:421) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:363` | `POST /vendor/inventory/set` | POST /api/v1/vendor/inventory/set (src/routes/vendor.routes.ts:852) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:381` | `POST /vendor/inventory/bulk` | POST /api/v1/vendor/inventory/bulk (src/routes/vendor.routes.ts:869) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:389` | `POST /vendor/orders/:arg/ready` | POST /api/v1/vendor/orders/:id/ready (src/routes/vendor.routes.ts:1082) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:398` | `POST /vendor/cases/:arg/reply` | POST /api/v1/vendor/cases/:id/reply (src/routes/vendor.routes.ts:1170) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:403` | `GET /vendor/commission-preview:arg` | - | MISSING |
| `vendor-ui:src/services/marketplaceApi.ts:428` | `POST /vendor/products` | POST /api/v1/vendor/products (src/routes/vendor.routes.ts:368) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:445` | `GET /vendor/products/:arg/variants` | GET /api/v1/vendor/products/:id/variants (src/routes/vendor.routes.ts:543) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:468` | `PUT /vendor/products/:arg/variants` | PUT /api/v1/vendor/products/:id/variants (src/routes/vendor.routes.ts:584) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:490` | `PATCH /vendor/products/:arg` | PATCH /api/v1/vendor/products/:id (src/routes/vendor.routes.ts:397) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:496` | `GET /vendor/categories` | GET /api/v1/vendor/categories (src/routes/vendor.routes.ts:282) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:504` | `POST /vendor/products/:arg/images` | POST /api/v1/vendor/products/:id/images (src/routes/vendor.routes.ts:697) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:516` | `GET /vendor/case-evidence-url?:arg` | GET /api/v1/vendor/case-evidence-url (src/routes/vendor.routes.ts:1186) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:524` | `GET /vendor/inventory/movements` | GET /api/v1/vendor/inventory/movements (src/routes/vendor.routes.ts:919) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:531` | `GET /vendor/products/:arg/images` | GET /api/v1/vendor/products/:id/images (src/routes/vendor.routes.ts:690) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:540` | `GET /vendor/products/:arg/images` | GET /api/v1/vendor/products/:id/images (src/routes/vendor.routes.ts:690) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:560` | `POST /vendor/products/:arg/deletion-request` | POST /api/v1/vendor/products/:id/deletion-request (src/routes/vendor.routes.ts:520) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:564` | `GET /vendor/deletion-requests` | GET /api/v1/vendor/deletion-requests (src/routes/vendor.routes.ts:532) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:570` | `POST /vendor/inventory/adjust` | POST /api/v1/vendor/inventory/adjust (src/routes/vendor.routes.ts:896) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:579` | `PATCH /vendor/products/:arg/daily-availability` | PATCH /api/v1/vendor/products/:id/daily-availability (src/routes/vendor.routes.ts:442) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:592` | `PATCH /vendor/products/:arg/food-details` | PATCH /api/v1/vendor/products/:id/food-details (src/routes/vendor.routes.ts:476) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:604` | `POST /vendor/products/:arg/finalize` | POST /api/v1/vendor/products/:id/finalize (src/routes/vendor.routes.ts:506) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:612` | `GET /vendor/support/tickets` | GET /api/v1/vendor/support/tickets (src/routes/vendor.routes.ts:1368) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:617` | `GET /vendor/support/tickets/:arg/messages` | GET /api/v1/vendor/support/tickets/:id/messages (src/routes/vendor.routes.ts:1417) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:627` | `POST /vendor/support/tickets` | POST /api/v1/vendor/support/tickets (src/routes/vendor.routes.ts:1384) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:636` | `POST /vendor/support/tickets/:arg/messages` | POST /api/v1/vendor/support/tickets/:id/messages (src/routes/vendor.routes.ts:1441) | MAPPED |
| `vendor-ui:src/services/marketplaceApi.ts:700` | `PATCH /vendor/shop` | PATCH /api/v1/vendor/shop (src/routes/vendor.routes.ts:1493) | MAPPED |

## D4 - Admin adapter `TABLE_PATHS` (38 entries)

Source: `admin-ui:src/lib/adminClient.ts:16-55`. Reads via an unmapped table throw at `admin-ui:src/lib/adminClient.ts:380-381`; adapter paths are prefixed with `/api/v1` before matching the central router. `[READ-ONLY]`

| Legacy table | Adapter path | Adapter line | Backend endpoint | Status |
|---|---|---|---|---|
| `categories` | `/admin/categories` | `admin-ui:src/lib/adminClient.ts:17` | GET /api/v1/admin/categories (`src/routes/admin.routes.ts:723`) | MAPPED |
| `homepage_heroes` | `/admin/heroes` | `admin-ui:src/lib/adminClient.ts:18` | GET /api/v1/admin/heroes (`src/routes/admin.routes.ts:822`) | MAPPED |
| `heroes` | `/admin/heroes` | `admin-ui:src/lib/adminClient.ts:19` | GET /api/v1/admin/heroes (`src/routes/admin.routes.ts:822`) | MAPPED |
| `promotions` | `/admin/promotions` | `admin-ui:src/lib/adminClient.ts:20` | GET /api/v1/admin/promotions (`src/routes/admin.routes.ts:898`) | MAPPED |
| `product_campaigns` | `/admin/campaigns` | `admin-ui:src/lib/adminClient.ts:21` | GET /api/v1/admin/campaigns (`src/routes/admin.routes.ts:1042`) | MAPPED |
| `product_videos` | `/admin/product-videos` | `admin-ui:src/lib/adminClient.ts:22` | GET /api/v1/admin/product-videos (`src/routes/admin.routes.ts:978`) | MAPPED |
| `products` | `/admin/products` | `admin-ui:src/lib/adminClient.ts:23` | GET /api/v1/admin/products (`src/routes/admin.routes.ts:407`) | MAPPED |
| `seller_profiles` | `/admin/sellers` | `admin-ui:src/lib/adminClient.ts:24` | GET /api/v1/admin/sellers (`src/routes/admin.routes.ts:1128`) | MAPPED |
| `sellers` | `/admin/sellers` | `admin-ui:src/lib/adminClient.ts:25` | GET /api/v1/admin/sellers (`src/routes/admin.routes.ts:1128`) | MAPPED |
| `orders` | `/admin/orders` | `admin-ui:src/lib/adminClient.ts:26` | GET /api/v1/admin/orders (`src/routes/admin.routes.ts:1453`) | MAPPED |
| `manual_orders` | `/admin/manual-orders` | `admin-ui:src/lib/adminClient.ts:27` | GET /api/v1/admin/manual-orders (`src/routes/admin.routes.ts:1541`) | MAPPED |
| `vendor_order_pickups` | `/admin/vendor-pickups` | `admin-ui:src/lib/adminClient.ts:28` | GET /api/v1/admin/vendor-pickups (`src/routes/admin.routes.ts:1225`) | MAPPED |
| `product_inventory` | `/admin/inventory` | `admin-ui:src/lib/adminClient.ts:29` | GET /api/v1/admin/inventory (`src/routes/admin.routes.ts:1756`) | MAPPED |
| `inventory` | `/admin/inventory` | `admin-ui:src/lib/adminClient.ts:30` | GET /api/v1/admin/inventory (`src/routes/admin.routes.ts:1756`) | MAPPED |
| `customers` | `/admin/customers` | `admin-ui:src/lib/adminClient.ts:31` | GET /api/v1/admin/customers (`src/routes/admin.routes.ts:1933`) | MAPPED |
| `profiles` | `/account/profile` | `admin-ui:src/lib/adminClient.ts:32` | GET /api/v1/account/profile (`src/routes/account.routes.ts:39`) | MAPPED / SHAPE-RISK |
| `notifications` | `/admin/notifications` | `admin-ui:src/lib/adminClient.ts:33` | GET /api/v1/admin/notifications (`src/routes/admin.routes.ts:2008`) | MAPPED |
| `marketplace_cases` | `/admin/cases` | `admin-ui:src/lib/adminClient.ts:34` | GET /api/v1/admin/cases (`src/routes/admin.routes.ts:2112`) | MAPPED |
| `cases` | `/admin/cases` | `admin-ui:src/lib/adminClient.ts:35` | GET /api/v1/admin/cases (`src/routes/admin.routes.ts:2112`) | MAPPED |
| `support_tickets` | `/admin/support/tickets` | `admin-ui:src/lib/adminClient.ts:36` | GET /api/v1/admin/support/tickets (`src/routes/admin.routes.ts:2173`) | MAPPED |
| `customer_support_tickets` | `/admin/support/tickets` | `admin-ui:src/lib/adminClient.ts:37` | GET /api/v1/admin/support/tickets (`src/routes/admin.routes.ts:2173`) | MAPPED |
| `support_ticket_messages` | `/admin/support/tickets` | `admin-ui:src/lib/adminClient.ts:38` | GET /api/v1/admin/support/tickets (`src/routes/admin.routes.ts:2173`) | MAPPED |
| `customer_support_messages` | `/admin/support/tickets` | `admin-ui:src/lib/adminClient.ts:39` | GET /api/v1/admin/support/tickets (`src/routes/admin.routes.ts:2173`) | MAPPED |
| `admin_refund_records` | `/admin/refunds` | `admin-ui:src/lib/adminClient.ts:40` | GET /api/v1/admin/refunds (`src/routes/admin.routes.ts:2247`) | MAPPED |
| `refunds` | `/admin/refunds` | `admin-ui:src/lib/adminClient.ts:41` | GET /api/v1/admin/refunds (`src/routes/admin.routes.ts:2247`) | MAPPED |
| `vendor_settlement_batches` | `/admin/settlements/batches` | `admin-ui:src/lib/adminClient.ts:42` | GET /api/v1/admin/settlements/batches (`src/routes/admin.routes.ts:2351`) | MAPPED |
| `vendor_settlement_items` | `/admin/settlements/items` | `admin-ui:src/lib/adminClient.ts:43` | GET /api/v1/admin/settlements/items (`src/routes/admin.routes.ts:2360`) | MAPPED |
| `settlement_batches` | `/admin/settlements/batches` | `admin-ui:src/lib/adminClient.ts:44` | GET /api/v1/admin/settlements/batches (`src/routes/admin.routes.ts:2351`) | MAPPED |
| `settlement_items` | `/admin/settlements/items` | `admin-ui:src/lib/adminClient.ts:45` | GET /api/v1/admin/settlements/items (`src/routes/admin.routes.ts:2360`) | MAPPED |
| `admin_audit_logs` | `/admin/audit-log` | `admin-ui:src/lib/adminClient.ts:46` | GET /api/v1/admin/audit-log (`src/routes/admin.routes.ts:2506`) | MAPPED |
| `audit_logs` | `/admin/audit-log` | `admin-ui:src/lib/adminClient.ts:47` | GET /api/v1/admin/audit-log (`src/routes/admin.routes.ts:2506`) | MAPPED |
| `store_settings` | `/admin/store-settings` | `admin-ui:src/lib/adminClient.ts:48` | GET /api/v1/admin/store-settings (`src/routes/admin.routes.ts:2406`) | MAPPED |
| `driver_applications` | `/admin/drivers/applications` | `admin-ui:src/lib/adminClient.ts:49` | GET /api/v1/admin/drivers/applications (`src/routes/admin.routes.ts:1824`) | MAPPED |
| `driver_assignments` | `/admin/drivers/assignments` | `admin-ui:src/lib/adminClient.ts:50` | GET /api/v1/admin/drivers/assignments (`src/routes/admin.routes.ts:1869`) | MAPPED |
| `customer_driver_access` | `/admin/drivers/customers` | `admin-ui:src/lib/adminClient.ts:51` | GET /api/v1/admin/drivers/customers (`src/routes/admin.routes.ts:1801`) | MAPPED |
| `delivery_batches` | `/admin/orders` | `admin-ui:src/lib/adminClient.ts:52` | GET /api/v1/admin/orders (`src/routes/admin.routes.ts:1453`) | MAPPED / SHAPE-RISK |
| `delivery_batch_orders` | `/admin/orders` | `admin-ui:src/lib/adminClient.ts:53` | GET /api/v1/admin/orders (`src/routes/admin.routes.ts:1453`) | MAPPED / SHAPE-RISK |
| `product_deletion_requests` | `/admin/product-deletion-requests` | `admin-ui:src/lib/adminClient.ts:54` | GET /api/v1/admin/product-deletion-requests (`src/routes/admin.routes.ts:691`) | MAPPED |

## D5 - Admin adapter RPC switch (71 cases)

Source: `admin-ui:src/lib/adminClient.ts:890-1364`. Each legacy `rpc(name, args)` is translated to one or more central REST calls. Adapter paths are prefixed with `/api/v1` before matching the central router. `[READ-ONLY]`

| Legacy RPC | Case line | Central REST call(s) in adapter | Backend endpoint | Status |
|---|---|---|---|---|
| `admin_account_suspensions` | `admin-ui:src/lib/adminClient.ts:955` | GET /admin/account-suspensions | GET /api/v1/admin/account-suspensions (`src/routes/admin.routes.ts:1983`) | MAPPED |
| `admin_adjust_inventory` | `admin-ui:src/lib/adminClient.ts:1001` | POST /admin/inventory/adjust | POST /api/v1/admin/inventory/adjust (`src/routes/admin.routes.ts:1772`) | MAPPED |
| `admin_adjust_inventory_batch` | `admin-ui:src/lib/adminClient.ts:1012` | POST /admin/inventory/bulk | POST /api/v1/admin/inventory/bulk (`src/routes/admin.routes.ts:1787`) | MAPPED |
| `admin_assign_driver_to_delivery_batch` | `admin-ui:src/lib/adminClient.ts:1135` | POST /admin/orders/batches/:arg/assign-driver | POST /api/v1/admin/orders/batches/:id/assign-driver (`src/routes/admin.routes.ts:1396`) | MAPPED |
| `admin_assign_driver_to_manual_order` | `admin-ui:src/lib/adminClient.ts:1326` | POST /admin/manual-orders/:arg/assign-driver | POST /api/v1/admin/manual-orders/:id/assign-driver (`src/routes/admin.routes.ts:1603`) | MAPPED |
| `admin_cancel_order_item` | `admin-ui:src/lib/adminClient.ts:1138` | POST /admin/orders/items/:arg/cancel | POST /api/v1/admin/orders/items/:id/cancel (`src/routes/admin.routes.ts:1420`) | MAPPED |
| `admin_confirm_customer_order` | `admin-ui:src/lib/adminClient.ts:981` | POST /admin/orders/:arg/confirm ; POST /admin/orders/:arg/reject | POST /api/v1/admin/orders/:id/confirm (`src/routes/admin.routes.ts:1481`) ; POST /api/v1/admin/orders/:id/reject (`src/routes/admin.routes.ts:1497`) | MAPPED, MAPPED |
| `admin_confirm_orders_with_delivery_batch` | `admin-ui:src/lib/adminClient.ts:1100` | POST /admin/orders/:arg/confirm | POST /api/v1/admin/orders/:id/confirm (`src/routes/admin.routes.ts:1481`) | MAPPED |
| `admin_count_products_page` | `admin-ui:src/lib/adminClient.ts:911` | - | - | DEAD / no backend call |
| `admin_count_vendor_directory` | `admin-ui:src/lib/adminClient.ts:946` | - | - | DEAD / no backend call |
| `admin_create_combined_driver_batch` | `admin-ui:src/lib/adminClient.ts:1351` | - | - | DEAD / no backend call |
| `admin_create_followup_delivery_batch` | `admin-ui:src/lib/adminClient.ts:1123` | - | - | DEAD / no backend call |
| `admin_create_inventory_with_note` | `admin-ui:src/lib/adminClient.ts:1029` | POST /admin/inventory/adjust | POST /api/v1/admin/inventory/adjust (`src/routes/admin.routes.ts:1772`) | MAPPED |
| `admin_create_vendor_settlement` | `admin-ui:src/lib/adminClient.ts:1216` | - | - | DEAD / no backend call |
| `admin_customer_summary` | `admin-ui:src/lib/adminClient.ts:951` | - | - | DEAD / no backend call |
| `admin_dashboard_summary` | `admin-ui:src/lib/adminClient.ts:894` | GET /admin/overview | GET /api/v1/admin/overview (`src/routes/admin.routes.ts:207`) | MAPPED |
| `admin_decide_marketplace_case` | `admin-ui:src/lib/adminClient.ts:1175` | PATCH /admin/cases/:arg/decision | PATCH /api/v1/admin/cases/:id/decision (`src/routes/admin.routes.ts:2134`) | MAPPED |
| `admin_delete_manual_order` | `admin-ui:src/lib/adminClient.ts:1336` | DELETE /admin/manual-orders/:arg | DELETE /api/v1/admin/manual-orders/:id (`src/routes/admin.routes.ts:1708`) | MAPPED |
| `admin_delete_product` | `admin-ui:src/lib/adminClient.ts:969` | DELETE /admin/products/:arg | DELETE /api/v1/admin/products/:id (`src/routes/admin.routes.ts:523`) | MAPPED |
| `admin_find_customer_delivery_orders` | `admin-ui:src/lib/adminClient.ts:1097` | POST /admin/orders/batches/find-customers | POST /api/v1/admin/orders/batches/find-customers (`src/routes/admin.routes.ts:1343`) | MAPPED |
| `admin_generate_manual_order_delivery_otp` | `admin-ui:src/lib/adminClient.ts:1307` | - | - | DEAD / no backend call |
| `admin_get_commission_settings` | `admin-ui:src/lib/adminClient.ts:1037` | - | - | DEAD / no backend call |
| `admin_get_delivery_pricing_settings` | `admin-ui:src/lib/adminClient.ts:1061` | - | - | DEAD / no backend call |
| `admin_get_driver_delivery_proof_path` | `admin-ui:src/lib/adminClient.ts:1271` | - | - | DEAD / no backend call |
| `admin_get_jtbazar_food_delivery_settings` | `admin-ui:src/lib/adminClient.ts:1080` | - | - | DEAD / no backend call |
| `admin_get_manual_order_delivery_otp` | `admin-ui:src/lib/adminClient.ts:1300` | - | - | DEAD / no backend call |
| `admin_get_manual_order_delivery_proof_path` | `admin-ui:src/lib/adminClient.ts:1272` | - | - | DEAD / no backend call |
| `admin_get_product_by_id` | `admin-ui:src/lib/adminClient.ts:924` | GET /admin/products/:arg | GET /api/v1/admin/products/:id (`src/routes/admin.routes.ts:433`) | MAPPED |
| `admin_list_all_manual_order_driver_assignments` | `admin-ui:src/lib/adminClient.ts:1233` | GET /admin/drivers/assignments | GET /api/v1/admin/drivers/assignments (`src/routes/admin.routes.ts:1869`) | MAPPED |
| `admin_list_approved_drivers` | `admin-ui:src/lib/adminClient.ts:1340` | GET /admin/manual-orders/drivers | GET /api/v1/admin/manual-orders/drivers (`src/routes/admin.routes.ts:1551`) | MAPPED |
| `admin_list_customer_reviews` | `admin-ui:src/lib/adminClient.ts:1144` | GET /admin/reviews | GET /api/v1/admin/reviews (`src/routes/admin.routes.ts:1100`) | MAPPED |
| `admin_list_driver_applications` | `admin-ui:src/lib/adminClient.ts:1228` | GET /admin/drivers/applications | GET /api/v1/admin/drivers/applications (`src/routes/admin.routes.ts:1824`) | MAPPED |
| `admin_list_driver_assignments_v2` | `admin-ui:src/lib/adminClient.ts:1231` | - | - | DEAD / no backend call |
| `admin_list_driver_cash_reconciliation` | `admin-ui:src/lib/adminClient.ts:1241` | - | - | DEAD / no backend call |
| `admin_list_driver_customers` | `admin-ui:src/lib/adminClient.ts:1225` | GET /admin/drivers/customers | GET /api/v1/admin/drivers/customers (`src/routes/admin.routes.ts:1801`) | MAPPED |
| `admin_list_manual_order_driver_assignments_v2` | `admin-ui:src/lib/adminClient.ts:1293` | GET /admin/drivers/assignments | GET /api/v1/admin/drivers/assignments (`src/routes/admin.routes.ts:1869`) | MAPPED |
| `admin_list_manual_order_driver_cash_reconciliation` | `admin-ui:src/lib/adminClient.ts:1242` | GET /admin/drivers/cash | GET /api/v1/admin/drivers/cash (`src/routes/admin.routes.ts:1882`) | MAPPED |
| `admin_list_manual_order_drivers` | `admin-ui:src/lib/adminClient.ts:1279` | GET /admin/manual-orders/drivers | GET /api/v1/admin/manual-orders/drivers (`src/routes/admin.routes.ts:1551`) | MAPPED |
| `admin_list_order_driver_assignments_v2` | `admin-ui:src/lib/adminClient.ts:1232` | - | - | DEAD / no backend call |
| `admin_list_overdue_vendor_pickups` | `admin-ui:src/lib/adminClient.ts:995` | GET /admin/orders/pickups/overdue | GET /api/v1/admin/orders/pickups/overdue (`src/routes/admin.routes.ts:1290`) | MAPPED |
| `admin_list_product_deletion_requests` | `admin-ui:src/lib/adminClient.ts:958` | GET /admin/product-deletion-requests | GET /api/v1/admin/product-deletion-requests (`src/routes/admin.routes.ts:691`) | MAPPED |
| `admin_list_products_page` | `admin-ui:src/lib/adminClient.ts:897` | GET /admin/products | GET /api/v1/admin/products (`src/routes/admin.routes.ts:407`) | MAPPED |
| `admin_list_vendor_directory_page` | `admin-ui:src/lib/adminClient.ts:927` | GET /admin/sellers | GET /api/v1/admin/sellers (`src/routes/admin.routes.ts:1128`) | MAPPED |
| `admin_list_vendor_pickups` | `admin-ui:src/lib/adminClient.ts:989` | GET /admin/vendor-pickups | GET /api/v1/admin/vendor-pickups (`src/routes/admin.routes.ts:1225`) | MAPPED |
| `admin_list_vendor_settlement_balances` | `admin-ui:src/lib/adminClient.ts:1181` | GET /admin/settlements/balances | GET /api/v1/admin/settlements/balances (`src/routes/admin.routes.ts:2315`) | MAPPED |
| `admin_list_vendor_settlement_candidates` | `admin-ui:src/lib/adminClient.ts:1184` | GET /admin/settlements/candidates | GET /api/v1/admin/settlements/candidates (`src/routes/admin.routes.ts:2335`) | MAPPED |
| `admin_mark_vendor_picked_up` | `admin-ui:src/lib/adminClient.ts:998` | POST /admin/vendor-pickups/:arg/collected | POST /api/v1/admin/vendor-pickups/:id/collected (`src/routes/admin.routes.ts:1237`) | MAPPED |
| `admin_moderate_product` | `admin-ui:src/lib/adminClient.ts:961` | PATCH /admin/products/:arg/moderation | PATCH /api/v1/admin/products/:id/moderation (`src/routes/admin.routes.ts:498`) | MAPPED |
| `admin_push_customer_summary` | `admin-ui:src/lib/adminClient.ts:952` | GET /admin/customers | GET /api/v1/admin/customers (`src/routes/admin.routes.ts:1933`) | MAPPED |
| `admin_reconcile_driver_cash` | `admin-ui:src/lib/adminClient.ts:1263` | - | - | DEAD / no backend call |
| `admin_reconcile_manual_order_driver_cash` | `admin-ui:src/lib/adminClient.ts:1264` | POST /admin/drivers/cash/reconcile | POST /api/v1/admin/drivers/cash/reconcile (`src/routes/admin.routes.ts:1893`) | MAPPED |
| `admin_record_case_refund` | `admin-ui:src/lib/adminClient.ts:1194` | - | - | DEAD / no backend call |
| `admin_review_driver_application` | `admin-ui:src/lib/adminClient.ts:1248` | PATCH /admin/drivers/applications/:arg/review | PATCH /api/v1/admin/drivers/applications/:id/review (`src/routes/admin.routes.ts:1839`) | MAPPED |
| `admin_review_product_deletion` | `admin-ui:src/lib/adminClient.ts:973` | PATCH /admin/product-deletion-requests/:arg/review | PATCH /api/v1/admin/product-deletion-requests/:id/review (`src/routes/admin.routes.ts:702`) | MAPPED |
| `admin_review_seller` | `admin-ui:src/lib/adminClient.ts:1169` | PATCH /admin/sellers/:arg/review | PATCH /api/v1/admin/sellers/:id/review (`src/routes/admin.routes.ts:1152`) | MAPPED |
| `admin_save_manual_order` | `admin-ui:src/lib/adminClient.ts:1332` | PATCH /admin/manual-orders/:arg ; POST /admin/manual-orders | PATCH /api/v1/admin/manual-orders/:id (`src/routes/admin.routes.ts:1701`) ; POST /api/v1/admin/manual-orders (`src/routes/admin.routes.ts:1697`) | MAPPED, MAPPED |
| `admin_set_customer_driver_access` | `admin-ui:src/lib/adminClient.ts:1245` | PATCH /admin/drivers/customers/:arg/access | PATCH /api/v1/admin/drivers/customers/:id/access (`src/routes/admin.routes.ts:1811`) | MAPPED |
| `admin_set_customer_review_status` | `admin-ui:src/lib/adminClient.ts:1147` | PATCH /admin/reviews/:arg/status | PATCH /api/v1/admin/reviews/:id/status (`src/routes/admin.routes.ts:1113`) | MAPPED |
| `admin_set_refund_method` | `admin-ui:src/lib/adminClient.ts:1210` | PATCH /admin/refunds/:arg/method | PATCH /api/v1/admin/refunds/:id/method (`src/routes/admin.routes.ts:2304`) | MAPPED |
| `admin_set_vendor_commission` | `admin-ui:src/lib/adminClient.ts:1156` | PATCH /admin/sellers/:arg/commission | PATCH /api/v1/admin/sellers/:id/commission (`src/routes/admin.routes.ts:1189`) | MAPPED |
| `admin_set_vendor_lock` | `admin-ui:src/lib/adminClient.ts:1150` | PATCH /admin/sellers/:arg/lock | PATCH /api/v1/admin/sellers/:id/lock (`src/routes/admin.routes.ts:1175`) | MAPPED |
| `admin_set_vendor_product_publishing_permission` | `admin-ui:src/lib/adminClient.ts:1166` | PATCH /admin/sellers/:arg/publishing | PATCH /api/v1/admin/sellers/:id/publishing (`src/routes/admin.routes.ts:1201`) | MAPPED |
| `admin_unread_notification_count` | `admin-ui:src/lib/adminClient.ts:1189` | GET /admin/notifications | GET /api/v1/admin/notifications (`src/routes/admin.routes.ts:2008`) | MAPPED |
| `admin_update_commission_settings` | `admin-ui:src/lib/adminClient.ts:1052` | PATCH /admin/store-settings/commission | PATCH /api/v1/admin/store-settings/commission (`src/routes/admin.routes.ts:2470`) | MAPPED |
| `admin_update_delivery_pricing_settings` | `admin-ui:src/lib/adminClient.ts:1072` | PATCH /admin/store-settings/delivery | PATCH /api/v1/admin/store-settings/delivery (`src/routes/admin.routes.ts:2442`) | MAPPED |
| `admin_update_driver_company_name` | `admin-ui:src/lib/adminClient.ts:1254` | GET /admin/drivers/applications ; PATCH /admin/drivers/applications/:arg/company | GET /api/v1/admin/drivers/applications (`src/routes/admin.routes.ts:1824`) ; PATCH /api/v1/admin/drivers/applications/:id/company (`src/routes/admin.routes.ts:1859`) | MAPPED, MAPPED |
| `admin_update_jtbazar_food_delivery_settings` | `admin-ui:src/lib/adminClient.ts:1090` | PATCH /admin/store-settings/food-area | PATCH /api/v1/admin/store-settings/food-area (`src/routes/admin.routes.ts:2492`) | MAPPED |
| `admin_update_manual_order_item_fulfillment` | `admin-ui:src/lib/adminClient.ts:1314` | PATCH /admin/manual-orders/items/:arg/fulfillment | PATCH /api/v1/admin/manual-orders/items/:id/fulfillment (`src/routes/admin.routes.ts:1624`) | MAPPED |
| `admin_update_refund_status` | `admin-ui:src/lib/adminClient.ts:1203` | PATCH /admin/refunds/:arg/status | PATCH /api/v1/admin/refunds/:id/status (`src/routes/admin.routes.ts:2290`) | MAPPED |
| `admin_update_store_settings` | `admin-ui:src/lib/adminClient.ts:1141` | PATCH /admin/store-settings | PATCH /api/v1/admin/store-settings (`src/routes/admin.routes.ts:2413`) | MAPPED |
| `current_user_is_admin` | `admin-ui:src/lib/adminClient.ts:1357` | - | - | DEAD / no backend call |

## D6 - Admin dashboard RPC calls (65 unique names)

Every `.rpc()` call site found under `admin-ui:src` is listed against the adapter switch above. `[VERIFIED-BY-RUNNING]`

| Legacy RPC | First call site | Call count | Adapter case |
|---|---|---:|---|
| `admin_account_suspensions` | `admin-ui:src/services/admin/adminService.ts:748` | 1 | present |
| `admin_adjust_inventory` | `admin-ui:src/services/admin/adminService.ts:656` | 3 | present |
| `admin_adjust_inventory_batch` | `admin-ui:src/services/admin/adminService.ts:679` | 1 | present |
| `admin_assign_driver_to_delivery_batch` | `admin-ui:src/pages/AdminPages.tsx:1662` | 2 | present |
| `admin_assign_driver_to_manual_order` | `admin-ui:src/components/manual-orders/ManualOrderFulfillment.tsx:206` | 1 | present |
| `admin_cancel_order_item` | `admin-ui:src/pages/AdminPages.tsx:1399` | 1 | present |
| `admin_confirm_customer_order` | `admin-ui:src/services/admin/adminService.ts:589` | 2 | present |
| `admin_confirm_orders_with_delivery_batch` | `admin-ui:src/services/admin/adminService.ts:860` | 1 | present |
| `admin_count_products_page` | `admin-ui:src/services/admin/adminService.ts:164` | 1 | present |
| `admin_count_vendor_directory` | `admin-ui:src/services/admin/adminService.ts:154` | 1 | present |
| `admin_create_combined_driver_batch` | `admin-ui:src/pages/AdminPages.tsx:1734` | 1 | present |
| `admin_create_followup_delivery_batch` | `admin-ui:src/services/admin/adminService.ts:886` | 1 | present |
| `admin_create_inventory_with_note` | `admin-ui:src/services/admin/adminService.ts:711` | 1 | present |
| `admin_create_vendor_settlement` | `admin-ui:src/services/admin/adminService.ts:1457` | 1 | present |
| `admin_customer_summary` | `admin-ui:src/services/admin/adminService.ts:736` | 1 | present |
| `admin_dashboard_summary` | `admin-ui:src/services/admin/adminService.ts:118` | 1 | present |
| `admin_decide_marketplace_case` | `admin-ui:src/services/admin/adminService.ts:1014` | 1 | present |
| `admin_delete_manual_order` | `admin-ui:src/pages/AdminPages.tsx:3843` | 1 | present |
| `admin_delete_product` | `admin-ui:src/services/admin/adminService.ts:327` | 1 | present |
| `admin_find_customer_delivery_orders` | `admin-ui:src/services/admin/adminService.ts:843` | 1 | present |
| `admin_generate_manual_order_delivery_otp` | `admin-ui:src/components/manual-orders/ManualOrderFulfillment.tsx:178` | 1 | present |
| `admin_get_commission_settings` | `admin-ui:src/services/admin/adminService.ts:806` | 1 | present |
| `admin_get_delivery_pricing_settings` | `admin-ui:src/services/admin/adminService.ts:794` | 1 | present |
| `admin_get_jtbazar_food_delivery_settings` | `admin-ui:src/services/admin/adminService.ts:913` | 1 | present |
| `admin_get_manual_order_delivery_otp` | `admin-ui:src/components/manual-orders/ManualOrderFulfillment.tsx:92` | 1 | present |
| `admin_get_product_by_id` | `admin-ui:src/services/admin/adminService.ts:233` | 4 | present |
| `admin_list_all_manual_order_driver_assignments` | `admin-ui:src/pages/DriverManagement.tsx:49` | 1 | present |
| `admin_list_approved_drivers` | `admin-ui:src/pages/AdminPages.tsx:1581` | 1 | present |
| `admin_list_customer_reviews` | `admin-ui:src/services/admin/adminService.ts:1167` | 1 | present |
| `admin_list_driver_applications` | `admin-ui:src/pages/DriverManagement.tsx:47` | 1 | present |
| `admin_list_driver_assignments_v2` | `admin-ui:src/pages/DriverManagement.tsx:48` | 1 | present |
| `admin_list_driver_cash_reconciliation` | `admin-ui:src/pages/AdminPages.tsx:1320` | 3 | present |
| `admin_list_driver_customers` | `admin-ui:src/pages/DriverManagement.tsx:46` | 1 | present |
| `admin_list_manual_order_driver_assignments_v2` | `admin-ui:src/components/manual-orders/ManualOrderFulfillment.tsx:79` | 1 | present |
| `admin_list_manual_order_driver_cash_reconciliation` | `admin-ui:src/pages/DriverManagement.tsx:51` | 1 | present |
| `admin_list_manual_order_drivers` | `admin-ui:src/components/manual-orders/ManualOrderFulfillment.tsx:78` | 1 | present |
| `admin_list_order_driver_assignments_v2` | `admin-ui:src/pages/AdminPages.tsx:1292` | 1 | present |
| `admin_list_overdue_vendor_pickups` | `admin-ui:src/pages/AdminPages.tsx:1357` | 1 | present |
| `admin_list_product_deletion_requests` | `admin-ui:src/services/admin/adminService.ts:318` | 1 | present |
| `admin_list_products_page` | `admin-ui:src/services/admin/adminService.ts:163` | 1 | present |
| `admin_list_vendor_directory_page` | `admin-ui:src/services/admin/adminService.ts:153` | 1 | present |
| `admin_list_vendor_pickups` | `admin-ui:src/services/admin/adminService.ts:623` | 1 | present |
| `admin_list_vendor_settlement_balances` | `admin-ui:src/services/admin/adminService.ts:1420` | 1 | present |
| `admin_list_vendor_settlement_candidates` | `admin-ui:src/services/admin/adminService.ts:1426` | 1 | present |
| `admin_mark_vendor_picked_up` | `admin-ui:src/services/admin/adminService.ts:631` | 1 | present |
| `admin_moderate_product` | `admin-ui:src/services/admin/adminService.ts:313` | 1 | present |
| `admin_push_customer_summary` | `admin-ui:src/services/admin/adminService.ts:742` | 1 | present |
| `admin_reconcile_driver_cash` | `admin-ui:src/pages/AdminPages.tsx:1536` | 1 | present |
| `admin_record_case_refund` | `admin-ui:src/services/admin/adminService.ts:1433` | 1 | present |
| `admin_review_driver_application` | `admin-ui:src/pages/DriverManagement.tsx:133` | 1 | present |
| `admin_review_product_deletion` | `admin-ui:src/services/admin/adminService.ts:338` | 1 | present |
| `admin_review_seller` | `admin-ui:src/services/admin/adminService.ts:958` | 1 | present |
| `admin_save_manual_order` | `admin-ui:src/pages/AdminPages.tsx:3874` | 1 | present |
| `admin_set_customer_driver_access` | `admin-ui:src/pages/DriverManagement.tsx:119` | 1 | present |
| `admin_set_customer_review_status` | `admin-ui:src/services/admin/adminService.ts:1173` | 1 | present |
| `admin_set_refund_method` | `admin-ui:src/services/admin/adminService.ts:1449` | 1 | present |
| `admin_set_vendor_commission` | `admin-ui:src/services/admin/adminService.ts:1184` | 1 | present |
| `admin_unread_notification_count` | `admin-ui:src/services/admin/adminService.ts:420` | 1 | present |
| `admin_update_commission_settings` | `admin-ui:src/services/admin/adminService.ts:821` | 1 | present |
| `admin_update_delivery_pricing_settings` | `admin-ui:src/services/admin/adminService.ts:800` | 1 | present |
| `admin_update_driver_company_name` | `admin-ui:src/pages/DriverManagement.tsx:149` | 1 | present |
| `admin_update_jtbazar_food_delivery_settings` | `admin-ui:src/services/admin/adminService.ts:919` | 1 | present |
| `admin_update_manual_order_item_fulfillment` | `admin-ui:src/components/manual-orders/ManualOrderFulfillment.tsx:160` | 1 | present |
| `admin_update_refund_status` | `admin-ui:src/services/admin/adminService.ts:1441` | 1 | present |
| `admin_update_store_settings` | `admin-ui:src/services/admin/adminService.ts:784` | 1 | present |

## D7 - Admin `.from()` names with no `TABLE_PATHS` route (8)

These names are not translated as tables by `adminClient.ts`; table-like reads throw at `admin-ui:src/lib/adminClient.ts:380-381`. Storage buckets use the separate adapter at `admin-ui:src/lib/adminClient.ts:819-835`. `[VERIFIED-BY-RUNNING]`

| Table / bucket | First call site | Calls | Result |
|---|---|---:|---|
| `admin_order_notes` | `admin-ui:src/services/admin/adminService.ts:544` | 2 | THROWS / DEAD (`admin-ui:src/lib/adminClient.ts:380-381`) |
| `complaint-evidence` | `admin-ui:src/services/admin/adminService.ts:1002` | 1 | STORAGE ADAPTER: `/admin/file-url` (`admin-ui:src/lib/adminClient.ts:829`) |
| `driver-documents` | `admin-ui:src/pages/DriverManagement.tsx:167` | 1 | STORAGE ADAPTER: `/admin/file-url` (`admin-ui:src/lib/adminClient.ts:829`) |
| `manual_order_items` | `admin-ui:src/components/manual-orders/ManualOrderFulfillment.tsx:77` | 3 | THROWS / DEAD (`admin-ui:src/lib/adminClient.ts:380-381`) |
| `order_items` | `admin-ui:src/pages/AdminPages.tsx:1293` | 8 | THROWS / DEAD (`admin-ui:src/lib/adminClient.ts:380-381`) |
| `product-images` | `admin-ui:src/services/admin/adminService.ts:997` | 3 | STORAGE ADAPTER: `/admin/file-url` (`admin-ui:src/lib/adminClient.ts:829`) |
| `product_images` | `admin-ui:src/services/admin/adminService.ts:176` | 7 | THROWS / DEAD (`admin-ui:src/lib/adminClient.ts:380-381`) |
| `product_variants` | `admin-ui:src/services/admin/adminService.ts:244` | 4 | THROWS / DEAD (`admin-ui:src/lib/adminClient.ts:380-381`) |

## D8 - Concrete payload and response-shape defects

| Client call | Client evidence | Backend contract | Defect | Tag |
|---|---|---|---|---|
| `rpc admin_decide_marketplace_case` | `admin-ui:src/lib/adminClient.ts:1175-1179` sends `{status, decision}` | `backend:src/routes/admin.routes.ts:2132-2134` requires `decision` + `admin_decision` (min 3) | Wrong field name and missing required `admin_decision`; decision route rejects valid legacy payloads | `[READ-ONLY]` |
| `rpc admin_update_refund_status` | `admin-ui:src/lib/adminClient.ts:1203-1208` sends extra `reference`/`note` | `backend:src/routes/admin.routes.ts:2290` accepts only `status` | Extra keys are stripped by validation; legacy note/reference silently lost | `[READ-ONLY]` |
| `rpc admin_record_case_refund` | `admin-ui:src/lib/adminClient.ts:1194-1201` sends `note` from `admin_note`, defaulting to an empty string | `backend:src/routes/admin.routes.ts:2259-2262` requires `note` min 1 | Empty note rejects refund creation | `[READ-ONLY]` |
| `rpc admin_create_vendor_settlement` | `admin-ui:src/lib/adminClient.ts:1216-1223` sends `order_item_ids`/`note` | `backend:src/routes/admin.routes.ts:2369-2373` expects `item_ids`/`admin_note` | Wrong field names; settlement request fails validation | `[READ-ONLY]` |
| `rpc admin_get_manual_order_delivery_otp` | `admin-ui:src/lib/adminClient.ts:1300-1305` expects OTP value | `backend:src/routes/admin.routes.ts:1592-1598` returns only `{status, expires_at}` | Response shape mismatch; admin UI cannot display expected OTP from this call | `[READ-ONLY]` |
| `invoke firebase-push-notifications` | `admin-ui:src/lib/adminClient.ts:1380-1382` sends `{user_id}` | `backend:src/routes/admin.routes.ts:2046-2049` requires `recipient_user_ids`, `title`, `body` | Wrong payload; push test rejects | `[READ-ONLY]` |
| `patch sellers` write | `admin-ui:src/lib/adminClient.ts:553` uses `PATCH /admin/sellers/:id` | No backend route with that method/path (`backend:src/routes/admin.routes.ts` inventory above) | Dead call | `[READ-ONLY]` |
| `post support_tickets` write | `admin-ui:src/lib/adminClient.ts:511` uses `POST /admin/support/tickets` | Backend has only GET/PATCH for `/admin/support/tickets` (`backend:src/routes/admin.routes.ts:2173-2239`) | Dead call | `[READ-ONLY]` |
| `profiles` / batch tables | `admin-ui:src/lib/adminClient.ts:32,52-53` map to `/account/profile` and `/admin/orders` | `/account/profile` returns only current user (`backend:src/routes/account.routes.ts:36-57`); `/admin/orders` is an order list, not batch rows | Wrong response shape | `[READ-ONLY]` |

## D9 - Android REST/table calls (72)

All calls go through `SupabaseClient` configured from `BuildConfig.SUPABASE_URL` with a hard-coded Supabase fallback (`android:app/src/main/java/com/example/data/supabase/SupabaseConfig.kt:12-30`), not the central backend. No central REST rewrite was found. `[READ-ONLY]`

| Caller file:line | Method | Legacy Supabase REST target | Central status |
|---|---|---|---|
| `android:app/src/main/java/com/example/data/supabase/SellerReviewService.kt:12` | GET | `seller_reviews?seller_id=eq.$sellerId&status=eq.approved&select=id,rating,comment,created_at&order=created_at.desc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SellerReviewService.kt:27` | GET | `seller_profiles?id=eq.$sellerId&select=user_id&limit=1` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SellerReviewService.kt:40` | GET | `orders?select=id&order_status=eq.delivered&$orderFilter&order=created_at.desc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SellerReviewService.kt:49` | GET | `order_items?select=order_id&seller_id=eq.$sellerId&order_id=in.($orderIdFilter)&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SellerReviewService.kt:58` | GET | `seller_reviews?select=order_id&seller_id=eq.$sellerId&buyer_id=eq.:arg&order_id=in.($eligibleFilter)&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SellerReviewService.kt:74` | POST | `seller_reviews` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:45` | GET | `product_videos?select=id,product_id,video_url,duration_seconds,created_at&is_active=eq.true&order=created_at.desc&limit=:arg` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:114` | GET | `products?${params.joinToString(` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:204` | GET | `product_images?select=product_id,image_url,storage_path,is_primary,sort_order&product_id=in.($idFilter)&order=sort_order.asc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:209` | GET | `product_variants?select=id,product_id,option_label,option_value,sku,price_override,image_url,attributes,is_active,sort_order&product_id=in.($idFilter)&is_active=eq.true&order=sort_order.asc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:471` | GET | `store_settings?id=eq.default&select=store_name,support_email,support_phone,support_whatsapp,delivery_fee,free_delivery_enabled,additional_delivery_fee,cod_enabled,return_window_days&limit=1` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:502` | GET | `delivery_pricing_settings?select=*&limit=1` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:588` | GET | `homepage_heroes?select=id,title,subtitle,cta_text,cta_destination,image_url,mobile_image_url,image_alt_text,display_order,start_date,end_date&status=eq.published&order=display_order.asc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:693` | GET | `promotions?select=*&status=eq.approved&order=priority.desc,created_at.desc&limit=30$positionFilter` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:712` | GET | `promotions?select=*&seller_id=eq.$encodedSellerId&is_platform_wide=eq.false&status=eq.approved&order=priority.desc,created_at.desc&limit=30` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:742` | GET | `categories?select=id,name,slug,description,image_url,sort_order,is_coming_soon,parent_id,is_food_category&is_active=eq.true&order=sort_order.asc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:778` | GET | `cart_items?user_id=eq.$userId&select=*,product:products(*)` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:791` | PATCH | `cart_items?id=eq.$id&user_id=eq.$userId` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:799` | POST | `cart_items` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:810` | PATCH | `cart_items?id=eq.$cartItemId` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:814` | DELETE | `cart_items?id=eq.$cartItemId` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:818` | DELETE | `cart_items?user_id=eq.$userId` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:826` | GET | `wishlist_items?user_id=eq.$userId&select=*,product:products(*)` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:831` | GET | `wishlist_items?user_id=eq.$userId&product_id=eq.$productId&select=id` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:839` | POST | `wishlist_items` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:847` | DELETE | `wishlist_items?user_id=eq.$userId&product_id=eq.$productId` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:882` | GET | `customer_addresses?user_id=eq.$userId&select=*&order=is_default.desc,created_at.desc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:949` | PATCH | `customer_addresses?id=eq.:arg&user_id=eq.:arg` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:951` | POST | `customer_addresses` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:966` | PATCH | `customer_addresses?user_id=eq.:arg&id=neq.:arg&is_default=eq.true` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:981` | DELETE | `customer_addresses?id=eq.$addressId&user_id=eq.$userId` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:989` | GET | `orders?customer_id=eq.$userId&select=*&order=created_at.desc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:992` | GET | `order_items?order_id=eq.$orderId&select=*&order=created_at.asc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1069` | GET | `product_reviews?product_id=eq.$productId&status=eq.approved&select=*&order=created_at.desc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1108` | POST | `product_reviews` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1184` | POST | `marketplace_cases` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1196` | GET | `marketplace_cases?select=id,order_id,order_item_id,seller_id,case_type,reason,status,evidence_path,seller_response,admin_decision,created_at&order=created_at.desc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1205` | GET | `orders?select=id,order_number&id=in.(${orderIds.joinToString(` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1218` | GET | `order_items?select=id,product_id,product_name_snapshot,sku_snapshot,variant_snapshot&id=in.(${itemIds.joinToString(` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1252` | GET | `customer_support_tickets?select=id,user_id,requester_name,requester_email,subject,message,status,admin_response,created_at,updated_at&order=updated_at.desc&limit=30` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1281` | POST | `customer_support_tickets` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1294` | GET | `customer_support_messages?select=id,ticket_id,sender_id,sender_role,message,created_at&ticket_id=eq.$cleanId&order=created_at.asc&limit=500` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1320` | POST | `customer_support_messages` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1384` | GET | `notifications?user_id=eq.$userId&select=*&order=created_at.desc` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1420` | PATCH | `notifications?id=eq.$notificationId` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1434` | PATCH | `notifications?user_id=eq.$userId&read_at=is.null` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1461` | GET | `seller_reviews?status=eq.approved&select=seller_id,rating&limit=1000` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseAuthService.kt:1384` | GET | `profiles?id=eq.$userId&select=id,full_name,phone,avatar_url` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/SupabaseAuthService.kt:1432` | PATCH | `profiles?id=eq.:arg` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:184` | GET | `seller_profiles?user_id=eq.:arg&select=id,status,shop_name,slug,description,phone,current_address,complete_address,contact_email,vendor_type,business_type,allow_product_publishing_without_review,owner_full_name,cnic_num?` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:218` | POST | `seller_profiles` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:235` | GET | `product_images?product_id=eq.$productId&select=image_url,storage_path&order=sort_order.asc&limit=8` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:332` | GET | `orders?id=in.($inFilter)&select=id,order_status,confirmation_status,updated_at,delivered_at` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:340` | GET | `vendor_order_pickups?order_id=in.($inFilter)&select=order_id,status,ready_at,picked_up_at,vendor_note,updated_at` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:348` | GET | `order_items?order_id=in.($inFilter)&select=id,order_id,vendor_fulfillment_status,vendor_note,vendor_updated_at,tracking_number,tracking_url` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:473` | GET | `product_images?product_id=eq.$productId&select=sort_order&order=sort_order.desc&limit=1` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:481` | POST | `product_images` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:490` | PATCH | `seller_profiles?user_id=eq.:arg` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:508` | GET | `product_variants?product_id=eq.$productId&select=id,product_id,option_label,option_value,sku,price_override,image_url,attributes,is_active,sort_order&order=sort_order.asc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:545` | GET | `product_deletion_requests?select=id,product_id,status,reason,created_at&order=created_at.desc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:548` | GET | `inventory_movements?select=id,product_id,variant_id,quantity_delta,movement_type,note,created_at,products!inner(name),product_variants(option_label,option_value)&order=created_at.desc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:551` | GET | `marketplace_cases?select=id,order_id,order_item_id,case_type,status,reason,evidence_path,seller_response,admin_decision,created_at,updated_at&order=created_at.desc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:556` | PATCH | `marketplace_cases?id=eq.$caseId` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:560` | GET | `support_tickets?select=id,subject,message,status,admin_response,created_at,updated_at&order=created_at.desc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:563` | GET | `support_ticket_messages?ticket_id=eq.$ticketId&select=*&order=created_at.asc&limit=500` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:570` | POST | `support_ticket_messages` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:579` | POST | `support_tickets` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:583` | GET | `product_inventory?select=id,product_id,variant_id,quantity,low_stock_threshold,products!inner(name),product_variants(option_label,option_value)&order=updated_at.desc&limit=200` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:698` | GET | `categories?select=id,name,slug,parent_id,is_food_category&is_active=eq.true&order=sort_order.asc&limit=500` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:1104` | GET | `promotions?select=*&seller_id=eq.$encodedSellerId&is_platform_wide=eq.false&order=created_at.desc&limit=100` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:1142` | POST | `promotions` | LEGACY SUPABASE REST / NOT CENTRAL |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:1190` | PATCH | `promotions?id=eq.$encodedId&seller_id=eq.$encodedSellerId&is_platform_wide=eq.false` | LEGACY SUPABASE REST / NOT CENTRAL |

## D10 - Android RPC calls (29)

These are legacy Supabase RPCs; the central backend exposes no `/rpc` endpoint and no equivalent router mount was found. `[READ-ONLY]`

| Caller file:line | RPC | Central status |
|---|---|---|
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:214` | `get_public_inventory` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:217` | `get_public_availability` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:530` | `get_delivery_fee_quote` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1048` | `place_order` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1061` | `cancel_customer_order` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1334` | `list_active_product_campaigns` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1458` | `list_public_shops` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/SupabaseApiService.kt:1550` | `get_public_shop_schedule` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:197` | `current_user_is_vendor` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:225` | `vendor_list_products` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:251` | `vendor_order_items_page` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:272` | `vendor_order_items_page` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:417` | `vendor_mark_order_ready` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:440` | `vendor_set_product_visibility` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:443` | `vendor_set_product_inventory` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:495` | `seller_resubmit_application` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:504` | `vendor_save_product_variants` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:536` | `vendor_set_daily_availability` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:541` | `vendor_request_product_deletion` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:589` | `vendor_set_product_inventory` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:615` | `vendor_set_product_inventory_bulk` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:640` | `vendor_update_food_product_details` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:646` | `vendor_set_food_product_details` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:663` | `vendor_list_products` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:666` | `vendor_update_product` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:682` | `vendor_list_products` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:693` | `vendor_update_product` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:708` | `vendor_get_commission_preview` | NO CENTRAL RPC ENDPOINT |
| `android:app/src/main/java/com/example/data/supabase/VendorService.kt:742` | `vendor_create_product` | NO CENTRAL RPC ENDPOINT |

## D11 - Stage D risk summary

1. **Admin adapter is only partially translated.** 71 RPC cases and 38 table paths cover most admin traffic (38 table paths map), but 0 adapter RPC calls are still MISSING, 19 RPC cases have no backend call, 8 `.from()` names have no table route, and several payload/response contracts are wrong (D4-D8). `[READ-ONLY]`
2. **Website and vendor dashboards are largely mapped.** 1 website and 1 vendor calls have no method/path signature match, but signature matching does not prove payload or response correctness. `[VERIFIED-BY-RUNNING]`
3. **Android is entirely unmigrated.** 72 REST/table calls and 29 RPC calls still target Supabase directly (D9-D10). `[READ-ONLY]`
4. **Route inventory is complete but unverified at runtime.** 266 registrations were parsed from source; no live HTTP probe was sent because production reachability/auth state is outside audit-safe scope. `[NOT-VERIFIED]`

