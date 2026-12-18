<!--
Title convention: [Dashve] <short imperative description>
Example: [Dashve] Add tenants table migration and RLS policies
-->

## Summary

<!-- Briefly describe what this PR changes and why. -->

---

## Changes

- [ ] **Schema / Migration**
- [ ] **Frontend (PWA / Desktop UI)**
- [ ] **Backend / API**
- [ ] **Tests**
- [ ] **Docs / Config**

---

## Database Migration

<!-- Fill in if this PR includes any Supabase/PostgreSQL changes; otherwise write "None". -->

- **Migration file:** `N/A`
- **Tables touched:** `N/A`
- **RLS impact:** `N/A`

---

## Security & Multi-Tenancy Checklist

- [ ] **RLS enabled & forced** on every new or modified tenant table
- [ ] **Tenant isolation verified** (Tenant A cannot read or write Tenant B's data)
- [ ] **No secrets committed** (no API keys, passwords, or `.env` values)
- [ ] **No production deploy** or live tenant data modification

---

## Test Plan

- [ ] **Unit tests** passed
- [ ] **Integration / tenant isolation tests** passed
- [ ] **Manual verification steps:**
  1. 

---

## Reviewer Approval

- [ ] **Bruno Paula sign-off** obtained before merge
