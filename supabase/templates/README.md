# Supabase auth email templates (source of truth)

HTML files in this folder are **not deployed automatically**. Paste each file into the matching Supabase project under **Authentication → Email Templates** (or use the Supabase CLI / `config.toml` when you add local auth template config).

## Files

| File | Dashboard template |
|------|-------------------|
| `confirmation.html` | Confirm signup |
| `recovery.html` | Reset password |
| `magic_link.html` | Magic Link |
| `invite.html` | Invite user |
| `_auth-email-footer.html` | Footer snippet only (embedded in each template above) |

## Footer

Every template ends with a single centered line:

`© 2027 Tevu`

No taglines, tracking copy, or marketing lines.

## Redirect URL (signup confirmation)

Signup sets `emailRedirectTo` in app code to:

`/auth/callback?next=%2Fonboarding`

Ensure the Supabase project **Redirect URLs** allow your app origin + `/auth/callback` (and preview hosts as needed). No dashboard change is required for the footer HTML itself.