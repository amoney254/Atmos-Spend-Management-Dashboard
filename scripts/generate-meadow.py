#!/usr/bin/env python3
"""Generates design/photo-sources/meadow.jpg: an original, deterministic blur of
meadow colors (sage, gold, olive, pale straw) for the Rewards tile, standing in
until a meadow photograph is added. Replace the file with a photo to use one.

Run from the repo root:  python3 scripts/generate-meadow.py   (requires Pillow)
"""
import random
from PIL import Image, ImageDraw, ImageFilter

W, H = 2400, 1350
rng = random.Random(1019)
img = Image.new("RGB", (W, H), (126, 146, 98))
draw = ImageDraw.Draw(img)
# Sky-to-grass: a pale straw band over sage and deep green.
for y in range(H):
    t = y / H
    top, mid, bottom = (226, 219, 182), (143, 167, 122), (78, 107, 69)
    a, b, u = (top, mid, t / 0.45) if t < 0.45 else (mid, bottom, (t - 0.45) / 0.55)
    draw.line([(0, y), (W, y)], fill=tuple(int(a[i] + (b[i] - a[i]) * u) for i in range(3)))
# Soft blooms of gold, olive and sage.
for color, n, rmin, rmax in [((217, 184, 106), 6, 180, 420), ((110, 127, 78), 7, 220, 520), ((176, 196, 140), 6, 160, 380), ((240, 226, 170), 4, 140, 300)]:
    for _ in range(n):
        cx, cy, r = rng.randint(0, W), rng.randint(int(H * 0.25), H), rng.randint(rmin, rmax)
        draw.ellipse([cx - r, cy - int(r * 0.7), cx + r, cy + int(r * 0.7)], fill=color)
img = img.filter(ImageFilter.GaussianBlur(radius=90))
# A little grain so the gradients don't band.
noise = Image.effect_noise((W, H), 6).convert("RGB")
img = Image.blend(img, noise, 0.03)
img.save("design/photo-sources/meadow.jpg", "JPEG", quality=92)
print("wrote design/photo-sources/meadow.jpg")
