# JTBazar Vendor Center — website parity

## Safety boundary

- Work is isolated on `feature/vendor-dashboard-parity`.
- No Supabase migrations, DDL, table changes, policy changes, RPC changes, or production data edits are part of this branch.
- The frontend uses the existing JTBazar Supabase project with a publishable/anon key only.
- Vendor actions call existing, role-checked RPCs and existing RLS-protected tables. Those actions only take effect when an approved vendor uses the UI.
- Do not deploy or merge to `main` without owner approval.

## Website capabilities available here

- Seller account gate and application/approval state.
- Product listings, moderation status, visibility, category, price and product metadata.
- Product images and variants.
- Inventory quantities, low-stock thresholds and stock adjustment history.
- Vendor order items, fulfilment status, confirmation status and pickup status.
- Customer marketplace cases and seller responses.
- Shop profile, business type, Pakistani contact phone, private address, coordinates and map visibility. Store status is read-only and managed by JTBazar Admin and delivery scheduling.
- Vendor support tickets and messages.
- Commission preview and food-category selling units / daily availability.

## Implementation status

- [x] Isolated work on a feature branch.
- [x] Added Vendor Center Supabase client configuration with a dedicated auth storage key.
- [x] Added existing-customer password verification followed by six-digit email OTP sign-in.
- [x] Added existing Google-linked customer sign-in with email lookup, PKCE OAuth capture and email identity matching.
- [x] Added a vendor-specific authenticator gate: verified TOTP factors are challenged, the session is refreshed, and AAL2 is confirmed before protected routes render.
- [x] Added a 60-second resend cooldown for email OTP and a link to the existing customer password-recovery page.
- [x] Protected Vendor Center routes so only approved, unlocked sellers can see the workspace; pending/rejected accounts see their application status instead.
- [x] Reused the existing customer account suspension notification and auth-ban checks. Lookup errors now surface an unverified-status notice rather than being treated as "not suspended".
- [x] Kept seller registration/application on the customer website; no second vendor registration is introduced.
- [x] Added live product listing, inventory, vendor order and customer case reads.
- [x] Added existing-RPC actions for product visibility, stock changes, and marking orders ready.
- [x] Added product creation, compressed product-image upload, existing submission-finalization RPC flow, variant management and variant image uploads.
- [x] Added product image gallery and optimized multi-image upload using the existing seller INSERT policy; no unsupported image UPDATE/DELETE permission is assumed.
- [x] Added seller product-removal requests through the existing deletion RPC.
- [x] Added order search, website-aligned delivery-status filters and pagination with one client page size that matches the RPC cap, so page offsets never skip orders.
- [x] Added case evidence links through short-lived private storage URLs.
- [x] Added inventory adjustments through the existing history-recording vendor RPC.
- [x] Added category commission preview and food-category selling units / daily availability.
- [x] Added shop profile editing through the existing seller RLS policy, including account email, validated/normalized Pakistani mobile number, location, map visibility and shop image. Shop status remains read-only.
- [x] Added GitHub Actions typecheck/build validation.
- [x] Added existing-RPC product variant management.
- [x] Added support ticket inbox, message thread and ticket creation using existing support tables.
- [x] Added existing-RPC product editing for customer-facing fields, costs, discounts, dimensions, specifications, SEO and food-specific fields.
- [x] Added read-only recent inventory movement history through the existing seller RLS policy.
- [x] Added vendor product packing-slip printing without exposing customer contact or delivery details.
- [x] Notification polling is visibility-aware with a short debounce, and hidden tabs do no alert work.
- [x] Matched website-supported shop settings: map/location visibility, shop image and private business/CNIC document replacement.
- [ ] Add any additional order fields only if an existing website/vendor RPC exposes them; customer delivery/contact details remain marketplace-managed.
- [ ] Add earnings and secure settlement details only if an existing vendor-authorized backend surface is verified; the current settlement candidate RPC is admin-only.
- [ ] Add analytics only against verified existing backend surfaces.
- [ ] Validate against a dedicated staging account and run end-to-end regression tests.
- [ ] Obtain owner approval before any production deployment.

## First integration slice

The Vendor Center authenticates existing JTBazar customer identities only. Email/password accounts use password verification followed by email OTP; Google-linked accounts use the backend Google start/consume flow and never create a silent account. Both methods resolve the same auth user ID and then check the existing seller profile through `/vendor/me`. Only an approved and unlocked seller profile renders the Vendor Center workspace; accounts with a verified TOTP factor must also complete an authenticator challenge. Seller application and approval remain on the customer website. Vendor reads and writes use the centralized REST API under `/api/v1/vendor`, with authorization, ownership checks and server-derived pricing enforced by the backend.

## Required environment

- `VITE_API_BASE_URL=http://localhost:4000/api/v1`

Never add database credentials or server secrets to this frontend.

For Google OAuth deployment, register the final Vendor Center callback URL with the identity provider and allow the production origin in the backend CORS/redirect configuration when the owner approves domain setup. This is a configuration step, not a database migration; it has not been changed here.

The customer website repository and production deployment have not been modified.
