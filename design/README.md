# Design assets

## Photos

`public/photos/` holds the 7 photos the app serves. Each has exactly one job. They are built from the originals in `design/photo-sources/` by `scripts/build-photos.py`, which crops each for its job, resizes, pre-blurs (the app never adds a CSS blur), bakes in a light shade where white text sits on it, measures the average color and checks WCAG contrast. The script writes `design/photos.json` (source of truth) and the typed `lib/photos.ts`.

```bash
python3 scripts/build-photos.py
```

| Photo | Job | Where |
| --- | --- | --- |
| reeds-amber | Backdrop, morning (05:00–11:00) | Behind the app window |
| dune-grass | Backdrop, day (11:00–17:00) | Behind the app window |
| horizon | Backdrop, dusk (17:00–20:00) | Behind the app window |
| ember | Backdrop, night (20:00–05:00) | Behind the app window |
| sunset-clouds | Number tile | Overview › Card balance |
| reeds-dusk | Number tile (bottom scrim) | Payments › Upcoming › Going out this week |
| olive-light | Atmosphere (portrait) | Empty states, "Waiting on you" all clear, not found |

`design/photos-held/` holds photos that are deliberately unused: flare (the card face is no longer a photo; see Update 1 in BRIEF.md), its original, and one never-used original. The app never serves or references them, and a test enforces that.

### Contrast

White text on the two number tiles is checked at desktop and phone tile sizes using the 90th-percentile luminance under the label, glass button and figure. Labels reach at least 4.5:1, figures (24px and larger) at least 3:1. The measured ratios are in `design/photos.json` under `contrast`.

### Credits

All photos are from [Unsplash](https://unsplash.com) under the Unsplash License.

| Photo | Photographer | Original |
| --- | --- | --- |
| reeds-amber | Allec Gomes | https://unsplash.com/photos/Mh0EtzwmZpE |
| reeds-dusk | Allec Gomes | https://unsplash.com/photos/qvQb8RHkkQ4 |
| sunset-clouds | Allec Gomes | https://unsplash.com/photos/rAm0aKLcQ_Q |
| dune-grass | Annie Spratt | https://unsplash.com/photos/imJ7xWf-aE4 |
| ember | Mohammad Mortoza | https://unsplash.com/photos/DWSrKfh1C5s |
| horizon | Philipp Hubert | https://unsplash.com/photos/_kan0MnNd4E |
| flare (held, unused) | Universtock | https://unsplash.com/photos/UVPRU8HSdS8 |
| olive-light | Sara Cottle | https://unsplash.com/photos/Y4io3c5at_o |
| held (unused) | Plasmanica Generator | https://unsplash.com/photos/bXuDl7zHr5E |

## Reference

The brief (`BRIEF.md`) uses Settle as the reference for look and feel only. No Settle screenshots are committed here; the design follows the exact values written in the brief.

## Screenshots

`design/screenshots/` holds the Playwright visual QA: every route at 1440×900, key pages at 1280×800 and 390×844, the Overview at all four dayparts, a reduced-motion pass and a short interaction video.
