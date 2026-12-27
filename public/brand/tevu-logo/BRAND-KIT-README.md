# Tevu Logo Branding Kit v2

Approved lockup: **Option B with the registered mark, `[T]evu®`**.

Approved by Bruno Paula on December 27, 2026. Draft kit for review and developer handoff. Nothing in this folder has been published or applied to the live app.

Folder: `/workspace/tevu-brand-kit-v2/`

## Geometry

- Single Option 1 geometric T, from `/workspace/tevu-t-loader/tevu-option1-T-mark-reversed.svg`.
- Bright Blue `#2889FE` right-triangle wing on the color lockups.
- Lowercase `evu` in Nunito ExtraBold 800, tracking `-0.015em`, sitting on the T baseline (tight baseline).
- Superscript `®` is 17% of the `u` height, aligned to the top of the `u`, at 82% opacity, with a small gap after the `u`.
- Horizontal lockup PNGs and WebPs are 2400 px wide with transparent padding.
- SVG lockups are self-contained outlined paths (no live text, no external font). The `®` path uses `fill-opacity="0.82"`.

## Colors

| Name | Hex | Use |
| --- | --- | --- |
| Deep Navy | `#001C56` | T and `evu®` on light backgrounds; app icon and avatar background |
| Bright Blue | `#2889FE` | Right triangle wing |
| Pure White | `#FFFFFF` | T and `evu®` on dark backgrounds |
| Pure Black | `#000000` | One-color black lockup only |

## Typography and tagline

- Wordmark: **Nunito ExtraBold 800**, lowercase `evu`.
- Official tagline: **Manage every mile**.

## Horizontal lockups

| File | Artwork | Background |
| --- | --- | --- |
| `tevu-lockup-dark-bg-transparent.svg` | White T, `#2889FE` wing, white `evu®` | Transparent, for Deep Navy / dark |
| `tevu-lockup-dark-bg-transparent.png` | same | Transparent, 2400×988 |
| `tevu-lockup-dark-bg-transparent.webp` | same | Transparent, 2400×988 |
| `tevu-lockup-light-bg-transparent.svg` | Deep Navy T, `#2889FE` wing, Deep Navy `evu®` | Transparent, for white / light |
| `tevu-lockup-light-bg-transparent.png` | same | Transparent, 2400×988 |
| `tevu-lockup-light-bg-transparent.webp` | same | Transparent, 2400×988 |
| `tevu-lockup-mono-white-transparent.svg` | All white | Transparent |
| `tevu-lockup-mono-white-transparent.png` | All white | Transparent, 2400×988 |
| `tevu-lockup-mono-white-transparent.webp` | All white | Transparent, 2400×988 |
| `tevu-lockup-mono-navy-transparent.svg` | All Deep Navy | Transparent |
| `tevu-lockup-mono-navy-transparent.png` | All Deep Navy | Transparent, 2400×988 |
| `tevu-lockup-mono-navy-transparent.webp` | All Deep Navy | Transparent, 2400×988 |
| `tevu-lockup-mono-black-transparent.svg` | All black | Transparent |
| `tevu-lockup-mono-black-transparent.png` | All black | Transparent, 2400×988 |
| `tevu-lockup-mono-black-transparent.webp` | All black | Transparent, 2400×988 |

## Standalone marks, app icon, social avatar

| File | Spec |
| --- | --- |
| `tevu-mark-dark-bg-transparent.svg` | White T + `#2889FE` wing |
| `tevu-mark-dark-bg-transparent.png` | 1024×1024 transparent |
| `tevu-mark-dark-bg-transparent.webp` | 1024×1024 transparent |
| `tevu-mark-light-bg-transparent.svg` | Deep Navy T + `#2889FE` wing |
| `tevu-mark-light-bg-transparent.png` | 1024×1024 transparent |
| `tevu-mark-light-bg-transparent.webp` | 1024×1024 transparent |
| `tevu-ios-app-icon-1024.png` | 1024×1024 full-bleed square, Deep Navy background, optically centered White T + `#2889FE` wing. No rounded corners; iOS applies the mask. |
| `tevu-ios-app-icon-squircle-transparent.png` | 1024×1024 transparent PNG, iOS squircle mask, subtle specular rim. For mockups only, not for the App Store upload. |
| `tevu-social-avatar-1080.png` | 1080×1080 Deep Navy. Mark is optically centered by visual mass (alpha centroid at the canvas center) and sits inside the circular crop safe zone. |

## Presentation

| File | Spec |
| --- | --- |
| `tevu-brand-kit-sheet.png` | 1400×1800 executive brand sheet, rendered at 2x and scaled down |
| `BRAND-KIT-README.md` | This handoff |

## Usage rules

1. Use the dark-background lockup on Deep Navy and other dark surfaces. Use the light-background lockup on white and other light surfaces.
2. Keep the `®`. Do not drop it, replace it with `™`, or move it off the top of the `u`.
3. Do not recolor the wing except in the monochrome lockups. Do not stretch, rotate, outline, or add effects.
4. Do not separate the geometric T from `evu`, and do not put the old lowercase font `t` back in front of `evu`.
5. Clear space on every side equals the height of the T crossbar.
6. Minimum digital size: horizontal lockup 120 px wide; standalone T-mark 24 px.
7. Monochrome lockups are for one-color reproduction only.
8. Upload `tevu-ios-app-icon-1024.png` (square, no transparency) to the iOS / App Store pipeline. Use the squircle file only in marketing mockups.
9. For Instagram and Facebook profile images, use `tevu-social-avatar-1080.png`. The platforms crop it to a circle.

## Handoff note for Leo

This kit is the approved Option B `[T]evu®` system. Do not swap the live app or social assets until Bruno confirms the rollout.
