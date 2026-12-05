"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "@/components/primitives/card";
import { DEFAULT_BOX, DEFAULT_BOX_STYLE, DEFAULT_THEME, DEFAULT_WALLPAPER, TONES, resolveDark, type BoxStyle, type ThemeChoice, type Tone } from "@/lib/appearance";
import { resetAppearance, setBox, setBoxStyle, setTheme, setWallpaper, useAppearance } from "@/lib/stores/appearance-store";

/** A choice drawn as a small picture with a label underneath. */
function Choice({ selected, onClick, label, isDefault, children }: { selected: boolean; onClick: () => void; label: string; isDefault?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex w-full flex-col gap-3 rounded-[0.75rem] p-2.5 text-left transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30",
        selected ? "shadow-[0_0_0_2px_var(--color-text-primary)]" : "shadow-[0_0_0_1px_var(--color-border-strong)] hover:shadow-[0_0_0_2px_var(--color-border-strong)]"
      )}
    >
      <span className="block h-20 overflow-hidden rounded-[0.5rem] shadow-[inset_0_0_0_1px_rgba(128,128,128,0.3)]" aria-hidden>
        {children}
      </span>
      <span className="flex items-center gap-1.5 text-[0.8125rem] text-text-primary">
        <span className={selected ? "font-semibold" : undefined}>{label}</span>
        {isDefault && <span className="text-[max(11px,0.75rem)] text-text-secondary">Default</span>}
        {selected && <Check size="0.8125rem" strokeWidth={2.5} className="ml-auto" aria-hidden />}
      </span>
    </button>
  );
}

function Row({ title, label, children }: { title: string; label: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      <div role="radiogroup" aria-label={label} className="mt-4 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3">
        {children}
      </div>
    </Card>
  );
}

/** A tiny page: the wallpaper with two boxes on it. */
function Mini({ page, box, glass }: { page: string; box: string; glass?: boolean }) {
  return (
    <span className="flex h-full gap-1.5 p-2.5" style={{ background: page }}>
      <span className="flex-[2]" style={glass ? { background: "linear-gradient(135deg, rgba(255,255,255,.55), rgba(255,255,255,.18))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.8), inset 0 0 0 1px rgba(255,255,255,.45)" } : { background: box }} />
      <span className="flex-1" style={glass ? { background: "linear-gradient(135deg, rgba(255,255,255,.55), rgba(255,255,255,.18))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.8), inset 0 0 0 1px rgba(255,255,255,.45)" } : { background: box }} />
    </span>
  );
}

const MODES: { key: ThemeChoice; label: string }[] = [
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
  { key: "auto", label: "Match computer" },
];
const STYLES: { key: BoxStyle; label: string }[] = [
  { key: "solid", label: "Solid" },
  { key: "glass", label: "Liquid glass" },
];

/** Settings › Appearance: mode, wallpaper, boxes and box style, saved in this browser. */
export function AppearancePanel() {
  const a = useAppearance();
  const dark = resolveDark(a.theme);
  const shade = (t: Tone) => {
    const x = TONES.find((o) => o.id === t) ?? TONES[0];
    return dark ? x.dark : x.box;
  };
  // Night versions: in dark mode the wallpapers are deep greys and black.
  const page = (t: Tone) => (dark ? ({ white: "#121214", grey: "#1A1A1C", black: "#000000" } as const)[t] : (TONES.find((o) => o.id === t) ?? TONES[0]).light);
  const changed = a.theme !== DEFAULT_THEME || a.wallpaper !== DEFAULT_WALLPAPER || a.box !== DEFAULT_BOX || a.boxStyle !== DEFAULT_BOX_STYLE;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[0.8125rem] text-text-secondary">Changes show straight away and are saved in this browser.</p>
        {changed && (
          <button type="button" onClick={resetAppearance} className="press rounded-full px-3 py-1.5 text-[0.8125rem] text-text-secondary shadow-[0_0_0_1px_var(--color-border-strong)] hover:text-text-primary">
            Reset to default
          </button>
        )}
      </div>

      <Row title="Mode" label="Mode">
        {MODES.map((m) => (
          <Choice key={m.key} selected={a.theme === m.key} onClick={() => setTheme(m.key)} label={m.label} isDefault={m.key === DEFAULT_THEME}>
            {m.key === "auto" ? (
              <span className="flex h-full">
                <span className="flex-1">
                  <Mini page="#FFFFFF" box="#EBEAE6" />
                </span>
                <span className="flex-1">
                  <Mini page="#121214" box="#1F1F22" />
                </span>
              </span>
            ) : (
              <Mini page={m.key === "dark" ? "#121214" : "#FFFFFF"} box={m.key === "dark" ? "#1F1F22" : "#EBEAE6"} />
            )}
          </Choice>
        ))}
      </Row>

      <Row title="Wallpaper" label="Wallpaper">
        {TONES.map((t) => (
          <Choice key={t.id} selected={a.wallpaper === t.id} onClick={() => setWallpaper(t.id)} label={t.label} isDefault={t.id === DEFAULT_WALLPAPER}>
            <span className="block h-full" style={{ background: page(t.id) }} />
          </Choice>
        ))}
      </Row>

      <Row title="Boxes" label="Box colour">
        {TONES.map((t) => (
          <Choice key={t.id} selected={a.box === t.id} onClick={() => setBox(t.id)} label={t.label} isDefault={t.id === DEFAULT_BOX}>
            <Mini page={page(a.wallpaper)} box={t.id === "black" ? (dark ? "#0E0E10" : "#161618") : shade(t.id)} />
          </Choice>
        ))}
      </Row>

      <Row title="Box style" label="Box style">
        {STYLES.map((s) => (
          <Choice key={s.key} selected={a.boxStyle === s.key} onClick={() => setBoxStyle(s.key)} label={s.label} isDefault={s.key === DEFAULT_BOX_STYLE}>
            {s.key === "glass" ? (
              <span className="relative block h-full" style={{ background: "linear-gradient(135deg, #d9d7d2 0%, #8e8c88 100%)" }}>
                <Mini page="transparent" box="" glass />
              </span>
            ) : (
              <Mini page={page(a.wallpaper)} box={a.box === "black" ? (dark ? "#0E0E10" : "#161618") : shade(a.box)} />
            )}
          </Choice>
        ))}
      </Row>
    </div>
  );
}
