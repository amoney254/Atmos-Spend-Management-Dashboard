// The look that Settings › Appearance controls. Kept here rather than in
// globals.css so changes show straight away in development.
//
// No window layer: the wallpaper (.backdrop) is the page background and the
// boxes sit straight on it. <html data-theme>, data-wallpaper, data-box and
// data-box-style carry the four Appearance choices; the head script sets them
// before first paint (lib/appearance.ts).

// ---------- Colour tones ----------
// Two full sets of colours: LIGHT (dark text) and DARK (light text). The page
// takes DARK in dark mode or on a black wallpaper; boxes take DARK in dark mode
// or when boxes are black; menus and pop-ups follow the mode. Orange is the one
// accent; green and red mean good and bad; everything else is neutral grey.

const LIGHT: Record<string, string> = {
  "--color-bg": "#f2f1ee",
  "--color-surface-1": "#ebeae6",
  "--color-surface-2": "#e0dfda",
  "--color-surface-elevated": "#ffffff",
  "--color-surface-sunken": "#f2f1ee",
  "--color-border": "#dcdbd6",
  "--color-border-strong": "#d2d0ca",
  "--color-segment-track": "#e0dfda",
  "--color-track": "#d8d6d1",
  "--color-text-primary": "#1c1c1e",
  "--color-text-secondary": "#5f5f64",
  "--color-text-tertiary": "#636368",
  "--color-accent": "#e67856",
  "--color-accent-tint": "#fbe8df",
  "--color-accent-ink": "#a1461f",
  "--color-warning": "#b4522b",
  "--color-lavender": "#c9c6c0",
  "--color-lavender-tint": "#f0efec",
  "--color-lavender-ink": "#5f5f64",
  "--color-positive": "#237640",
  "--color-positive-tint": "#e7f3ea",
  "--color-negative": "#d70015",
  "--color-negative-tint": "#fde8ea",
  "--color-surface-warm": "#1c1c1e",
  "--color-border-warm": "#eceae6",
  "--color-series-sage": "#8e8b86",
  "--color-series-sand": "#b8b4ae",
  "--color-series-slate": "#5f5f64",
  "--color-series-rose": "#d6d3cd",
  "--color-series-stone": "#b8b4ae",
  "--color-tier-prestige": "#3a3a3c",
  "--color-tier-select": "#5f5f64",
  "--color-tier-urban": "#7c7c80",
  "--color-tier-group": "#1c1c1e",
  "--dept-fnb": "#1c1c1e",
  "--dept-rooms": "#48484c",
  "--dept-pom": "#6e6e73",
  "--dept-its": "#8e8e93",
  "--dept-sm": "#a8a8ad",
  "--dept-ag": "#c2c0bb",
  "--dept-utilities": "#d6d4cf",
  "--dept-capex": "#5a5a5f",
  "--dept-nonop": "#b0aea9",
  "--shadow-card": "0 1px 0.125rem rgba(0, 0, 0, 0.04), 0 0.625rem 1.875rem -0.875rem rgba(0, 0, 0, 0.1)",
  "--shadow-card-hover": "0 0.125rem 0.25rem rgba(0, 0, 0, 0.05), 0 1.125rem 2.5rem -1rem rgba(0, 0, 0, 0.16)",
  "--shadow-pop": "0 0.125rem 0.375rem rgba(0, 0, 0, 0.05), 0 1.5rem 3rem -1.25rem rgba(0, 0, 0, 0.22)",
  "--shadow-thumb": "0 1px 0.125rem rgba(0, 0, 0, 0.06), 0 0.125rem 0.5rem -0.125rem rgba(0, 0, 0, 0.08)",
  // Helpers for the few places that were drawn with fixed colours.
  "--on-ink": "#ffffff",
  "--ink-hover": "#3a3a3c",
  "--chip-hover": "#ebe9e5",
  "--switch-off": "#e3e1dc",
  "--switch-on": "#1c1c1e",
  "--soft-tint": "rgba(29, 29, 31, 0.07)",
  "--glass-sheen": "rgba(255, 255, 255, 0.45)",
  "--glass-top": "rgba(255, 255, 255, 0.8)",
  "--glass-edge": "rgba(255, 255, 255, 0.5)",
  "--glass-shadow": "rgba(0, 0, 0, 0.18)",
};

const DARK: Record<string, string> = {
  "--color-bg": "#161618",
  "--color-surface-1": "#1f1f22",
  "--color-surface-2": "#2b2b2f",
  "--color-surface-elevated": "#26262a",
  "--color-surface-sunken": "#141416",
  "--color-border": "#2f2f33",
  "--color-border-strong": "#3d3d42",
  "--color-segment-track": "#2b2b2f",
  "--color-track": "#36363b",
  "--color-text-primary": "#f5f5f7",
  "--color-text-secondary": "#aeaeb2",
  "--color-text-tertiary": "#98989d",
  "--color-accent": "#f08a68",
  "--color-accent-tint": "#3b241b",
  "--color-accent-ink": "#ffb59c",
  "--color-warning": "#f29b6e",
  "--color-lavender": "#6e6a65",
  "--color-lavender-tint": "#2a2a2e",
  "--color-lavender-ink": "#c7c7cc",
  "--color-positive": "#4cc773",
  "--color-positive-tint": "#163020",
  "--color-negative": "#ff6b63",
  "--color-negative-tint": "#3b1a1c",
  "--color-surface-warm": "#f5f5f7",
  "--color-border-warm": "#2f2f33",
  "--color-series-sage": "#8e8e93",
  "--color-series-sand": "#636366",
  "--color-series-slate": "#aeaeb2",
  "--color-series-rose": "#48484a",
  "--color-series-stone": "#6e6a65",
  "--color-tier-prestige": "#636366",
  "--color-tier-select": "#7c7c80",
  "--color-tier-urban": "#8e8e93",
  "--color-tier-group": "#48484a",
  "--dept-fnb": "#f5f5f7",
  "--dept-rooms": "#d1d1d6",
  "--dept-pom": "#aeaeb2",
  "--dept-its": "#8e8e93",
  "--dept-sm": "#7c7c80",
  "--dept-ag": "#636366",
  "--dept-utilities": "#48484a",
  "--dept-capex": "#bdbdc2",
  "--dept-nonop": "#5a5a5e",
  "--shadow-card": "0 1px 0.125rem rgba(0, 0, 0, 0.3), 0 0.625rem 1.875rem -0.875rem rgba(0, 0, 0, 0.6)",
  "--shadow-card-hover": "0 0.125rem 0.25rem rgba(0, 0, 0, 0.35), 0 1.125rem 2.5rem -1rem rgba(0, 0, 0, 0.7)",
  "--shadow-pop": "0 0 0 1px rgba(255, 255, 255, 0.06), 0 1.5rem 3rem -1.25rem rgba(0, 0, 0, 0.8)",
  "--shadow-thumb": "0 1px 0.125rem rgba(0, 0, 0, 0.4)",
  "--on-ink": "#111113",
  "--ink-hover": "#d1d1d6",
  "--chip-hover": "#3a3a3f",
  "--switch-off": "#3a3a3c",
  "--switch-on": "#30d158",
  "--soft-tint": "rgba(255, 255, 255, 0.09)",
  "--glass-sheen": "rgba(255, 255, 255, 0.08)",
  "--glass-top": "rgba(255, 255, 255, 0.12)",
  "--glass-edge": "rgba(255, 255, 255, 0.07)",
  "--glass-shadow": "rgba(0, 0, 0, 0.6)",
};

const decl = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join("\n");

const PAGE_DARK = 'html:root:is([data-theme="dark"], [data-wallpaper="black"])';
const BOX = ':is([data-card], .info-surface)';
const POP = ':is([role="dialog"], [role="menu"], [role="listbox"], [role="tooltip"], .live-alert)';

const TONE_CSS = `
/* The page */
html:root {
${decl(LIGHT)}
}
${PAGE_DARK} {
${decl(DARK)}
}
html:root body, html:root ${BOX}, html:root ${POP} { color: var(--color-text-primary); }

/* Boxes: their own tone, from the mode and the box colour */
html:root:not([data-theme="dark"]):not([data-box="black"]) ${BOX} {
${decl(LIGHT)}
}
html:root:not([data-theme="dark"])[data-box="white"] ${BOX} {
  --color-surface-1: #ffffff;
  --color-surface-2: #f4f4f2;
  --color-track: #e9e8e4;
  --color-border: #e4e3df;
  --shadow-card: 0 0 0 1px #e4e3df, 0 1px 2px rgba(0, 0, 0, 0.04);
}
html:root:is([data-theme="dark"], [data-box="black"]) ${BOX} {
${decl(DARK)}
}
html:root:not([data-theme="dark"])[data-box="black"] ${BOX} {
  --color-surface-1: #161618;
  --color-surface-2: #26262a;
  --color-track: #333338;
  --color-border: #2c2c30;
}
html:root[data-theme="dark"][data-box="white"] ${BOX} {
  --color-surface-1: #2c2c2e;
  --color-surface-2: #3a3a3e;
  --color-track: #46464b;
  --color-border: #3d3d42;
}
html:root[data-theme="dark"][data-box="black"] ${BOX} {
  --color-surface-1: #0b0b0c;
  --color-surface-2: #1c1c1f;
  --color-track: #2a2a2e;
  --color-border: #26262a;
}
/* Black boxes on a black page get a hairline so they still read as boxes. */
html:root[data-box="black"]:is([data-wallpaper="black"], [data-theme="dark"]) ${BOX} {
  --shadow-card: 0 0 0 1px #2c2c30;
}

/* Menus, pop-ups and notifications follow the mode, not the wallpaper. */
html:root:not([data-theme="dark"]) ${POP} {
${decl(LIGHT)}
}

/* Wallpapers */
.backdrop::after { background: none !important; }
html:root[data-wallpaper="white"] { --page-bg: #ffffff; }
html:root[data-wallpaper="grey"] { --page-bg: #f2f1ee; }
html:root[data-wallpaper="black"] { --page-bg: #000000; }
html:root[data-theme="dark"][data-wallpaper="white"] { --page-bg: #121214; }
html:root[data-theme="dark"][data-wallpaper="grey"] { --page-bg: #1a1a1c; }
html:root .backdrop, html:root body { background: var(--page-bg) !important; }

/* Fixed colours, made to follow the tone they sit in */
.bg-text-primary.text-white, .text-white[aria-current="page"], .bg-text-primary > .bg-white { color: var(--on-ink) !important; }
.bg-text-primary > .bg-white { background: var(--on-ink) !important; }
.hover\\:bg-\\[\\#3a3a3c\\]:hover { background: var(--ink-hover) !important; }
.hover\\:bg-\\[\\#ebe9e5\\]:hover { background: var(--chip-hover) !important; }
.bg-\\[\\#e3e1dc\\] { background: var(--switch-off) !important; }
[role="switch"][aria-checked="true"].bg-text-primary, [role="switch"][aria-checked="true"] .bg-text-primary { background: var(--switch-on) !important; }
[data-hover-slider] { background: var(--soft-tint) !important; }
[data-segmented]:not([data-card] [data-segmented]):not(.info-surface [data-segmented]):not([role="dialog"] [data-segmented]) > [data-segmented-thumb] { background: var(--soft-tint) !important; }
.skeleton { background: linear-gradient(90deg, var(--color-surface-2) 25%, var(--color-track) 37%, var(--color-surface-2) 63%) !important; background-size: 400% 100% !important; }
html:root:is([data-theme="dark"], [data-box="black"]) .atmos-card { box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), 0 1.5rem 3rem -1.25rem rgba(0, 0, 0, 0.9) !important; }
`;

const CSS = `
/* Font: San Francisco on Apple devices (built in); Inter, its closest free
   match, everywhere else. SF can't be sent to other devices: Apple's licence. */
@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap");
:root {
  --font-display: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", system-ui, sans-serif;
  --font-sans: var(--font-display);
}
html body, html body :where(*:not(.font-mono):not(code):not(kbd):not(pre)) {
  font-family: var(--font-display);
}

/* Page titles: bigger, set tight, with less space before the first box.
   --page-header-h and --header-gap keep Overview's first row fitting the window. */
html:root { --page-header-h: 5.5rem; --header-gap: 0.75rem; }
html:root .page-header { margin-bottom: -0.25rem; }
@media (min-width: 640px) {
  html:root .page-title { font-size: 3.5rem; line-height: 1.05; letter-spacing: -0.035em; }
}
@media (min-width: 640px) and (max-height: 736px) {
  html:root { --page-header-h: 5rem; }
  html:root .page-title { font-size: 2.75rem; line-height: 1.05; }
}

/* Two weights only: regular and semibold. Big numbers drop their extra-light weight. */
.figure-hero, .figure-hero-long, .figure-hero-longer { font-weight: 400 !important; }
.font-medium { font-weight: 400 !important; }
.font-bold { font-weight: 600 !important; }

/* Sharp-edged boxes. Pills (search bar, buttons, avatars) keep their shape. */
[data-card],
.info-surface:not(.rounded-full) {
  border-radius: 0 !important;
}

/* Hover: a box comes forward. Small boxes lift and grow a little; boxes with
   charts or tables (whose pop-ups would shift if the box grew) lift by shadow. */
[data-card] {
  transition: transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
[data-card]:hover {
  box-shadow: 0 1.25rem 2.5rem -1rem rgba(0, 0, 0, 0.22), 0 0.25rem 0.75rem -0.25rem rgba(0, 0, 0, 0.08) !important;
}
[data-card]:hover:not(:has(.fixed, table, [data-column-chart], [role="img"], [role="dialog"], [role="menu"], [role="listbox"], [role="tooltip"])) {
  transform: translateY(-0.25rem) scale(1.015);
}
html[data-box-style="glass"] [data-card]:hover {
  box-shadow:
    inset 0 1px 0 var(--glass-top),
    inset 0 0 0 1px var(--glass-edge),
    0 1.25rem 2.5rem -1rem var(--glass-shadow) !important;
}
/* The ΛTMOS card on the Card Balance box: sways gently, tilts toward the
   pointer while hovered (obsidian-card.tsx sets --rx, --ry, --tx, --sx, --sy). */
@keyframes atmos-card-sway {
  0% { transform: perspective(56rem) rotateY(-7deg) rotateX(2deg) translateX(-0.375rem); }
  100% { transform: perspective(56rem) rotateY(7deg) rotateX(-2deg) translateX(0.375rem); }
}
@keyframes atmos-card-sheen {
  0% { background-position: 0% 0%; }
  100% { background-position: 100% 0%; }
}
.atmos-card {
  transition: transform 500ms cubic-bezier(0.2, 0.8, 0.2, 1);
  will-change: transform;
}
.atmos-card-stage[data-motion="on"] .atmos-card:not([data-hover]) {
  animation: atmos-card-sway 3.2s ease-in-out infinite alternate;
}
.atmos-card-stage[data-motion="on"] .atmos-card:not([data-hover]) .atmos-card-shine {
  background: linear-gradient(105deg, rgba(255, 255, 255, 0) 35%, rgba(255, 255, 255, 0.14) 50%, rgba(255, 255, 255, 0) 65%);
  background-size: 250% 100%;
  animation: atmos-card-sheen 3.2s ease-in-out infinite alternate;
}
.atmos-card-stage[data-motion="on"] .atmos-card[data-hover] {
  animation: none;
  transform: perspective(56rem) rotateY(var(--ry, 0deg)) rotateX(var(--rx, 0deg)) translateX(var(--tx, 0px)) scale(1.03);
  transition: transform 120ms ease-out;
}
.atmos-card-stage[data-motion="on"] .atmos-card[data-hover] .atmos-card-shine {
  background: radial-gradient(circle at var(--sx, 50%) var(--sy, 50%), rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0) 55%);
}
@media (prefers-reduced-motion: reduce) {
  .atmos-card, .atmos-card-shine { animation: none !important; transform: none !important; }
  [data-card] { transition: none !important; }
  [data-card]:hover { transform: none !important; }
}
.app-window {
  inset: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  background: transparent !important;
}

/* Top bar: no background of its own at the top of the page, so it is the
   wallpaper. Once the page scrolls (and content can pass under it) it takes
   the wallpaper's colour; on Dynamic it frosts the photo instead. */
.app-topbar::before {
  background: transparent !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  transition: background-color 200ms ease;
}
.app-topbar[data-scrolled]::before {
  background: var(--page-bg, #ffffff) !important;
}
@media (prefers-reduced-motion: reduce) {
  .app-topbar { transition: none !important; }
}

/* Tab bars that sit on the page itself (section sub-tabs like Transactions /
   Cards / Statements, and in-page tabs like Overview / Missing items): no
   track of their own, so they are the wallpaper, like the top menu. The
   selected tab is a soft dark tint, which reads on any wallpaper. Tab bars
   inside a box keep their track. */
[data-segmented]:not([data-card] [data-segmented]):not(.info-surface [data-segmented]):not([role="dialog"] [data-segmented]) {
  background: transparent !important;
  box-shadow: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}


/* Notifications slide in from the right edge, and back out when dismissed. */
@keyframes live-alert-in {
  0% { opacity: 0; transform: translateX(calc(100% + 1.5rem)); }
  60% { opacity: 1; }
  100% { opacity: 1; transform: translateX(0); }
}
@keyframes live-alert-out {
  0% { opacity: 1; transform: translateX(0); }
  100% { opacity: 0; transform: translateX(calc(100% + 1.5rem)); }
}
.live-alert { animation: live-alert-in 460ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.live-alert[data-leaving] { animation: live-alert-out 260ms cubic-bezier(0.4, 0, 1, 1) both; pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  .live-alert, .live-alert[data-leaving] { animation-duration: 1ms; }
}

/* Liquid glass boxes: see-through, blurred and lit along the top edge, like iOS. */
html[data-box-style="glass"] :is([data-card], .info-surface) {
  background-color: color-mix(in srgb, var(--color-surface-1) 65%, transparent) !important;
  background-image: linear-gradient(135deg, var(--glass-sheen) 0%, rgba(255, 255, 255, 0) 45%) !important;
  -webkit-backdrop-filter: blur(1.5rem) saturate(1.8);
  backdrop-filter: blur(1.5rem) saturate(1.8);
  box-shadow:
    inset 0 1px 0 var(--glass-top),
    inset 0 0 0 1px var(--glass-edge),
    0 0.5rem 2rem -0.75rem var(--glass-shadow) !important;
}

${TONE_CSS}
`;

export function AppearanceStyles() {
  return <style id="appearance-styles" dangerouslySetInnerHTML={{ __html: CSS }} />;
}
