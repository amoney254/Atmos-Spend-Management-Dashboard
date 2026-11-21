"use client";

import Image from "next/image";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardTitle } from "@/components/primitives/card";
import { SegmentedControl } from "@/components/primitives/segmented";
import { BACKDROPS } from "@/lib/photos";
import { WALLPAPERS, type Wallpaper, type WindowStyle } from "@/lib/appearance";
import { setWallpaper, setWindowStyle, useAppearance } from "@/lib/stores/appearance-store";
import type { Daypart } from "@/lib/daypart";

/** The wallpaper as a small swatch: a backdrop still, a color, a gradient, or the four dayparts for Dynamic. */
function Swatch({ w, className }: { w: Wallpaper; className?: string }) {
  if (w.kind === "photo") {
    const p = BACKDROPS[w.id as Daypart];
    return (
      <span className={cn("relative block overflow-hidden", className)} style={{ backgroundColor: p.averageColor }}>
        <Image src={p.src} alt="" fill sizes="160px" className="object-cover" />
      </span>
    );
  }
  if (w.kind === "dynamic") {
    return (
      <span className={cn("relative grid grid-cols-4 overflow-hidden", className)}>
        {(["morning", "day", "dusk", "night"] as Daypart[]).map((d) => (
          <span key={d} className="relative" style={{ backgroundColor: BACKDROPS[d].averageColor }}>
            <Image src={BACKDROPS[d].src} alt="" fill sizes="40px" className="object-cover" />
          </span>
        ))}
      </span>
    );
  }
  return <span className={cn("block", className)} style={{ background: w.css }} />;
}

function WallpaperOption({ w, selected }: { w: Wallpaper; selected: boolean }) {
  return (
    <li>
      <button type="button" role="radio" aria-checked={selected} onClick={() => setWallpaper(w.id)} className="group flex w-full flex-col items-center gap-2 rounded-[0.875rem] focus-visible:outline-none" data-wallpaper-option={w.id}>
        <span className={cn("relative block w-full rounded-[0.75rem] p-[0.1875rem] transition-shadow duration-150", selected ? "shadow-[0_0_0_2px_var(--color-text-primary)]" : "group-hover:shadow-[0_0_0_2px_var(--color-border-strong)] group-focus-visible:shadow-[0_0_0_2px_var(--color-text-primary)]")}>
          <Swatch w={w} className="aspect-[16/10] w-full rounded-[0.5625rem] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06)]" />
          {selected && (
            <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-text-primary text-white shadow-[0_0_0_2px_#fff]" aria-hidden>
              <Check size="0.75rem" strokeWidth={3} />
            </span>
          )}
        </span>
        <span className={cn("text-[max(11px,0.75rem)]", selected ? "font-medium text-text-primary" : "text-text-secondary")}>{w.label}</span>
      </button>
    </li>
  );
}

/** A small picture of the app window over the chosen wallpaper. */
function Preview({ w, windowStyle }: { w: Wallpaper; windowStyle: WindowStyle }) {
  const dark = w.dark;
  const canvas = windowStyle === "solid" ? "rgb(242 241 238 / .97)" : dark ? "rgb(242 241 238 / .73)" : "rgb(242 241 238 / .4)";
  const tile = windowStyle === "solid" ? "#fff" : "rgb(255 255 255 / .58)";
  return (
    <div className="relative aspect-[16/10] w-full max-w-[26.25rem] overflow-hidden rounded-[1.125rem] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06)]" aria-label={`Preview: ${w.label} wallpaper, ${windowStyle} window`} role="img">
      <Swatch w={w} className="absolute inset-0" />
      <div className="absolute inset-[7%] flex flex-col gap-[5%] rounded-[0.75rem] p-[4%] shadow-[0_0.75rem_1.875rem_-0.75rem_rgba(0,0,0,0.35)]" style={{ background: canvas }}>
        <div className="flex items-center justify-between">
          <span className="h-2 w-12 rounded-full bg-text-primary/80" />
          <span className="h-3 w-28 rounded-full" style={{ background: tile, boxShadow: windowStyle === "frosted" ? "inset 0 0 0 1px rgb(255 255 255 / .65)" : "0 0 0 1px rgba(0,0,0,.06)" }} />
        </div>
        <span className="h-3 w-24 rounded-full bg-text-primary/80" />
        <div className="grid flex-1 grid-cols-3 gap-[4%]">
          {[0, 1, 2].map((i) => (
            <span key={i} className="rounded-[0.5rem]" style={{ background: tile, boxShadow: windowStyle === "frosted" ? "inset 0 0 0 1px rgb(255 255 255 / .65)" : "0 1px 2px rgba(0,0,0,.06)" }} />
          ))}
        </div>
        <span className="h-[22%] rounded-[0.5rem] bg-white" />
      </div>
    </div>
  );
}

const GROUPS: { title: string; kinds: Wallpaper["kind"][] }[] = [
  { title: "Dynamic", kinds: ["dynamic"] },
  { title: "Photos", kinds: ["photo"] },
  { title: "Colors", kinds: ["color", "gradient"] },
];

/** Settings › Appearance: the wallpaper and the window, saved in this browser. */
export function AppearancePanel() {
  const { wallpaper, window: windowStyle } = useAppearance();
  const current = WALLPAPERS.find((w) => w.id === wallpaper) ?? WALLPAPERS[0];
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-6 lg:flex-row lg:items-center">
        <Preview w={current} windowStyle={windowStyle} />
        <div className="flex flex-col gap-3">
          <CardTitle>{current.label}</CardTitle>
          <p className="max-w-sm text-[0.8125rem] text-text-secondary">{current.kind === "dynamic" ? "Changes through the day with your clock: morning, day, dusk and night." : "Stays the same all day."} Saved in this browser.</p>
          <div className="flex flex-col gap-1.5">
            <span className="text-[max(11px,0.75rem)] text-text-secondary">Window</span>
            <SegmentedControl role="tablist" ariaLabel="Window" size="sm" className="self-start" active={windowStyle} onChange={(k) => setWindowStyle(k as WindowStyle)} segments={[{ key: "solid", label: "Solid" }, { key: "frosted", label: "Frosted" }]} />
            <span className="text-[max(11px,0.75rem)] text-text-tertiary">{windowStyle === "solid" ? "An opaque window, easiest to read." : "Lets the wallpaper show through the window. Tables and forms stay solid."}</span>
          </div>
        </div>
      </Card>
      <Card>
        <CardTitle>Wallpaper</CardTitle>
        <div role="radiogroup" aria-label="Wallpaper" className="mt-4 flex flex-col gap-6">
          {GROUPS.map((g) => (
            <section key={g.title} aria-label={g.title}>
              <h4 className="mb-3 text-[max(11px,0.75rem)] font-medium text-text-secondary">{g.title}</h4>
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
                {WALLPAPERS.filter((w) => g.kinds.includes(w.kind)).map((w) => (
                  <WallpaperOption key={w.id} w={w} selected={w.id === wallpaper} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Card>
    </div>
  );
}
