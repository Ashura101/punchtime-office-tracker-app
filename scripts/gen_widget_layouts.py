#!/usr/bin/env python3
"""
Generates the text-shadow widget layouts from the base ones.

RemoteViews can't set a text shadow at runtime, so the styles where text sits on
the wallpaper or a see-through fill (Minimal, Frosted, Outline) need their own layouts. There are two of each: light text with a dark
shadow, and dark text with a light shadow. Edit widget_pill.xml /
widget_combo.xml, then run:  python3 scripts/gen_widget_layouts.py
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAYOUT = os.path.join(ROOT, "android", "app", "src", "main", "res", "layout")

VARIANTS = {
    # name: (shadow colour, progress drawable)
    "light": ("#99000000", "@drawable/widget_progress_mono_light"),  # light text
    "dark": ("#B3FFFFFF", "@drawable/widget_progress_mono_dark"),  # dark text
}

for base in ("widget_pill", "widget_combo"):
    src = open(os.path.join(LAYOUT, base + ".xml")).read()
    body = src[src.index("<FrameLayout"):]  # drop the original header comment
    for name, (shadow, progress) in VARIANTS.items():
        out = re.sub(
            r"<(TextView|Chronometer)\n(\s+)",
            lambda m: (
                f"<{m.group(1)}\n{m.group(2)}android:shadowColor=\"{shadow}\"\n"
                f"{m.group(2)}android:shadowDy=\"1\"\n{m.group(2)}android:shadowRadius=\"6\"\n{m.group(2)}"
            ),
            body,
        )
        out = out.replace("@drawable/widget_progress\"", progress + "\"")
        header = (
            '<?xml version="1.0" encoding="utf-8"?>\n'
            f"<!-- GENERATED from {base}.xml by scripts/gen_widget_layouts.py: do not edit. -->\n"
        )
        path = os.path.join(LAYOUT, f"{base}_min_{name}.xml")
        open(path, "w").write(header + out)
        print("  ", os.path.relpath(path, ROOT))
