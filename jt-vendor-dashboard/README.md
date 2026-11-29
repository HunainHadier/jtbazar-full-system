# JTBazar Vendor Center

A standalone dashboard for approved JTBazar marketplace sellers. Every screen reads from the shared Supabase project through existing RLS-protected tables and role-checked RPCs; no local demo data is used.

## Run locally

```bash
pnpm install
pnpm dev
```

Open **http://localhost:3002**.

Production check:

```bash
pnpm typecheck
pnpm build
pnpm preview
```

## Routes

| Route | What it covers |
| --- | --- |
| `/vendor-login` | Existing customer email + password followed by six-digit email OTP, or Continue with Google for an existing Google-linked account |
| `/auth/callback` | PKCE Google OAuth callback on the Vendor Center origin |
| `/` | Overview of live seller data |
| `/orders` | Searchable, status-filtered live orders, 12 per page (the RPC caps pages at 15) |
| `/products` | Product listings, creation/editing, images, variants and submission flow (`/menu` redirects here) |
| `/promotions` | Seller promotions |
| `/reviews` | Shop and product reviews |
| `/inventory` | Stock records, adjustments and movement history |
| `/guide` | Vendor guide |
| `/support` | Support tickets and messages |
| `/settings` | Shop identity, contact phone, private address/location and map visibility, shop image and read-only verification documents |

All dashboard routes require an approved, unlocked seller profile. When an account has a verified authenticator (TOTP) factor, Vendor Center challenges it before rendering protected data. Shop status is read-only here: JTBazar Admin and delivery scheduling manage it, and vendors should contact support with questions.

## Marketplace integration

- Uses the centralized JTBazar REST API at `/api/v1` through the shared browser API client; authorization and seller checks are enforced server-side.
- Existing customer accounts only. Email/password users verify their password and then enter a six-digit email OTP; Google-linked accounts use Continue with Google. No separate vendor registration is created.
- Google OAuth completes through the backend's short-lived bridge cookie; authorization codes and provider errors are never left in the address bar.
- All vendor data and uploads go through backend-authorized REST endpoints and local backend storage. No schema migrations or database DDL are included.
- Configure `VITE_API_BASE_URL=http://localhost:4000/api/v1` for local development; see `.env.example`.
- Never put database credentials or server secrets in this frontend.

Seller applications remain on the customer website; Vendor Center does not provide a second registration form. See [website vendor parity notes](docs/WEBSITE_VENDOR_PARITY.md) for the safety boundary and remaining work.

## Live data loading

- Notifications refresh through a visibility-aware `300_000` ms poll with a debounced focus/visibility catch-up.
- Order and stock alerts run on load and when the tab becomes visible, and skip work while the document is hidden.
- Order pagination uses one client page size that matches the server limit of 12, so page offsets never skip orders.

## Design system

- Forest `#243B2A` · cream `#F7F3E9` · sage `#7D9463` · clay `#C0714F`
- Poppins display headings, Inter body copy
- Shared primitives in `src/components/ui.tsx`
- Responsive from mobile (390px) to wide desktop; sidebar collapses to a drawer
- Command palette with `Ctrl/Cmd + K`

## Notes

- Interactive dashboard state lives in `src/store.tsx`; visible data comes from the shared marketplace backend.
- Shop profile changes are saved through the existing seller RLS policy; customer contact, delivery address and payment fields are not exposed by the vendor order API.
- Account suspension is checked from the existing auth ban and customer notification records. If that check fails, the dashboard shows a status-unverified notice instead of treating the failure as "not suspended".
- This project is a separate frontend; no Android app or Admin dashboard is included in this repository.
