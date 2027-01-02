# Setup checklist reminders

In-app **banner**, **bell** notifications, and optional **email** nudges for pending `setup_checklist` rows after a tenant exists.

## Cron (dev)

```bash
curl -sS -H "Authorization: Bearer $CRON_SECRET" \
  "https://dev.tevu.app/api/cron/setup-reminders"
```

Schedule suggestion: once per day (same job drives the bell and emails).

## Email flag

Email sends are **off by default**. Enable only after Mailgun is approved:

- `SETUP_EMAIL_REMINDERS_ENABLED=true`
- `MAILGUN_API_KEY`, `MAILGUN_DOMAIN`, `MAILGUN_FROM`

When disabled or Mailgun is unset, the sender logs `[email] would send` and still writes `setup_reminder_log` rows for idempotency.

Cadence: **day 1, 3, 7**, then **weekly** (days 14, 21, 28), max **6** emails, until the checklist is complete or the user unsubscribes (`user_profiles.setup_email_reminders`).