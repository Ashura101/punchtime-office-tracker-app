#!/usr/bin/env python3
"""
Generates PunchTime's app icons and splash artwork for iOS and Android.

Design: a white progress ring, 3/4 complete (like the Today screen ring),
with clock hands, on a blue gradient. Android also gets vector adaptive/monochrome
icons (res/drawable/ic_launcher_*.xml, hand-written), so only the legacy PNGs
come from here.

Usage (from repo root):  python3 scripts/generate_icons.py
Requires: Pillow
"""
import json
import math
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOP = (0x4A, 0x86, 0xFF)  # gradient top-left
BOTTOM = (0x1F, 0x4F, 0xE0)  # gradient bottom-right
ACCENT = (0x2F, 0x6B, 0xFF)
SS = 4  # supersampling factor for anti-aliasing


def gradient(size):
    """Diagonal gradient square."""
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            px[x, y] = tuple(round(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3))
    return img


def glyph(size, color=(255, 255, 255, 255), track_alpha=70, scale=1.0):
    """The ring + clock hands mark on a transparent canvas of `size` px."""
    S = size * SS
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = S / 2
    r = S * 0.30 * scale  # ring radius
    w = S * 0.075 * scale  # ring stroke
    box = [c - r, c - r, c + r, c + r]

    # Track
    d.ellipse(box, outline=color[:3] + (track_alpha,), width=round(w))
    # 3/4 progress arc from 12 o'clock clockwise to 9 o'clock, round caps
    d.arc(box, start=-90, end=180, fill=color, width=round(w))
    for ang in (-90, 180):
        a = math.radians(ang)
        ex = c + (r - w / 2) * math.cos(a)
        ey = c + (r - w / 2) * math.sin(a)
        d.ellipse([ex - w / 2, ey - w / 2, ex + w / 2, ey + w / 2], fill=color)

    # Clock hands: minute → 12, hour → 3
    hw = w * 0.85

    def hand(x2, y2):
        d.line([c, c, x2, y2], fill=color, width=round(hw))
        d.ellipse([x2 - hw / 2, y2 - hw / 2, x2 + hw / 2, y2 + hw / 2], fill=color)

    hand(c, c - r * 0.58)
    hand(c + r * 0.42, c)
    d.ellipse([c - hw * 0.8, c - hw * 0.8, c + hw * 0.8, c + hw * 0.8], fill=color)
    return img.resize((size, size), Image.LANCZOS)


def rounded_mask(size, radius_ratio=0.2237, circle=False):
    S = size * SS
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    if circle:
        d.ellipse([0, 0, S - 1, S - 1], fill=255)
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=S * radius_ratio, fill=255)
    return m.resize((size, size), Image.LANCZOS)


def full_icon(size, shape="square"):
    """Opaque square (iOS) or masked rounded/circle (Android legacy, splash)."""
    bg = gradient(size).convert("RGBA")
    bg.alpha_composite(glyph(size))
    if shape == "square":
        return bg.convert("RGB")
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(bg, (0, 0), rounded_mask(size, circle=(shape == "circle")))
    return out


def save(img, *parts):
    path = os.path.join(ROOT, *parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)
    print("  ", os.path.relpath(path, ROOT))


def ios():
    print("iOS")
    base = ("ios", "PunchTime", "Images.xcassets")
    iconset = base + ("AppIcon.appiconset",)
    save(full_icon(1024), *iconset, "AppIcon.png")

    # iOS 18 dark: transparent background (system draws dark), glyph in accent.
    dark = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    dark.alpha_composite(glyph(1024, color=ACCENT + (255,), track_alpha=90))
    save(dark, *iconset, "AppIcon-Dark.png")

    # iOS 18 tinted: grayscale glyph on black; the system applies the tint.
    tinted = Image.new("RGBA", (1024, 1024), (0, 0, 0, 255))
    tinted.alpha_composite(glyph(1024))
    save(tinted.convert("L"), *iconset, "AppIcon-Tinted.png")

    contents = {
        "images": [
            {"filename": "AppIcon.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"},
            {
                "appearances": [{"appearance": "luminosity", "value": "dark"}],
                "filename": "AppIcon-Dark.png", "idiom": "universal", "platform": "ios", "size": "1024x1024",
            },
            {
                "appearances": [{"appearance": "luminosity", "value": "tinted"}],
                "filename": "AppIcon-Tinted.png", "idiom": "universal", "platform": "ios", "size": "1024x1024",
            },
        ],
        "info": {"author": "xcode", "version": 1},
    }
    with open(os.path.join(ROOT, *iconset, "Contents.json"), "w") as f:
        json.dump(contents, f, indent=2)

    # Launch-screen logo (120pt) + background colour matching the app (light/dark).
    logo = base + ("SplashLogo.imageset",)
    for scale in (1, 2, 3):
        save(full_icon(120 * scale, shape="rounded"), *logo, f"SplashLogo@{scale}x.png")
    with open(os.path.join(ROOT, *logo, "Contents.json"), "w") as f:
        json.dump({
            "images": [
                {"filename": f"SplashLogo@{s}x.png", "idiom": "universal", "scale": f"{s}x"} for s in (1, 2, 3)
            ],
            "info": {"author": "xcode", "version": 1},
        }, f, indent=2)

    color = base + ("SplashBackground.colorset",)
    os.makedirs(os.path.join(ROOT, *color), exist_ok=True)

    def comp(hexstr):
        return {"alpha": "1.000", "red": f"0x{hexstr[0:2]}", "green": f"0x{hexstr[2:4]}", "blue": f"0x{hexstr[4:6]}"}

    with open(os.path.join(ROOT, *color, "Contents.json"), "w") as f:
        json.dump({
            "colors": [
                {"color": {"color-space": "srgb", "components": comp("F6F7F9")}, "idiom": "universal"},
                {
                    "appearances": [{"appearance": "luminosity", "value": "dark"}],
                    "color": {"color-space": "srgb", "components": comp("0B0D11")}, "idiom": "universal",
                },
            ],
            "info": {"author": "xcode", "version": 1},
        }, f, indent=2)
    print("   SplashBackground.colorset")


def android():
    print("Android (legacy PNGs; adaptive icons are vector XML)")
    for dpi, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
        res = ("android", "app", "src", "main", "res", f"mipmap-{dpi}")
        save(full_icon(px, shape="rounded"), *res, "ic_launcher.png")
        save(full_icon(px, shape="circle"), *res, "ic_launcher_round.png")
    # Play-store-style 512 preview (handy for README / sharing).
    save(full_icon(512, shape="rounded"), "assets", "icon-512.png")


if __name__ == "__main__":
    ios()
    android()
