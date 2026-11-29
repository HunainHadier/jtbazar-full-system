# JT Bazar — Full System

Monorepo containing all JT Bazar applications.

## Projects

| Folder | Description |
| --- | --- |
| `jtbazar-central-backend` | Central Express/TypeScript API (Prisma, auth, orders, catalog, notifications) |
| `front-ecommerce` | Customer-facing web storefront (React + Vite) |
| `jt-vendor-dashboard` | Vendor dashboard (React + Vite) |
| `admin-dashboard-ecommers/ecommers-admin-dashboard` | Admin dashboard (React + Vite) |
| `jtbazar-ecommer-mobile-app` | Android mobile app |
| `*.md` | Database / migration / campaign reference docs |

## Setup

Each project has its own `package.json` and `.env.example`. Copy the example env file to `.env` and fill in local values, then install dependencies and run the dev script in that folder.

> `.env` files are intentionally ignored — never commit real credentials.
