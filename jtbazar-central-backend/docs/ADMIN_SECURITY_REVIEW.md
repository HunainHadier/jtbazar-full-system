# Admin Dashboard Security Review

**Phase:** Admin Dashboard central-backend migration  
**Date:** 2026-11-29  
**Scope:** read-only audit findings plus planned/implemented controls. This is a development review, not a production penetration test.

---

## 1. Executive summary

The audited Admin Dashboard had **no central authorization boundary**. It relied on a browser-side `Guard` (`AuthContext.tsx:216-243`, `AdminPages.tsx:171-185`) and Supabase RLS / `SECURITY DEFINER` RPCs / Edge Functions. The UI gate checked admin role, password verification, email OTP and AAL2, but data access was split across `adminService`, direct `from()` calls, direct `rpc()` calls, realtime channels and storage calls. Several sensitive admin functions were role-only without AAL2/TOTP in their own bodies.

The central backend now introduces a single `/api/v1/admin` boundary:

- `requireAuth` verifies signed access token, session, issuer/audience and token use.
- `requireAdmin` requires the `ADMIN` role, an active account and `aal2`.
- Every admin write is validated with Zod and writes an `AuditLog` record.
- Protected owner accounts use the existing `assertNotProtected` guard.
- Financial, suspension, document, evidence, OTP and settings actions are admin-only and audited.
- Email/push go through the existing `NotificationOutbox`; no email is sent directly from the browser.
- Storage is local-filesystem only; R2 remains disabled.

---

## 2. Threats and controls

| Risk | Audit evidence | Control in this phase |
|---|---|---|
| Browser-only authorization | UI `Guard` only; no `/admin` mount in `src/routes/index.ts` | All admin routes behind `requireAdmin`; client guard retained only for UX |
| Privilege escalation via role hiding | No per-section RBAC in UI; all admins saw all nav items | Server re-checks `ADMIN` role on every request; no role/permission accepted from request body |
| Session downgrade | Some Supabase RPCs had role-only checks without AAL2/TOTP | `requireAdmin` enforces `aal2`; MFA state preserved through existing auth endpoints |
| Protected owner suspension | UI used hardcoded owner UUID (`AdminPages.tsx:2600,2653`) | Server uses canonical `PROTECTED_USER_IDS` via `assertNotProtected` |
| IDOR across sellers/customers/orders | Direct table/RPC access from components | Admin endpoints query by server-validated IDs; no ownership entrusted to client |
| Direct writes bypassing validation | `products`, `categories`, `store_settings`, `notifications`, support tables, settlement tables written from browser | Zod schemas and server-side relationship checks on every write |
| Sensitive financial mutation | Settlement function role-only without AAL2 (`SUP/schema.sql:6000`) | Admin-only audited refund/settlement endpoints with amount and relationship validation |
| OTP exposure | Manual-order fulfillment displayed OTP | OTP generated/read only by admin endpoint; never logged; delivery OTP guarded by assignment/pickup rules |
| Private document/evidence leakage | Signed URLs from browser with wildcard CORS Edge Functions | Short-lived JWT signed URLs issued only by admin endpoint with audited access; local private buckets |
| Internal DB error leakage | Existing centralized error handler | `ApiError` envelope only; no stack trace, SQL, secrets, hashes or OTPs in responses/logs |
| PII overexposure | Customer phone/email/address in order/admin screens | Responses limited to fields used by existing screens; no password hash, token, OTP secret or raw DB errors |
| Realtime spoofing/staleness | Supabase channels and polling | REST refresh with bounded pagination; no client-supplied trust for state transitions |

---

## 3. Endpoint authorization matrix

| Area | Admin-only | Extra control |
|---|---|---|
| Dashboard/finance/reports | Yes | Aggregates computed server-side; bounded export |
| Products/categories/variants/images/inventory | Yes | Product/category relationship validation; audited moderation/delete |
| Heroes/promotions/campaigns/reviews | Yes | Vendor promotions can only be reviewed, not re-owned; platform-wide fields admin-only |
| Sellers | Yes | Suspension calls `assertNotProtected`; private document access audited |
| Orders/manual orders/delivery batches | Yes | State machine checks; OTP never logged; driver cash reconciliation audited |
| Drivers | Yes | Private document/proof URLs; application review and cash actions audited |
| Customers | Yes | PII minimization; protected owner guard; no impersonation |
| Cases/support | Yes | Evidence URL audited; outbox used for email; closed-ticket rules preserved |
| Notifications/push | Yes | Outbox only; no direct provider credentials in browser |
| Refunds/settlements | Yes | Amount/eligibility validation; audit `REFUND`/`SETTLEMENT` |
| Store settings | Yes | Allow-listed keys; public `catalog/store-settings` unchanged |
| Audit log | Yes | Paginated, filtered, immutable read model; no update/delete route |

---

## 4. Preserved security rules

- Password + email OTP + AAL2/MFA progression remains the entry path; no separate Admin identity system.
- Google-only accounts cannot password-login or silently register.
- `"JTBazar authenticator verification is required."` remains the MFA error where MFA verification is required.
- `"The JTBazar owner account is permanently protected and cannot be suspended."` is enforced server-side.
- Vendor product must be collected before customer delivery scheduling; admin pickup flow does not bypass it.
- `"This checkout endpoint is reserved for the website."` remains unchanged.
- Return/refund cases still require delivered item + evidence.
- Delivery OTP availability still requires an assigned driver who picked up the parcel.
- No stack traces, secrets, password hashes, OTPs or internal database details are returned.

---

## 5. Known residual risks

1. **Combined E2E testing is still required.** Builds and contract tests do not prove production behavior across all three frontends plus future Mobile.
2. **No live SMTP/Google OAuth verification.** `EMAIL_DELIVERY_ENABLED=false`; real inbox/callback tests remain blocked.
3. **Manual-order legacy fields.** The 48-table schema maps manual orders to `Order(source=MANUAL)`; if any unrepresented legacy field is discovered during real-data restore, it must be documented before cutover.
4. **External map CDN in Admin Settings.** The existing Leaflet/OSM CDN dependency is preserved as UI behavior; it is not a backend authorization risk but may fail offline/CSP.
5. **Admin app has no per-section role model.** All admin sections share `ADMIN` role. Fine-grained operator permissions are not present in the existing system and were not invented.
6. **Realtime replaced by refresh/polling semantics.** No Supabase realtime channel remains; critical workflows must be validated under concurrent admin use.

---

## 6. Implementation verification evidence

- `src/routes/admin.routes.ts` defines 136 Admin route handlers; all are registered after `router.use(requireAdmin)`.
- `src/middleware/admin.ts` composes `requireAuth`, explicit `ADMIN` role check, `requireAal2` and an active `UserStatus` check from the central user table.
- `tests/admin.routes.test.ts` adds 27 contract tests covering unauthenticated/aal1/non-admin/inactive rejections, product/category/hero/promotion/campaign validation, image sorting, seller and customer protected-account guards, return/refund eligibility, delivery OTP availability, driver review side-effects, support outbox enqueueing, evidence and file signing, inventory movements, uploads, pagination and audit writes.
- Sensitive mutations that change money, access, publication, moderation, OTP, documents or settings write `AuditLog` rows; read-only list endpoints do not expose password hashes, OTP hashes, raw SQL or stack traces.
- Local development CORS now includes `http://localhost:3001` for the Admin Vite dev server; production origins were not changed.

## 7. Production/external resource statement

No production repository, production Supabase, live website, DNS, production MySQL, production deployment or paid service was touched. No R2 activation occurred. No commit, push, merge or deploy was performed.
