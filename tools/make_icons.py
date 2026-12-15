#!/usr/bin/env python3
"""Generate the app icons (PNG) used by the manifest + iOS home screen.

Run:  python tools/make_icons.py
Out:  icons/icon-192.png, icons/icon-512.png, icons/apple-touch-icon.png
"""
import os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")
ROSE = (232, 87, 142)
LAV = (185, 155, 221)
WHITE = (255, 255, 255)


def gradient(size):
    img = Image.new("RGB", (size, size))
    d = ImageDraw.Draw(img)
    for y in range(size):
        for_t = y / max(1, size - 1)
        r = int(ROSE[0] + (LAV[0] - ROSE[0]) * for_t)
        g = int(ROSE[1] + (LAV[1] - ROSE[1]) * for_t)
        b = int(ROSE[2] + (LAV[2] - ROSE[2]) * for_t)
        d.line([(0, y), (size, y)], fill=(r, g, b))
    return img


def paw(img, size, scale=1.0, dy=0.0):
    """White paw centred in the tile."""
    d = ImageDraw.Draw(img)
    s = size * 0.5 * scale
    cx, cy = size / 2, size / 2 + size * dy
    # main pad
    d.ellipse([cx - s * 0.46, cy - s * 0.10, cx + s * 0.46, cy + s * 0.62], fill=WHITE)
    # toes
    toes = [(-0.52, -0.34, 0.20, 0.27), (-0.19, -0.56, 0.20, 0.28),
            (0.19, -0.56, 0.20, 0.28), (0.52, -0.34, 0.20, 0.27)]
    for tx, ty, rw, rh in toes:
        d.ellipse([cx + s * (tx - rw), cy + s * (ty - rh),
                   cx + s * (tx + rw), cy + s * (ty + rh)], fill=WHITE)
    return img


def rounded(img, size, radius_frac=0.22):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1],
                                           radius=int(size * radius_frac), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, size, scale, dy, radius in (
        ("icon-192.png", 192, 1.0, 0.02, 0.22),
        ("icon-512.png", 512, 1.0, 0.02, 0.22),
        # iOS masks its own corners -> full-bleed, slightly larger paw
        ("apple-touch-icon.png", 180, 1.06, 0.03, 0.0),
    ):
        img = paw(gradient(size), size, scale=scale, dy=dy)
        img = rounded(img, size, radius) if radius else img.convert("RGBA")
        path = os.path.join(OUT, name)
        img.save(path, "PNG")
        print("wrote", path, img.size)


if __name__ == "__main__":
    main()
