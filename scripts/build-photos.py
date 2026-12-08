#!/usr/bin/env python3
"""Builds the served photo set (public/photos/*.jpg) and design/photos.json from the
originals in design/photo-sources/.

Each photo is cropped for its one job, resized, pre-blurred (the app never applies a
CSS blur), optionally shaded so white text meets WCAG contrast, and measured.

Run from the repo root:  python3 scripts/build-photos.py
Requires Pillow.
"""
import json
import os
import sys

from PIL import Image, ImageEnhance, ImageFilter, ImageOps

SRC = "design/photo-sources"
OUT = "public/photos"
MANIFEST = "design/photos.json"
TS_OUT = "lib/photos.ts"

# id, source file, job, crop aspect (w/h), output width, blur as a fraction of width,
# vertical focus (0 top .. 1 bottom), daypart (backdrops only), bottom scrim, shade
PHOTOS = [
    dict(id="reeds-amber", file="allec-gomes-Mh0EtzwmZpE-unsplash.jpg", job="backdrop", daypart="morning",
         aspect=16 / 10, width=2048, blur=0.006, focus=0.5),
    dict(id="dune-grass", file="annie-spratt-imJ7xWf-aE4-unsplash.jpg", job="backdrop", daypart="day",
         aspect=16 / 10, width=2048, blur=0.012, focus=0.5),
    dict(id="horizon", file="philipp-hubert-_kan0MnNd4E-unsplash.jpg", job="backdrop", daypart="dusk",
         aspect=16 / 10, width=2048, blur=0.006, focus=0.5),
    dict(id="ember", file="mohammad-mortoza-DWSrKfh1C5s-unsplash.jpg", job="backdrop", daypart="night",
         aspect=16 / 10, width=2048, blur=0.006, focus=0.5),
    dict(id="sunset-clouds", file="allec-gomes-rAm0aKLcQ_Q-unsplash.jpg", job="number-tile",
         aspect=16 / 9, width=2000, blur=0.004, focus=0.45, bottomScrim=False),
    dict(id="reeds-dusk", file="allec-gomes-qvQb8RHkkQ4-unsplash.jpg", job="number-tile",
         aspect=16 / 9, width=2000, blur=0.004, focus=0.75, bottomScrim=True),
    # Muted toward olive: the source grass is a saturated spring green.
    dict(id="olive-light", file="sara-cottle-Y4io3c5at_o-unsplash.jpg", job="atmosphere",
         aspect=4 / 5, width=1000, blur=0.012, focus=0.5, saturation=0.55, warmth=0.06),
    # Update 2: one number tile per page.
    dict(id="flare", file="universtock-UVPRU8HSdS8-unsplash.jpg", job="number-tile",
         aspect=16 / 7, width=2000, blur=0.006, focus=0.5, bottomScrim=True),
    dict(id="sorbet", file="plasmanica-generator-bXuDl7zHr5E-unsplash.jpg", job="number-tile", text="ink",
         aspect=16 / 6, width=2000, blur=0.008, focus=0.5),
    # Not in the repo yet: drop the original into design/photo-sources/ under this
    # name and rerun; the page shows a white card until then.
    dict(id="fur-umber", file="fur-umber.jpg", job="number-tile", aspect=16 / 9, width=1600, blur=0.006, focus=0.5, bottomScrim=True, optional=True),
    dict(id="meadow", file="meadow.jpg", job="number-tile", aspect=16 / 9, width=1600, blur=0.006, focus=0.5, bottomScrim=True, optional=True),
    dict(id="avocado-glow", file="avocado-glow.jpg", job="number-tile", text="ink", aspect=16 / 9, width=1600, blur=0.008, focus=0.5, optional=True),
]

# Held photos that were once prepared (their original sits beside them).
HELD_SOURCES = {}

CREDITS = {
    "allec-gomes": "Allec Gomes",
    "annie-spratt": "Annie Spratt",
    "philipp-hubert": "Philipp Hubert",
    "mohammad-mortoza": "Mohammad Mortoza",
    "universtock": "Universtock",
    "sara-cottle": "Sara Cottle",
    "plasmanica-generator": "Plasmanica Generator",
}


GENERATED = {"meadow.jpg": "scripts/generate-meadow.py"}


def credit_for(filename):
    if filename in GENERATED:
        return dict(author="Generated for ΛTMOS", url="", source=GENERATED[filename])
    stem = filename.replace("-unsplash.jpg", "")
    for slug, name in CREDITS.items():
        if stem.startswith(slug + "-"):
            photo_id = stem[len(slug) + 1:]
            return dict(author=name, url=f"https://unsplash.com/photos/{photo_id}", source=filename)
    raise SystemExit(f"no credit for {filename}")


def crop_to(im, aspect, focus):
    w, h = im.size
    if w / h > aspect:
        nw = round(h * aspect)
        x = (w - nw) // 2
        return im.crop((x, 0, x + nw, h))
    nh = round(w / aspect)
    y = round((h - nh) * focus)
    return im.crop((0, y, w, y + nh))


def srgb_to_linear(c):
    c = c / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


LIN = [srgb_to_linear(i) for i in range(256)]


def luminance(px):
    r, g, b = px[:3]
    return 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b]


def contrast_white(lum):
    return 1.05 / (lum + 0.05)


def contrast_ink(lum):
    ink = 0.2126 * srgb_to_linear(0x1C) + 0.7152 * srgb_to_linear(0x1C) + 0.0722 * srgb_to_linear(0x1E)
    return (lum + 0.05) / (ink + 0.05)


def region_lum(im, box, pct=0.9):
    """pct-percentile luminance of the pixels in box (normalized x0,y0,x1,y1)."""
    return _region_lum(im, box, pct)


def _region_lum(im, box, pct=0.9):
    """90th-percentile luminance of the pixels in box (normalized x0,y0,x1,y1)."""
    w, h = im.size
    x0, y0, x1, y1 = box
    sub = im.crop((int(x0 * w), int(y0 * h), max(int(x1 * w), int(x0 * w) + 1), max(int(y1 * h), int(y0 * h) + 1)))
    sub = sub.resize((max(1, sub.width // 4), max(1, sub.height // 4)))
    raw = sub.tobytes()
    vals = sorted(luminance(raw[i:i + 3]) for i in range(0, len(raw), 3))
    return vals[min(len(vals) - 1, int(len(vals) * pct))]


def cover_view(im, tile_w, tile_h):
    """What object-fit: cover, center shows in a tile of this size."""
    return crop_to(im, tile_w / tile_h, 0.5).resize((tile_w, tile_h))


def apply_scrim(im, strength=0.4):
    """Bottom scrim, black 0 -> strength, as the PhotoTile draws it in CSS."""
    w, h = im.size
    grad = Image.linear_gradient("L").resize((w, h))  # 0 at top, 255 at bottom
    black = Image.new("RGB", (w, h), (0, 0, 0))
    mask = grad.point(lambda v: int(v * strength))
    return Image.composite(black, im, mask)


def shade(im, top, bottom):
    """Bakes a vertical shade into the photo: multiply by (1-top) at the top to (1-bottom) at the bottom."""
    w, h = im.size
    grad = Image.linear_gradient("L").resize((w, h))
    mask = grad.point(lambda v: int(255 * (top + (bottom - top) * v / 255)))
    return Image.composite(Image.new("RGB", (w, h), (0, 0, 0)), im, mask)


# Text placement on a number tile: 24px inset, label 13px on the first line, figure
# up to ~96px tall anchored bottom-left (plus legend and bar below it on Overview).
TILE_VIEWS = [(860, 300), (860, 360), (350, 280)]


def tile_checks(im, scrim, ink=False):
    if ink:
        return ink_checks(im)
    results = []
    for tw, th in TILE_VIEWS:
        view = cover_view(im, tw, th)
        if scrim:
            view = apply_scrim(view)
        label = (24 / tw, 24 / th, 180 / tw, 44 / th)
        button = ((tw - 56) / tw, 24 / th, (tw - 24) / tw, 56 / th)
        figure = (24 / tw, (th - 24 - 130) / th, min(1, 360 / tw), (th - 24) / th)
        results.append(dict(view=f"{tw}x{th}",
                            label=round(contrast_white(region_lum(view, label)), 2),
                            button=round(contrast_white(region_lum(view, button)), 2),
                            figure=round(contrast_white(region_lum(view, figure)), 2)))
    return results


def ink_checks(im):
    """Ink text: the darkest 10% of the background under the label and figure decide."""
    results = []
    for tw, th in TILE_VIEWS:
        view = cover_view(im, tw, th)
        label = (24 / tw, 24 / th, 300 / tw, 44 / th)
        figure = (24 / tw, (th - 24 - 130) / th, min(1, 360 / tw), (th - 24) / th)
        results.append(dict(view=f"{tw}x{th}", label=round(contrast_ink(region_lum(view, label, 0.1)), 2), figure=round(contrast_ink(region_lum(view, figure, 0.1)), 2)))
    return results


def lighten(im, amount):
    return Image.blend(im, Image.new("RGB", im.size, (255, 255, 255)), amount)


# Card face at the detail-page size: wordmark top-left, name and last four bottom-left.
CARD_VIEWS = [(380, 240), (40, 25)]


def card_checks(im):
    tw, th = CARD_VIEWS[0]
    view = im.resize((tw, th))
    word = (20 / tw, 18 / th, 110 / tw, 36 / th)
    name = (20 / tw, (th - 56) / th, 220 / tw, (th - 18) / th)
    return [dict(view=f"{tw}x{th}", wordmark=round(contrast_white(region_lum(view, word)), 2),
                 name=round(contrast_white(region_lum(view, name)), 2))]


def average_color(im):
    r, g, b = im.resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))[:3]
    return f"#{r:02X}{g:02X}{b:02X}"


def main():
    os.makedirs(OUT, exist_ok=True)
    manifest = {"_note": "Generated by scripts/build-photos.py. Source of truth for photo jobs, colors and scrims.", "photos": [], "held": []}
    for p in PHOTOS:
        if p.get("optional") and not os.path.exists(os.path.join(SRC, p["file"])):
            print(f"{p['id']:14} missing: add {SRC}/{p['file']} to serve it")
            continue
        src = Image.open(os.path.join(SRC, p["file"])).convert("RGB")
        if p.get("mirror"):
            src = ImageOps.mirror(src)
        im = crop_to(src, p["aspect"], p["focus"])
        im = im.resize((p["width"], round(p["width"] / p["aspect"])), Image.Resampling.LANCZOS)
        im = im.filter(ImageFilter.GaussianBlur(radius=p["width"] * p["blur"]))
        if "saturation" in p:
            im = ImageEnhance.Color(im).enhance(p["saturation"])
            warm = Image.new("RGB", im.size, (214, 196, 150))
            im = Image.blend(im, warm, p["warmth"])
        shade_spec = None
        entry = dict(id=p["id"], src=f"/photos/{p['id']}.jpg", job=p["job"], width=im.width, height=im.height)
        if p["job"] == "backdrop":
            entry["daypart"] = p["daypart"]
        if p["job"] in ("number-tile", "card-art"):
            scrim = p.get("bottomScrim", False)
            # Darken in steps until white text passes: 4.5:1 for the 13px label and the
            # glass button, 3:1 for the large figure (24px+).
            ink = p.get("text") == "ink"
            for step in range(0, 13):
                top, bottom = 0.04 * step, 0.03 * step
                if ink:
                    candidate = lighten(im, 0.05 * step) if step else im
                else:
                    candidate = shade(im, top, bottom) if step else im
                if p["job"] == "number-tile":
                    ok = all(c["label"] >= 4.5 and c["figure"] >= 3 for c in tile_checks(candidate, scrim, ink))
                else:
                    ok = all(c["wordmark"] >= 4.5 and c["name"] >= 4.5 for c in card_checks(candidate))
                if ok:
                    im = candidate
                    shade_spec = (dict(lighten=round(0.05 * step, 2)) if ink else dict(top=round(top, 2), bottom=round(bottom, 2))) if step else None
                    break
            else:
                raise SystemExit(f"{p['id']}: could not reach contrast")
            entry["bottomScrim"] = scrim
            entry["textColor"] = "#1C1C1E" if ink else "#FFFFFF"
            entry["textSecondary"] = "rgba(28,28,30,0.78)" if ink else "rgba(255,255,255,0.82)"
            entry["contrast"] = tile_checks(im, scrim, ink) if p["job"] == "number-tile" else card_checks(im)
        else:
            entry["bottomScrim"] = False
        if shade_spec:
            entry["bakedShade"] = shade_spec
        entry["averageColor"] = average_color(im)
        entry["credit"] = credit_for(p["file"])
        im.save(os.path.join(OUT, f"{p['id']}.jpg"), "JPEG", quality=74, optimize=True, progressive=True)
        size = os.path.getsize(os.path.join(OUT, f"{p['id']}.jpg"))
        print(f"{p['id']:14} {im.width}x{im.height} {size // 1024}KB avg {entry['averageColor']} {entry.get('contrast', '')} shade={shade_spec}")
        manifest["photos"].append(entry)
    for f in sorted(os.listdir("design/photos-held")) if os.path.isdir("design/photos-held") else []:
        source = HELD_SOURCES.get(f, f)
        manifest["held"].append(dict(file=f"design/photos-held/{f}", credit=credit_for(source), note="Deliberately unused. Never served or referenced by the app."))
    with open(MANIFEST, "w") as fh:
        json.dump(manifest, fh, indent=2)
        fh.write("\n")
    write_ts(manifest)


def write_ts(manifest):
    lines = [
        "// Generated by scripts/build-photos.py from design/photos.json. Do not edit by hand.",
        "// Each photo has exactly one job. Photos are pre-blurred: never add a CSS blur.",
        "",
        'export type PhotoJob = "backdrop" | "number-tile" | "atmosphere";',
        'export type Daypart = "morning" | "day" | "dusk" | "night";',
        "",
        "export type Photo = {",
        "  id: PhotoId;",
        "  src: string;",
        "  job: PhotoJob;",
        "  width: number;",
        "  height: number;",
        "  averageColor: string;",
        "  bottomScrim: boolean;",
        "  daypart?: Daypart;",
        "  textColor?: string;",
        "  textSecondary?: string;",
        "  credit: { author: string; url: string };",
        "};",
        "",
        "export type PhotoId = " + " | ".join(f'"{p["id"]}"' for p in manifest["photos"]) + ";",
        "",
        "export const PHOTOS: Record<PhotoId, Photo> = {",
    ]
    for p in manifest["photos"]:
        fields = [f'id: "{p["id"]}"', f'src: "{p["src"]}"', f'job: "{p["job"]}"', f'width: {p["width"]}', f'height: {p["height"]}',
                  f'averageColor: "{p["averageColor"]}"', f'bottomScrim: {str(p["bottomScrim"]).lower()}']
        if "daypart" in p:
            fields.append(f'daypart: "{p["daypart"]}"')
        if "textColor" in p:
            fields.append(f'textColor: "{p["textColor"]}"')
            fields.append(f'textSecondary: "{p["textSecondary"]}"')
        fields.append(f'credit: {{ author: "{p["credit"]["author"]}", url: "{p["credit"]["url"]}" }}')
        lines.append(f'  "{p["id"]}": {{ ' + ", ".join(fields) + " },")
    lines += [
        "};",
        "",
        "/** Backdrop for each part of the viewer's day (their own clock). */",
        "export const BACKDROPS: Record<Daypart, Photo> = {",
    ]
    for p in manifest["photos"]:
        if p["job"] == "backdrop":
            lines.append(f'  {p["daypart"]}: PHOTOS["{p["id"]}"],')
    lines += ["};", ""]
    with open(TS_OUT, "w") as fh:
        fh.write("\n".join(lines))


if __name__ == "__main__":
    sys.exit(main())
