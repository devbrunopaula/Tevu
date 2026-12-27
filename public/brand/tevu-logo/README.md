# Tevu logo assets (Option B `[T]evu®`)

Approved lockup: **Option B with the registered mark**. See `BRAND-KIT-README.md` for full handoff rules.

- Geometric **T** + bright blue wing `#2889FE`, then outlined lowercase **evu®** (Nunito ExtraBold 800 geometry; no live text in SVGs).
- **Deep Navy** `#001C56` on light surfaces; **Pure White** `#FFFFFF` on dark surfaces.
- Do not render a separate T icon beside a `tevu` wordmark in the app — use one horizontal lockup SVG.

## Primary lockups (transparent)

| File | Use |
| --- | --- |
| `tevu-lockup-light-bg-transparent.svg` / `.png` | Light backgrounds |
| `tevu-lockup-dark-bg-transparent.svg` / `.png` | Deep navy / dark backgrounds |
| `tevu-lockup-mono-*-transparent.svg` | One-color reproduction only |

## Standalone T-mark

| File | Use |
| --- | --- |
| `tevu-mark-light-bg-transparent.svg` | Navy T + wing on light |
| `tevu-mark-dark-bg-transparent.svg` | White T + wing on dark |

## App / web icons

| File | Use |
| --- | --- |
| `tevu-ios-app-icon-1024.png` | iOS / App Store (square, navy field) |
| `tevu-tab-icon-32.png`, `-180.png`, `-192.png` | Favicons / manifest |
| `tevu-app-icon-dark-512-transparent.png` | PWA 512 |

Legacy filenames `tevu-horizontal-lockup-for-*-backgrounds-transparent.png` alias the Option B lockup PNGs for older links.

Regenerate favicons from the iOS master: `npx tsx scripts/generate-option1-brand-assets.ts` (marks) or resize `tevu-ios-app-icon-1024.png` for tab icons.