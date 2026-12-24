# Tevu logo assets

Approved Option 1 mark: `T` + bright blue right wing from Figma node `4724:8`.
- `T` fill: deep navy `#001C56` on light surfaces, pure white `#FFFFFF` on deep navy / dark surfaces.
- Wing fill: bright blue `#2889FE` on all surfaces.
Wordmark: lowercase `tevu` in Nunito Bold (inline UI is a single clean text glyph; raster PNGs match).
Palette: only `#001C56`, `#2889FE`, and `#FFFFFF` in logo and loader assets.

Regenerate rasters: `npx tsx scripts/generate-option1-brand-assets.ts` then `npx tsx scripts/generate-ipad-splash.ts` (mark polygons via `scripts/option1_rasterize.py` / Pillow). Verify: `python3 scripts/option1_rasterize.py --verify`.

All PNG and WebP logo files below have transparent backgrounds.

## Wordmarks
- tevu-wordmark-for-light-backgrounds-transparent.png: navy letters, for light backgrounds (T23)
- tevu-wordmark-for-dark-backgrounds-transparent.png: white letters, for dark backgrounds (T25)
- tevu-wordmark-all-navy-transparent.png: every part in deep navy
- tevu-wordmark-monochrome-black-transparent.png
- tevu-wordmark-monochrome-white-transparent.png

## Horizontal lockups (icon to the left of the wordmark)
- tevu-horizontal-lockup-for-light-backgrounds-transparent.png: dark icon with navy wordmark
- tevu-horizontal-lockup-for-dark-backgrounds-transparent.png: light icon with white wordmark
- tevu-horizontal-lockup-light-icon-transparent.png: light icon with navy wordmark

## App icons (transparent corners)
- tevu-app-icon-dark-1024-transparent.png and tevu-app-icon-dark-512-transparent.png
- tevu-app-icon-light-1024-transparent.png and tevu-app-icon-light-512-transparent.png

## Favicons and web icons
- tevu-favicon.ico (16, 32, 48, 64)
- tevu-favicon-dark-16.png, -32.png, -48.png, -64.png, -180.png, -192.png
- tevu-apple-touch-icon-light-180.png

WebP copies of the transparent PNG files are included with the same names.
