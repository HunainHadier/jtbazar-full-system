# JTBazar storefront

A responsive React + TypeScript + Vite storefront for JTBazar. The application uses the local centralized JTBazar REST backend for authentication, catalog, shops, stock availability, orders, addresses, wishlists, notifications, returns/complaints and store settings.

This is a real-data application. There is no demo catalog, mock checkout, fabricated order history or sample revenue. Empty tables render honest empty states, and failed API calls render an error instead of falling back to local mock data.

## Run locally

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

The development server binds to port 3000. `pnpm typecheck` runs the TypeScript build check and `pnpm build` creates the production bundle in `dist`. There are currently no separate test or lint scripts.

`.env.local` only needs the local backend base URL:

```dotenv
VITE_API_BASE_URL=http://localhost:4000/api/v1
```

Access and refresh tokens are kept in browser storage by the API client. Never put database credentials, service-role keys or privileged backend secrets in a Vite environment variable.

## What is implemented

- **Catalog:** published, approved products and active categories are read from the backend `/catalog/*` APIs. Product detail pages show real images, variants, prices and availability returned by the same public DTO.
- **Shops:** the public shop directory uses the backend shop metadata API, so approved shops are visible without exposing private seller records.
- **Cart:** the guest cart is stored in `localStorage` as product/variant IDs and quantities. It survives sign-in and is merged into `/customer/cart`. Prices and availability are always recalculated from the live catalog.
- **Checkout:** checkout requires a signed-in backend user. It supports optional GPS or manually entered coordinates and cash on delivery. The browser calls the authenticated `POST /orders` endpoint; the backend derives the buyer from the access token, revalidates product/variant publication, price, stock and delivery fee, locks inventory, and writes the order and line snapshots in one transaction. An idempotency key prevents duplicate submissions.
- **Orders:** buyers can view only their own orders and line items, open return/refund/complaint cases against eligible items, upload evidence, and follow seller/admin responses.
- **Account:** profile display, saved delivery addresses, wishlist, notifications and cases are backed by the authenticated backend APIs. Guest cart items are merged into the account after sign-in.
- **Seller area:** authenticated users can apply to become a seller, resubmit a rejected application, manage an approved shop, submit products for moderation, adjust inventory, fulfil their own order items, and respond to cases. Supplier costs and verification documents remain private.
- **Admin-managed content:** homepage heroes, promotions, categories and store settings (support contacts, delivery fee, COD availability, return window) are managed in the admin dashboard. The storefront reads the live values; the built-in editorial hero is only a visual fallback when no published hero exists.
- **Localisation:** English and Urdu, with RTL support and a locally stored locale preference.

## Main routes

`/`, `/discover`, `/budget`, `/shop`, `/categories`, `/categories/:slug`, `/products/:slug`, `/shops/:slug`, `/search`, `/wishlist`, `/cart`, `/checkout`, `/order-confirmation/:orderNumber`, `/account`, `/vendor/apply`, `/vendor`, `/login`, `/register`, `/forgot-password`, `/verify-email`, `/verify-otp`, `/reset-password`, `/logout`, `/about`, `/contact`, `/faq`, `/privacy`, `/shipping`, `/returns` and a custom 404.

## Backend setup

The canonical schema and migrations for this phase live in `../jtbazar-central-backend/prisma`. Start the local backend on port 4000 before running the storefront. The `supabase/` directory in this repository is retained only as an archived historical reference; runtime code, build scripts and environment variables no longer call it.

## Deployment

Deploy the Vite bundle only after the central backend is configured for the target environment. Build with `pnpm build` and publish `dist`; `vercel.json` contains the SPA rewrite. Configure `VITE_API_BASE_URL` in the hosting project. No production database, storage bucket or external auth project is part of this local phase.
