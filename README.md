# Dashve

Independent multi-tenant TMS built for owner-operators and BCOs.

## Frontend

Next.js App Router shell with a responsive dashboard layout (sidebar, header, theme customizer, light/dark/system mode) and Dashve navigation.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Route | Purpose |
| --- | --- |
| `/` | Dashboard overview (placeholder KPIs, no live figures) |
| `/loads` | Loads |
| `/fuel` | Fuel & IFTA |
| `/maintenance` | Maintenance & Compliance |
| `/settlements` | Settlements |
| `/settings` | Account & Team Settings |
| `/auth/login` | Sign-in screen |
| `/auth/signup` | Sign-up screen |
| `/auth/forgot-password` | Password recovery screen |

Auth screens keep the cover layout as visual placeholders. Submit does not create a session.

Locales: English, Portuguese, and Spanish.

## Database

Supabase migrations live in `supabase/migrations/`.
