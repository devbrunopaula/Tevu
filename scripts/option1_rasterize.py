#!/usr/bin/env python3
"""Option 1 Tevu mark rasterizer — polygon supersample + Lanczos downscale."""

from __future__ import annotations

import struct
import sys
import zlib
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = ROOT / "public" / "brand" / "tevu-logo"
SPLASH_DIR = ROOT / "public" / "splash"
APP_DIR = ROOT / "app"

VIEWBOX_W = 221.59
VIEWBOX_H = 210.0

T_POLYGON = [
    (0, 0),
    (140.33, 0),
    (140.35, 210),
    (69.65, 210),
    (69.65, 124.52),
    (140.35, 69.64),
    (0, 69.64),
]
WING_POLYGON = [(140.35, 69.64), (221.59, 0), (221.59, 70.17)]

DEEP_NAVY = (0, 28, 86)
BRIGHT_BLUE = (40, 137, 254)
WHITE = (255, 255, 255)


def hex_rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def scale_points(points: list[tuple[float, float]], scale: float, dx: float, dy: float) -> list[tuple[float, float]]:
    return [(x * scale + dx, y * scale + dy) for x, y in points]


def render_mark(
    out_w: int,
    out_h: int,
    *,
    bg: tuple[int, int, int, int] | None,
    t_fill: tuple[int, int, int],
    supersample: int = 4,
) -> Image.Image:
    """Render mark centered; mark occupies ~58% of the shorter canvas edge."""
    margin_ratio = 1.0 - 0.58
    margin = min(out_w, out_h) * (margin_ratio / 2.0)
    inner = min(out_w, out_h) - 2 * margin
    scale = inner / VIEWBOX_W
    scaled_h = VIEWBOX_H * scale
    dx = (out_w - VIEWBOX_W * scale) / 2.0
    dy = (out_h - scaled_h) / 2.0

    sw, sh = out_w * supersample, out_h * supersample
    s_scale = scale * supersample
    s_dx, s_dy = dx * supersample, dy * supersample

    t_pts = scale_points(T_POLYGON, s_scale, s_dx, s_dy)
    wing_pts = scale_points(WING_POLYGON, s_scale, s_dx, s_dy)

    if bg is None:
        base = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
    else:
        base = Image.new("RGBA", (sw, sh), bg)

    draw = ImageDraw.Draw(base, "RGBA")
    draw.polygon(t_pts, fill=(*t_fill, 255))
    draw.polygon(wing_pts, fill=(*BRIGHT_BLUE, 255))

    return base.resize((out_w, out_h), Image.Resampling.LANCZOS)


def save_png(path: Path, image: Image.Image) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG", optimize=True)


def save_webp(png_path: Path) -> None:
    webp_path = png_path.with_suffix(".webp")
    Image.open(png_path).save(webp_path, format="WEBP", quality=92, method=6)


def write_ico(path: Path, sizes: list[int], *, opaque_navy: bool = True) -> None:
    images = []
    for size in sizes:
        if opaque_navy:
            img = render_mark(size, size, bg=(*DEEP_NAVY, 255), t_fill=WHITE, supersample=4)
        else:
            img = render_mark(size, size, bg=None, t_fill=DEEP_NAVY, supersample=4)
        images.append(img.convert("RGBA"))
    path.parent.mkdir(parents=True, exist_ok=True)
    images[0].save(
        path,
        format="ICO",
        sizes=[(s, s) for s in sizes],
        append_images=images[1:],
    )


# --- verification ---

EXPECTED = {
    DEEP_NAVY: "deep navy",
    BRIGHT_BLUE: "bright blue",
    WHITE: "white",
}


@dataclass
class VerifyResult:
    path: Path
    ok: bool
    message: str


def _near(rgb: tuple[int, int, int], target: tuple[int, int, int], tol: int = 28) -> bool:
    return all(abs(rgb[i] - target[i]) <= tol for i in range(3))


def verify_brand_png(path: Path) -> VerifyResult:
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    total = w * h
    navy = white = blue = transparent = 0
    for r, g, b, a in im.getdata():
        if a == 0:
            transparent += 1
            continue
        rgb = (int(r), int(g), int(b))
        if _near(rgb, DEEP_NAVY):
            navy += 1
        if _near(rgb, WHITE):
            white += 1
        if _near(rgb, BRIGHT_BLUE) or (b > 160 and g > 90 and r < 120):
            blue += 1

    name = path.name
    is_splash = "splash" in str(path)
    is_opaque_icon = any(
        x in name
        for x in (
            "tab-icon",
            "favicon",
            "apple-touch",
        )
    ) or (name.startswith("tevu-app-icon") and "transparent" not in name)

    if is_splash:
        if navy / total < 0.85:
            return VerifyResult(path, False, f"splash navy coverage {navy/total:.1%} < 85%")
        if white < 50 or blue < 50:
            return VerifyResult(path, False, f"splash mark too small (white={white}, blue={blue})")
        if transparent > total * 0.01:
            return VerifyResult(path, False, "splash has unexpected transparency")
        return VerifyResult(path, True, "splash ok")

    if "tevu-app-icon-dark" in name:
        if white < 100 or blue < 50:
            return VerifyResult(path, False, f"dark mark missing white/blue (w={white}, b={blue})")
        if navy / total < 0.35:
            return VerifyResult(path, False, f"dark PWA icon low navy fill {navy/total:.1%}")
        if transparent > total * 0.02:
            return VerifyResult(path, False, "dark app icon should be opaque navy for Home Screen")
        return VerifyResult(path, True, "dark app icon ok")

    if "tevu-app-icon-light" in name and "transparent" in name:
        if navy < 100 or blue < 50:
            return VerifyResult(path, False, f"light mark missing navy/blue (n={navy}, b={blue})")
        return VerifyResult(path, True, "light transparent icon ok")

    if "tab-icon" in name or "favicon-dark" in name or "apple-touch" in name:
        small = max(w, h) <= 48
        min_navy_ratio = 0.35 if small else 0.5
        min_white = 8 if small else 50
        min_blue = 4 if small else 30
        if navy / total < min_navy_ratio:
            return VerifyResult(path, False, f"opaque icon low navy {navy/total:.1%}")
        if white < min_white or blue < min_blue:
            return VerifyResult(path, False, "opaque icon mark missing")
        if transparent > total * 0.02:
            return VerifyResult(path, False, f"icon should be opaque (transparent={transparent/total:.1%})")
        return VerifyResult(path, True, "opaque icon ok")

    if "wordmark" in name or "lockup" in name:
        return VerifyResult(path, True, "skipped wordmark/lockup geometry check")

    if white + navy + blue < total * 0.02:
        return VerifyResult(path, False, "almost no brand colors detected")

    return VerifyResult(path, True, "generic ok")


def verify_all() -> int:
    results: list[VerifyResult] = []
    for pattern in (BRAND_DIR.glob("*.png"), SPLASH_DIR.glob("*.png")):
        for path in sorted(pattern):
            results.append(verify_brand_png(path))

    failed = [r for r in results if not r.ok]
    for r in results:
        status = "OK" if r.ok else "FAIL"
        print(f"[{status}] {r.path.relative_to(ROOT)} — {r.message}")
    if failed:
        print(f"\n{len(failed)} verification failure(s)", file=sys.stderr)
        return 1
    print(f"\nAll {len(results)} PNGs verified.")
    return 0


def generate_brand_pngs() -> None:
    opaque_specs = [
        ("tevu-tab-icon-32.png", 32),
        ("tevu-tab-icon-180.png", 180),
        ("tevu-tab-icon-192.png", 192),
        ("tevu-apple-touch-icon-light-180.png", 180),
        ("tevu-favicon-dark-16.png", 16),
        ("tevu-favicon-dark-32.png", 32),
        ("tevu-favicon-dark-48.png", 48),
        ("tevu-favicon-dark-64.png", 64),
        ("tevu-favicon-dark-180.png", 180),
        ("tevu-favicon-dark-192.png", 192),
    ]
    for name, size in opaque_specs:
        img = render_mark(size, size, bg=(*DEEP_NAVY, 255), t_fill=WHITE, supersample=4)
        save_png(BRAND_DIR / name, img)
        save_webp(BRAND_DIR / name)
        print("wrote", name)

    # PWA 512: solid navy (used in manifest despite legacy filename)
    for name, size in (
        ("tevu-app-icon-dark-512-transparent.png", 512),
        ("tevu-app-icon-dark-1024-transparent.png", 1024),
    ):
        img = render_mark(size, size, bg=(*DEEP_NAVY, 255), t_fill=WHITE, supersample=4)
        save_png(BRAND_DIR / name, img)
        save_webp(BRAND_DIR / name)
        print("wrote", name, "(opaque navy PWA / login asset)")

    for name, size in (
        ("tevu-app-icon-light-512-transparent.png", 512),
        ("tevu-app-icon-light-1024-transparent.png", 1024),
    ):
        img = render_mark(size, size, bg=None, t_fill=DEEP_NAVY, supersample=4)
        save_png(BRAND_DIR / name, img)
        save_webp(BRAND_DIR / name)
        print("wrote", name)

    ico_path = BRAND_DIR / "tevu-favicon.ico"
    write_ico(ico_path, [16, 32, 48])
    import shutil

    shutil.copy2(ico_path, APP_DIR / "favicon.ico")
    shutil.copy2(BRAND_DIR / "tevu-app-icon-dark-512-transparent.png", APP_DIR / "icon.png")
    shutil.copy2(BRAND_DIR / "tevu-apple-touch-icon-light-180.png", APP_DIR / "apple-icon.png")
    print("updated app favicon.ico, icon.png, apple-icon.png")


def generate_splashes() -> None:
    # Import dimensions from TS would require parsing; duplicate from ipad-startup-images.ts
    screens = [
        ("ipad-9.7", 768, 1024, 2),
        ("ipad-mini-8.3", 744, 1133, 2),
        ("ipad-10.2", 810, 1080, 2),
        ("ipad-10.5", 834, 1112, 2),
        ("ipad-10.9", 820, 1180, 2),
        ("ipad-11", 834, 1194, 2),
        ("ipad-11-m4", 834, 1210, 2),
        ("ipad-12.9", 1024, 1366, 2),
        ("ipad-13", 1032, 1376, 2),
        ("ipad-11-more-space", 954, 1373, 2),
        ("ipad-11-m4-more-space", 954, 1384, 2),
        ("ipad-12.9-more-space", 1192, 1590, 2),
        ("ipad-13-more-space", 1202, 1602, 2),
        ("iphone-se", 320, 568, 2),
        ("iphone-8", 375, 667, 2),
        ("iphone-8-plus", 414, 736, 3),
        ("iphone-x", 375, 812, 3),
        ("iphone-xr", 414, 896, 2),
        ("iphone-xs-max", 414, 896, 3),
        ("iphone-12-mini", 360, 780, 3),
        ("iphone-12", 390, 844, 3),
        ("iphone-12-pro-max", 428, 926, 3),
        ("iphone-14-pro", 393, 852, 3),
        ("iphone-14-pro-max", 430, 932, 3),
        ("iphone-16-pro", 402, 874, 3),
        ("iphone-16-pro-max", 440, 956, 3),
    ]
    SPLASH_DIR.mkdir(parents=True, exist_ok=True)
    for screen_id, dw, dh, dpr in screens:
        for orient, w, h in (
            ("portrait", dw * dpr, dh * dpr),
            ("landscape", dh * dpr, dw * dpr),
        ):
            shorter = min(w, h)
            logo_h = int(min(max(shorter * 0.18, 360), 440))
            logo_w = int(logo_h * (VIEWBOX_W / VIEWBOX_H))
            mark = render_mark(logo_w, logo_h, bg=None, t_fill=WHITE, supersample=4)
            canvas = Image.new("RGB", (w, h), DEEP_NAVY)
            x = (w - logo_w) // 2
            y = (h - logo_h) // 2
            canvas.paste(mark, (x, y), mark)
            fname = f"{screen_id}-{orient}.png"
            save_png(SPLASH_DIR / fname, canvas.convert("RGBA"))
            print(f"wrote splash/{fname} {w}x{h}")


def main() -> int:
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--brand", action="store_true", help="Regenerate mark PNGs + ICO")
    parser.add_argument("--splash", action="store_true", help="Regenerate iPad splash PNGs")
    parser.add_argument("--verify", action="store_true", help="Verify PNG brand colors")
    parser.add_argument("--all", action="store_true", help="brand + splash + verify")
    args = parser.parse_args()
    if args.all or (not args.brand and not args.splash and not args.verify):
        args.brand = args.splash = args.verify = True
    if args.brand:
        generate_brand_pngs()
    if args.splash:
        generate_splashes()
    if args.verify:
        return verify_all()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())