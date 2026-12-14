"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Drawer } from "@/components/primitives/drawer";
import { SegmentedControl } from "@/components/primitives/segmented";
import { toast } from "@/lib/stores/toast-store";
import { DEFAULT_LAYOUT, WIDGETS, WIDGET_BY_ID, displayFor, type WidgetId } from "./overview-widgets";

const KEY = "atmos.overview.layout.v2";
const OLD_KEY = "atmos.overview.layout";

export type Width = 4 | 8 | 12;
type Start = 0 | 4 | 8;
/** A box on the board: which box, how wide (columns of 12), and which third of the row it starts in. */
export type Placed = { id: WidgetId; cols: Width; col: Start; display?: string };

const SIZES: { key: string; label: string; cols: Width }[] = [
  { key: "4", label: "Small", cols: 4 },
  { key: "8", label: "Medium", cols: 8 },
  { key: "12", label: "Large", cols: 12 },
];

/** Controls inside a box that should never start a drag. */
const NO_DRAG = "input, select, textarea, [data-no-drag]";
/** How far the pointer moves before a press becomes a drag, in px. */
const DRAG_THRESHOLD = 6;
/** Pause between moves, so a box doesn't flip back and forth while the others slide. */
const MOVE_COOLDOWN = 220;

const clampStart = (col: number, cols: Width): Start => Math.max(0, Math.min(12 - cols, Math.round(col / 4) * 4)) as Start;

/** The starting layout: Card Balance on the left, Attention needed and Coming up stacked on the right. */
function defaultLayout(): Placed[] {
  return DEFAULT_LAYOUT.map((id) => ({ id, cols: WIDGET_BY_ID[id].cols, col: id === "attention" || id === "coming-up" ? 8 : 0 }));
}

function sameLayout(a: Placed[], b: Placed[]) {
  return a.length === b.length && a.every((p, i) => p.id === b[i].id && p.cols === b[i].cols && p.col === b[i].col && p.display === b[i].display);
}

function clean(list: Placed[]): Placed[] {
  const seen = new Set<WidgetId>();
  const out: Placed[] = [];
  for (const p of list) {
    if (!(p.id in WIDGET_BY_ID) || seen.has(p.id)) continue;
    seen.add(p.id);
    const cols: Width = p.cols === 4 || p.cols === 8 || p.cols === 12 ? p.cols : WIDGET_BY_ID[p.id].cols;
    out.push({ id: p.id, cols, col: clampStart(p.col ?? 0, cols), display: displayFor(p.id, p.display) });
  }
  // Shortcuts can't be removed: it holds "Add a box".
  if (!seen.has("shortcuts")) out.push({ id: "shortcuts", cols: 12, col: 0 });
  return out;
}

function readLayout(): Placed[] | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(raw)) return clean(raw.filter((p) => p && typeof p.id === "string"));
    // The first version saved only the order.
    const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? "null");
    if (Array.isArray(old)) {
      const defaults = new Map(defaultLayout().map((p) => [p.id, p]));
      return clean(old.filter((id): id is WidgetId => typeof id === "string" && id in WIDGET_BY_ID).map((id) => defaults.get(id) ?? { id, cols: WIDGET_BY_ID[id].cols, col: 0 }));
    }
    return null;
  } catch {
    return null;
  }
}

function writeLayout(list: Placed[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage blocked: the layout still works, it just won't be remembered.
  }
}

type DragState = {
  id: WidgetId;
  pointerId: number;
  startX: number;
  startY: number;
  grabX: number;
  grabY: number;
  x: number;
  y: number;
  active: boolean;
  lastMove: number;
  lastX: number;
  lastY: number;
};

/**
 * The Overview's boxes on a 12-column grid, like iOS widgets. Press and drag a box to move it,
 * up and down or into any third of a row, and the others slide into the space it leaves.
 * Right-click a box to resize it, change its display or delete it. "Add a box" opens a sidebar of boxes, each in Small (a
 * third of the width), Medium (two thirds) or Large (full width). The layout is remembered in
 * this browser.
 */
export function WidgetBoard({ render, addOpen, onAddOpenChange }: { render: (id: WidgetId, display: string) => React.ReactNode; addOpen: boolean; onAddOpenChange: (open: boolean) => void }) {
  const [layout, setLayout] = useState<Placed[]>(defaultLayout);
  const [dragging, setDragging] = useState<WidgetId | null>(null);
  const [sizes, setSizes] = useState<Partial<Record<WidgetId, Width>>>({});
  /** The right-click menu: which box, and where the pointer was. */
  const [menu, setMenu] = useState<{ id: WidgetId; x: number; y: number } | null>(null);
  /** The board's width and one row's height, read when "Add a box" opens, so previews are drawn at real size. */
  const [metrics, setMetrics] = useState<{ boardW: number; tileH: number; gap: number }>({ boardW: 1290, tileH: 250, gap: 16 });
  /** The box whose Change display sidebar is open. */
  const [restyling, setRestyling] = useState<WidgetId | null>(null);
  const layoutRef = useRef(layout);
  const boardRef = useRef<HTMLDivElement>(null);
  const outers = useRef(new Map<WidgetId, HTMLDivElement>());
  const inners = useRef(new Map<WidgetId, HTMLDivElement>());
  /** Where each box was just before the last layout change, for the slide animation. */
  const before = useRef(new Map<WidgetId, DOMRect>());
  const drag = useRef<DragState | null>(null);

  // Restore after mount so server and client render the same first frame.
  useEffect(() => {
    const saved = readLayout();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser storage
    if (saved) setLayout(saved);
  }, []);

  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);

  const snapshot = () => {
    const m = new Map<WidgetId, DOMRect>();
    const held = drag.current?.active ? drag.current.id : null;
    // The box being dragged starts its slide from where it is on screen, not from its old slot.
    for (const [id, el] of outers.current) m.set(id, (id === held ? inners.current.get(id) ?? el : el).getBoundingClientRect());
    before.current = m;
  };

  const change = (next: Placed[], save: boolean) => {
    snapshot();
    layoutRef.current = next;
    setLayout(next);
    if (save) writeLayout(next);
  };

  /** Keeps the dragged box under the pointer, wherever its slot is now. */
  const followPointer = () => {
    const d = drag.current;
    if (!d?.active) return;
    const outer = outers.current.get(d.id);
    const inner = inners.current.get(d.id);
    if (!outer || !inner) return;
    const r = outer.getBoundingClientRect();
    inner.style.transform = `translate(${d.x - d.grabX - r.left}px, ${d.y - d.grabY - r.top}px) scale(1.015)`;
  };

  // Slide every box from where it was to where it is now (FLIP).
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = new Map();
    for (const [id, outer] of outers.current) {
      const old = prev.get(id);
      const inner = inners.current.get(id);
      if (!old || !inner || (drag.current?.active && drag.current.id === id)) continue;
      const now = outer.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (!dx && !dy) continue;
      inner.style.transition = "none";
      inner.style.transform = `translate(${dx}px, ${dy}px)`;
      void inner.getBoundingClientRect();
      inner.style.transition = "transform 280ms var(--ease-out)";
      inner.style.transform = "";
    }
    followPointer();
  }, [layout]);

  /**
   * Where the dragged box would go with the pointer here: the third of the row its left edge is
   * nearest, and its place in reading order among the other boxes (above, or level with and to
   * the left of, the pointer comes first).
   */
  const proposal = (d: DragState): Placed[] | null => {
    const board = boardRef.current;
    const current = layoutRef.current;
    const me = current.find((p) => p.id === d.id);
    if (!board || !me) return null;
    const g = board.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(board).columnGap) || 16;
    const unit = (g.width + gap) / 12;
    const left = d.x - d.grabX - g.left;
    const col = clampStart(left / unit, me.cols);

    const others = current
      .filter((p) => p.id !== d.id)
      .map((p) => ({ p, r: outers.current.get(p.id)!.getBoundingClientRect() }))
      .filter((o) => o.r)
      .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
    let at = 0;
    for (const o of others) {
      const above = o.r.bottom <= d.y;
      const level = o.r.top <= d.y && o.r.bottom > d.y;
      // Level with the pointer: it comes first if its middle is left of the pointer.
      if (above || (level && o.r.left + o.r.width / 2 < d.x)) at += 1;
    }
    const next = others.map((o) => o.p);
    next.splice(at, 0, { ...me, col });
    return next;
  };

  /** The window listeners for the press in progress, so they can be taken off again. */
  const listening = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null>(null);

  const detach = () => {
    const l = listening.current;
    if (!l) return;
    window.removeEventListener("pointermove", l.move);
    window.removeEventListener("pointerup", l.up);
    window.removeEventListener("pointercancel", l.up);
    listening.current = null;
  };

  // Take the listeners off if the page goes away mid-drag.
  useEffect(() => () => detach(), []);

  const handleMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.active) {
      if (Math.hypot(d.x - d.startX, d.y - d.startY) < DRAG_THRESHOLD) return;
      d.active = true;
      setDragging(d.id);
      document.body.style.userSelect = "none";
      document.body.style.cursor = "grabbing";
      const inner = inners.current.get(d.id);
      if (inner) inner.style.transition = "none";
    }
    e.preventDefault();
    followPointer();

    // Wait for the last move to settle, and for the pointer to travel a little, before moving again.
    const now = performance.now();
    if (now - d.lastMove < MOVE_COOLDOWN || (d.lastMove && Math.hypot(d.x - d.lastX, d.y - d.lastY) < 12)) return;
    const next = proposal(d);
    if (!next || sameLayout(next, layoutRef.current)) return;
    d.lastMove = now;
    d.lastX = d.x;
    d.lastY = d.y;
    change(next, false);
  };

  const handleUp = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    detach();
    if (!d.active) {
      drag.current = null;
      return;
    }
    // Wherever the pointer ended up wins, even if it let go during the pause between moves.
    d.x = e.clientX;
    d.y = e.clientY;
    const final = proposal(d);
    if (final && !sameLayout(final, layoutRef.current)) change(final, false);
    drag.current = null;
    // Settle into the slot, then save.
    const inner = inners.current.get(d.id);
    if (inner) {
      inner.style.transition = "transform 220ms var(--ease-out)";
      inner.style.transform = "";
    }
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    setDragging(null);
    writeLayout(layoutRef.current);
    // A drag that ends over a link or button shouldn't also click it.
    const stop = (ev: MouseEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
  };

  const onPointerDown = (e: React.PointerEvent, id: WidgetId) => {
    // Mouse and pen only: on touch screens a press-and-move should still scroll the page.
    if (e.button !== 0 || e.pointerType === "touch") return;
    if ((e.target as HTMLElement).closest(NO_DRAG)) return;
    const outer = outers.current.get(id);
    if (!outer) return;
    detach();
    const r = outer.getBoundingClientRect();
    drag.current = { id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, grabX: e.clientX - r.left, grabY: e.clientY - r.top, x: e.clientX, y: e.clientY, active: false, lastMove: 0, lastX: e.clientX, lastY: e.clientY };
    const l = { move: (ev: PointerEvent) => handleMove(ev), up: (ev: PointerEvent) => handleUp(ev) };
    listening.current = l;
    window.addEventListener("pointermove", l.move);
    window.addEventListener("pointerup", l.up);
    window.addEventListener("pointercancel", l.up);
  };

  const resize = (id: WidgetId, cols: Width) => {
    change(
      layoutRef.current.map((p) => (p.id === id ? { ...p, cols, col: clampStart(p.col, cols) } : p)),
      true
    );
  };

  const setDisplay = (id: WidgetId, display: string) => {
    change(
      layoutRef.current.map((p) => (p.id === id ? { ...p, display } : p)),
      true
    );
    const label = WIDGET_BY_ID[id].displays.find((x) => x.key === display)?.label ?? display;
    toast(`${WIDGET_BY_ID[id].name} now shows ${label.toLowerCase()}.`);
  };

  // The menu closes on Escape, a scroll or a resize.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  const remove = (id: WidgetId) => {
    change(
      layoutRef.current.filter((p) => p.id !== id),
      true
    );
    toast(`Removed ${WIDGET_BY_ID[id].name}.`);
  };

  const add = (id: WidgetId) => {
    const cols = sizes[id] ?? WIDGET_BY_ID[id].cols;
    change([...layoutRef.current, { id, cols, col: 0, display: displayFor(id) }], true);
    toast(`Added ${WIDGET_BY_ID[id].name}.`);
    requestAnimationFrame(() => outers.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const reset = () => {
    change(defaultLayout(), true);
    toast("Boxes reset.");
  };

  useLayoutEffect(() => {
    if (!addOpen || !boardRef.current) return;
    const board = boardRef.current;
    const gap = parseFloat(getComputedStyle(board).columnGap) || 16;
    const one = board.querySelector<HTMLElement>('[data-rows="1"]');
    const two = board.querySelector<HTMLElement>('[data-rows="2"]');
    const tileH = one ? one.offsetHeight : two ? (two.offsetHeight - gap) / 2 : 250;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measured from the page when the sidebar opens
    setMetrics({ boardW: board.offsetWidth, tileH: tileH || 250, gap });
  }, [addOpen]);

  const onBoard = new Set(layout.map((p) => p.id));
  const available = WIDGETS.filter((w) => !onBoard.has(w.id));

  return (
    <>
      <div ref={boardRef} className="overview-board grid grid-cols-1 gap-4 lg:grid-cols-12">
        {layout.map((p) => {
          const w = WIDGET_BY_ID[p.id];
          const isDragging = dragging === p.id;
          return (
            <div
              key={p.id}
              ref={(el) => {
                if (el) outers.current.set(p.id, el);
                else outers.current.delete(p.id);
              }}
              data-widget={p.id}
              data-rows={w.rows}
              data-cols={p.cols}
              // Column placement only applies on wide screens (see .overview-widget in globals.css).
              style={{ "--col-start": p.col + 1, "--col-span": p.cols } as React.CSSProperties}
              className={cn("overview-widget group relative min-w-0 focus-within:z-10 lg:[grid-column:var(--col-start)/span_var(--col-span)]", isDragging ? "z-40" : "")}
              onPointerDown={(e) => onPointerDown(e, p.id)}
              onDragStart={(e) => e.preventDefault()}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ id: p.id, x: e.clientX, y: e.clientY });
              }}
            >
              <div
                ref={(el) => {
                  if (el) inners.current.set(p.id, el);
                  else inners.current.delete(p.id);
                }}
                className={cn("lg:h-full", isDragging ? "cursor-grabbing drop-shadow-[0_1.25rem_1.75rem_rgba(0,0,0,0.16)]" : "lg:cursor-grab")}
              >
                {render(p.id, displayFor(p.id, p.display))}
              </div>
            </div>
          );
        })}
      </div>

      <Drawer open={addOpen} onClose={() => onAddOpenChange(false)} width={680} title="Add a box" subtitle="Pick a size, then add. Drag a box to move it; right-click a box to resize, restyle or delete it.">
        {available.length === 0 ? (
          <p className="text-[0.8125rem] text-text-tertiary">Every box is already on your Overview.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Boxes you can add">
            {available.map((w) => {
              const size = sizes[w.id] ?? w.cols;
              return (
                <li key={w.id} className="rounded-[1rem] bg-surface-2 p-4">
                  <span className="block text-[0.8125rem] font-semibold text-text-primary">{w.name}</span>
                  <span className="mt-0.5 block text-[max(11px,0.75rem)] leading-snug text-text-secondary">{w.description}</span>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <SegmentedControl
                      size="sm"
                      ariaLabel={`${w.name} size`}
                      active={String(size)}
                      onChange={(k) => setSizes((s) => ({ ...s, [w.id]: Number(k) as Width }))}
                      segments={SIZES.map((s) => ({ key: s.key, label: s.label, ariaLabel: `${s.label}, ${s.cols === 4 ? "a third of the width" : s.cols === 8 ? "two thirds of the width" : "full width"}` }))}
                    />
                    <button
                      type="button"
                      onClick={() => add(w.id)}
                      aria-label={`Add ${w.name}`}
                      className="press inline-flex h-8 shrink-0 items-center rounded-full bg-text-primary px-4 text-[0.8125rem] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
                    >
                      Add
                    </button>
                  </div>
                  <BoxPreview cols={size} rows={w.rows} metrics={metrics} label={`Preview of ${w.name}, ${SIZES.find((x) => x.cols === size)?.label}`}>
                    {render(w.id, displayFor(w.id))}
                  </BoxPreview>
                </li>
              );
            })}
          </ul>
        )}
        {/* Up here rather than in a footer, where the floating Ask ΛTMOS button would cover it. */}
        <button type="button" onClick={reset} className="press mt-5 inline-flex h-9 items-center rounded-full bg-surface-2 px-4 text-[0.8125rem] text-text-primary hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30">
          Reset to default
        </button>
      </Drawer>

      {menu && <BoxMenu menu={menu} placed={layout.find((p) => p.id === menu.id)} onClose={() => setMenu(null)} onResize={resize} onDisplay={(id) => setRestyling(id)} onDelete={remove} />}

      <Drawer open={restyling !== null} onClose={() => setRestyling(null)} title="Change display" subtitle={restyling ? `How ${WIDGET_BY_ID[restyling].name} looks. Pick one to switch.` : undefined} width={560}>
        {restyling && (
          <ul className="flex flex-col gap-3" aria-label="Display options">
            {WIDGET_BY_ID[restyling].displays.map((opt) => {
              const current = displayFor(restyling, layout.find((p) => p.id === restyling)?.display) === opt.key;
              return (
                <li
                  key={opt.key}
                  className={cn("card-lift relative rounded-[1.125rem] bg-surface-2 p-3 focus-within:ring-2 focus-within:ring-text-primary/30", current && "ring-2 ring-text-primary")}
                >
                  <span className="flex items-baseline justify-between gap-3 px-1">
                    <span className="text-[0.8125rem] font-semibold text-text-primary">{opt.label}</span>
                    {current && <span className="text-[max(11px,0.75rem)] text-text-tertiary">Showing now</span>}
                  </span>
                  <span className="mt-0.5 block px-1 text-[max(11px,0.75rem)] leading-snug text-text-secondary">{opt.description}</span>
                  {/* A live, non-interactive preview of the box in this display. */}
                  <div className="mt-3 h-[14rem] overflow-hidden rounded-[1rem] [&>*]:h-full" inert aria-hidden>
                    <div className="pointer-events-none h-full">{render(restyling, opt.key)}</div>
                  </div>
                  {/* The whole option is the button; it sits over the preview rather than around it. */}
                  <button
                    type="button"
                    aria-pressed={current}
                    aria-label={`Show ${WIDGET_BY_ID[restyling].name} as ${opt.label}`}
                    onClick={() => {
                      setDisplay(restyling, opt.key);
                      setRestyling(null);
                    }}
                    className="absolute inset-0 rounded-[1.125rem] focus-visible:outline-none"
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Drawer>
    </>
  );
}

/** The right-click menu on a box: size, change display, delete. */
function BoxMenu({
  menu,
  placed,
  onClose,
  onResize,
  onDisplay,
  onDelete,
}: {
  menu: { id: WidgetId; x: number; y: number };
  placed: Placed | undefined;
  onClose: () => void;
  onResize: (id: WidgetId, cols: Width) => void;
  onDisplay: (id: WidgetId) => void;
  onDelete: (id: WidgetId) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const w = WIDGET_BY_ID[menu.id];
  // Keep the menu on screen near the pointer.
  const left = Math.min(menu.x, (typeof window === "undefined" ? 1200 : window.innerWidth) - 232);
  const top = Math.min(menu.y, (typeof window === "undefined" ? 800 : window.innerHeight) - 220);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[role=menuitemradio][aria-checked=true], [role=menuitem]")?.focus();
  }, []);
  const item = "flex w-full items-center justify-between gap-3 rounded-[0.625rem] px-3 py-2 text-left text-[0.8125rem] transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <>
      <div
        className="fixed inset-0 z-[60]"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
        aria-hidden
      />
      <div ref={ref} role="menu" aria-label={`${w.name} options`} className="fixed z-[61] w-[14rem] animate-drop-in rounded-[1.125rem] bg-surface-elevated p-1.5 shadow-pop" style={{ left, top }}>
        <p className="px-3 pb-1 pt-1.5 text-[max(11px,0.75rem)] text-text-tertiary">{w.name}</p>
        <div className="px-3 py-1.5">
          <p className="text-[0.8125rem] text-text-primary">Size</p>
          <div className="mt-1.5 flex gap-1" role="group" aria-label="Size">
            {SIZES.map((sz) => {
              const on = placed?.cols === sz.cols;
              return (
                <button
                  key={sz.key}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => {
                    onResize(menu.id, sz.cols);
                    onClose();
                  }}
                  className={cn(
                    "press h-7 flex-1 rounded-full text-[max(11px,0.75rem)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30",
                    on ? "bg-text-primary text-white" : "bg-surface-2 text-text-secondary hover:text-text-primary"
                  )}
                >
                  {sz.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="my-1 h-px bg-border" />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onDisplay(menu.id);
            onClose();
          }}
          className={cn(item, "text-text-primary")}
        >
          Change display
          <ChevronRight size="0.875rem" className="text-text-tertiary" aria-hidden />
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={!w.removable}
          title={w.removable ? undefined : `${w.name} can't be deleted: it holds Add a box.`}
          onClick={() => {
            onDelete(menu.id);
            onClose();
          }}
          className={cn(item, "text-negative")}
        >
          Delete
        </button>
      </div>
    </>
  );
}

/**
 * A box drawn at the size it would have on the Overview, then shrunk to fit the sidebar, so
 * Small, Medium and Large show their real proportions. Not interactive.
 */
function BoxPreview({ cols, rows, metrics, label, children }: { cols: Width; rows: 0 | 1 | 2; metrics: { boardW: number; tileH: number; gap: number }; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const realW = ((metrics.boardW + metrics.gap) * cols) / 12 - metrics.gap;
  // Boxes that grow with their content are shown at about one row and a half, cut off below.
  const realH = rows === 2 ? metrics.tileH * 2 + metrics.gap : rows === 1 ? metrics.tileH : metrics.tileH * 1.5;
  const scale = room ? Math.min(1, room / realW) : 0;
  return (
    <div ref={ref} className="mt-3" role="img" aria-label={label}>
      <div className="overflow-hidden rounded-[1.375rem]" style={{ width: realW * scale, height: realH * scale }} inert aria-hidden>
        {scale > 0 && (
          <div className={cn("pointer-events-none origin-top-left", rows !== 0 && "[&>*]:h-full")} style={{ width: realW, height: rows === 0 ? undefined : realH, transform: `scale(${scale})` }}>
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
