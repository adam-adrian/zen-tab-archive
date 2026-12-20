#!/usr/bin/env python3
"""Generates a 36-frame Library tab icon sprite for Zen Tab Archive:
an archive box whose lid lifts slightly and settles back when clicked.

Matches Zen's native Library icon format (28px frames, 128-unit viewBox,
context-fill for body and context-stroke for outline).
"""

import math
import os

FRAMES = 36
SIZE = 28
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "resources", "zen-tab-archive")


def ease_in_out(t):
    t = max(0.0, min(1.0, t))
    return 0.5 - 0.5 * math.cos(math.pi * t)


def lid_offset(t):
    """Smooth lift up and settle down (frame 0 and frame 35 are resting at 0)."""
    if t <= 0.0 or t >= 1.0:
        return 0.0, 0.0
    if t < 0.45:
        k = ease_in_out(t / 0.45)
        return -11.0 * k, -4.5 * k
    k = ease_in_out((t - 0.45) / 0.55)
    return -11.0 * (1.0 - k), -4.5 * (1.0 - k)


def frame(i):
    t = i / (FRAMES - 1)
    dy, tilt = lid_offset(t)

    # Box body (rounded bottom rectangle)
    body = (
        '<path fill="context-fill" '
        'd="M24 52 H104 V96 A12 12 0 0 1 92 108 H36 A12 12 0 0 1 24 96 Z"/>'
        '<path fill="context-fill" '
        'd="M24 52 H104 V96 A12 12 0 0 1 92 108 H36 A12 12 0 0 1 24 96 Z" '
        'style="mix-blend-mode:overlay;opacity:.1"/>'
        '<path stroke="context-stroke" stroke-width="7.1" stroke-linejoin="round" '
        'd="M24 52 H104 V96 A12 12 0 0 1 92 108 H36 A12 12 0 0 1 24 96 Z"/>'
    )

    # Handle slot on the box body
    handle = (
        '<path stroke="context-stroke" stroke-width="7.1" stroke-linecap="round" '
        'd="M50 74 H78"/>'
    )

    # Box lid (lifts & tilts slightly during click animation)
    lid_transform = (
        f' transform="translate(64 {39 + dy:.2f}) rotate({tilt:.2f}) translate(-64 -39)"'
        if (dy != 0.0 or tilt != 0.0)
        else ""
    )
    lid = (
        f'<g{lid_transform}>'
        '<rect x="16" y="28" width="96" height="22" rx="7" fill="context-fill"/>'
        '<rect x="16" y="28" width="96" height="22" rx="7" stroke="context-stroke" '
        'stroke-width="7.1" stroke-linejoin="round"/>'
        '</g>'
    )

    x_attr = f' x="{i * SIZE}"' if i else ""
    return f'<svg width="{SIZE}" height="{SIZE}"{x_attr} viewBox="0 0 128 128">{body}{handle}{lid}</svg>'


def main():
    os.makedirs(OUT, exist_ok=True)
    sprite = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE * FRAMES}" height="{SIZE}" '
        'fill="none">' + "".join(frame(i) for i in range(FRAMES)) + "</svg>\n"
    )
    out_path = os.path.join(OUT, "archive-sprite.svg")
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(sprite)
    print(f"Wrote {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main()
