# Design assets

## Photos

`public/photos/` holds the 10 images the app serves. Each has exactly one job. They are built from the originals in `design/photo-sources/` by `scripts/build-photos.py`, which crops each for its job, resizes, pre-blurs (the app never adds a CSS blur), bakes in a light shade where white text sits on it, measures the average color and checks WCAG contrast. The script writes `design/photos.json` (source of truth) and the typed `lib/photos.ts`.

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
| olive-light | Atmosphere (portrait) | Empty states, "Needs you" all clear, not found |
| flare | Number tile (bottom scrim, white text) | Card › Transactions › Current balance |
| sorbet | Number tile (ink text, lightened) | Agents › Receipts collected by ΛTMOS this month |
| fur-umber | Number tile, not in the repo yet | Expenses › This month (white card until added) |
| meadow | Number tile (generated blur, bottom shade, white text) | Card › Rewards › Cash back earned this year |
| avocado-glow | Number tile (ink text), not in the repo yet | Credit › Available credit (white card until added) |

Each photo is used at most once and backdrops are only wallpapers (Settings › Appearance offers them as stills); `__tests__/photos.test.ts` enforces both. To add fur-umber, meadow or avocado-glow, put the original in `design/photo-sources/` under that name and rerun the script.

### Contrast

White text on the number tiles is checked (ink text on sorbet against the darkest 10% of its background) at desktop and phone tile sizes using the 90th-percentile luminance under the label, glass button and figure. Labels reach at least 4.5:1, figures (24px and larger) at least 3:1. The measured ratios are in `design/photos.json` under `contrast`.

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
| flare | Universtock | https://unsplash.com/photos/UVPRU8HSdS8 |
| olive-light | Sara Cottle | https://unsplash.com/photos/Y4io3c5at_o |
| sorbet | Plasmanica Generator | https://unsplash.com/photos/bXuDl7zHr5E |

## Reference

The brief (`BRIEF.md`) uses Settle as the reference for look and feel only. No Settle screenshots are committed here; the design follows the exact values written in the brief.

## Screenshots

`design/screenshots/` holds the Playwright visual QA: every route at 1440×900, key pages at 1280×800 and 390×844, the Overview at all four dayparts, a reduced-motion pass and a short interaction video. `design/screenshots/update-2/` holds the Update 2 captures (Overview Day, Week and Month; Card › Cards three ways; Rewards with a tier request; Agents; Settings › Appearance and Departments; the Overview Solid and Frosted on Dynamic, Night and Graphite at 1440×900, 1920×1080 and 2560×1440), `contrast.json` and a video of the pay button, an accordion, wallpaper switching and the Frosted toggle.

### Generated image

meadow is not a photograph: `scripts/generate-meadow.py` draws a deterministic blur of meadow colors into `design/photo-sources/meadow.jpg`, which the photo script then prepares like any other tile. To use a meadow photograph instead, replace that file and rerun `python3 scripts/build-photos.py`.
