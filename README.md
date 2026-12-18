# Dashve

Dashve — built for Landstar BCOs. Independent multi-tenant TMS for owner-operators and BCOs.

## Frontend

Next.js App Router shell with a responsive dashboard layout (sidebar, header, theme customizer, light/dark/system mode) and Dashve navigation.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Route                   | Purpose                                                |
| ----------------------- | ------------------------------------------------------ |
| `/`                     | Dashboard overview (placeholder KPIs, no live figures) |
| `/loads`                | Saved loads and rate-confirmation import               |
| `/loads/import`         | Upload a rate confirmation and compare extracted text  |
| `/fuel`                 | Fuel & IFTA                                            |
| `/maintenance`          | Maintenance & Compliance                               |
| `/settlements`          | Settlements                                            |
| `/settings`             | Account & Team Settings                                |
| `/admin`                | Platform super admin shell                             |
| `/onboarding`           | Signed-in users with no active tenant                  |
| `/bco-driver-test`      | Role view for BCO tenant owners and drivers            |
| `/auth/login`           | Email and password sign-in                             |
| `/auth/signup`          | Account creation                                       |
| `/auth/forgot-password` | Password reset email                                   |
| `/auth/reset-password`  | Choose a new password                                  |
| `/setup`                | Notice when Supabase env vars are missing              |

Sign-in uses Supabase Auth. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Do not commit `.env.local` or real keys. Preview builds without those variables show a setup notice instead of failing.

Locales: English, Portuguese, and Spanish.

## Dev and staging test accounts

`scripts/seed-test-accounts.mjs` creates Demo BCO Logistics, a BCO tenant owner, a driver on that tenant, and a platform super admin. It refuses to run when `NODE_ENV` is `production`.

```bash
NODE_ENV=development npm run seed:test-accounts
```

Set `SUPABASE_SERVICE_ROLE_KEY` in the environment. Set `SEED_TEST_PASSWORD` to choose the shared password. When it is unset, the script generates one and prints it for newly created users.

## Database

Supabase migrations live in `supabase/migrations/`. Apply them to a dev or staging project. This repo does not deploy them to production.

`20261218060000_create_loads_and_documents.sql` adds tenant-scoped `loads` and `load_documents` with forced RLS, plus a private `load-documents` storage bucket. Money is stored in integer cents. PDF links are signed for 120 seconds.

## Tests

```bash
npm test
```
