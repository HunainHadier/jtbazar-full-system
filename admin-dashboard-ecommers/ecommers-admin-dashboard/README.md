# Meridion Admin Dashboard

Meridion Admin is an independently deployable React + TypeScript + Vite dashboard for the Meridion Marketplace. It talks to the central REST API and never creates a second backend or database.

Every screen reads live API data. Empty collections are shown as empty; the dashboard does not create sample products, orders, customers or revenue.

## Project structure

```text
ecommers-admin-dashboard/
├── public/images/              # Brand/static image assets
├── src/
│   ├── app/                    # App root, providers, and router
│   ├── contexts/               # Auth and toast state
│   ├── lib/                    # REST client, auth session and compatibility adapter
│   ├── pages/                  # Login and dashboard page modules
│   ├── services/               # Admin data service
│   ├── types/                  # Database contracts
│   ├── admin.css               # Meridion admin design system
│   └── main.tsx                # Vite entrypoint
├── .env.example
├── vercel.json                 # SPA route fallback
└── README.md
```

## Local development

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

The development server binds to port 3001. Point it at the central REST API:

```dotenv
VITE_API_BASE_URL=http://localhost:4000/api/v1
```

Access and refresh tokens are stored in browser local storage under `jtbazar_access_token` and `jtbazar_refresh_token`. Requests include credentials, retry once after a refresh on 401, and never send secrets in the URL.

## Access

Sign in with an existing admin account. The password check, email OTP and authenticator MFA are all verified by the central API. Server-side role, AAL and account-status claims are authoritative; client gates only control which step of the sign-in flow is shown.

## Dashboard sections

- **Overview** — live counts and revenue from the central admin overview endpoint.
- **Heroes and promotions** — create, edit, publish and delete homepage content.
- **Products** — search the catalog, edit details, upload images, manage variants, publish/unpublish and moderate.
- **Categories** — create and edit catalog categories.
- **Orders** — view order details, delivery location, line items and vendor fulfilment state; group a customer's active orders into one delivery batch without merging order records.
- **Inventory** — view stock records and adjust quantities with an audit reason.
- **Sellers** — review applications, inspect verification documents through short-lived signed URLs, approve/reject/suspend shops.
- **Cases** — review buyer/vendor returns and complaints and record marketplace decisions.
- **Customers** — customer email, phone, order count and lifetime value from the central customer list.
- **Store settings** — store name, support email/phone/WhatsApp, delivery fees, COD availability and return window.
- **Audit log** — administrative actions recorded by the central API.

## Verification

```bash
pnpm typecheck
pnpm build
```

There are currently no separate test or lint scripts.
