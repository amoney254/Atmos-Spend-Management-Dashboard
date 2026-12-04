import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SpendContainer } from "@/components/overview/spend-container";
import { setPropertyScope } from "@/lib/stores/scope-store";

const track = () => document.querySelector(".spend-track") as HTMLElement;

describe("spend container", () => {
  beforeEach(() => {
    cleanup();
    sessionStorage.clear();
    setPropertyScope(null);
    navState.pathname = "/overview";
    navState.search = "";
  });

  it("is a two-page carousel switched by the arrow, the dots and the keyboard", () => {
    render(<SpendContainer />);
    const box = screen.getByTestId("spend-container");
    expect(box).toHaveAttribute("aria-roledescription", "carousel");
    expect(screen.getByRole("group", { name: "1 of 2" })).toBeInTheDocument();
    expect(document.querySelector('[aria-roledescription="slide"][aria-label="2 of 2"]')).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("heading", { name: "All spend" })).toBeInTheDocument();
    expect(track().dataset.page).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: /Next page: Top vendors/ }));
    expect(track().dataset.page).toBe("2");
    expect(screen.getByRole("heading", { name: "Top vendors" })).toBeInTheDocument();
    expect(sessionStorage.getItem("atmos.spend-page")).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: /Show page 1 of 2/ }));
    expect(track().dataset.page).toBe("1");

    fireEvent.keyDown(box, { key: "ArrowRight" });
    expect(track().dataset.page).toBe("2");
    fireEvent.keyDown(box, { key: "ArrowLeft" });
    expect(track().dataset.page).toBe("1");
  });

  it("switches on a horizontal trackpad swipe", () => {
    render(<SpendContainer />);
    const box = screen.getByTestId("spend-container");
    fireEvent.wheel(box, { deltaX: 80, deltaY: 2 });
    expect(track().dataset.page).toBe("2");
  });

  it("pages vendors five at a time on one fixed scale, disabled at the ends", () => {
    render(<SpendContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Next page/ }));
    const pager = screen.getByTestId("vendor-pager");
    const prev = within(pager).getByRole("button", { name: "Previous five vendors" });
    const next = within(pager).getByRole("button", { name: "Next five vendors" });
    expect(prev).toBeDisabled();
    expect(pager).toHaveTextContent(/^1–5 of \d+/);
    const rows = () => screen.getAllByTestId("vendor-row");
    const fractions = () => rows().map((r) => Number(r.parentElement!.querySelector("[data-hbar]")!.getAttribute("data-fraction")));
    expect(rows().map((r) => r.dataset.rank)).toEqual(["1", "2", "3", "4", "5"]);
    const first = fractions();
    expect(first[0]).toBe(1);
    const scaleMax = document.querySelector("[aria-label='Top vendors']")!.getAttribute("data-scale-max");

    fireEvent.click(next);
    expect(pager).toHaveTextContent(/^6–10 of/);
    expect(rows()[0].dataset.rank).toBe("6");
    expect(prev).toBeEnabled();
    // Paging never rescales: page 2's bars are no longer than #5's.
    expect(Math.max(...fractions())).toBeLessThanOrEqual(first[4]);
    expect(document.querySelector("[aria-label='Top vendors']")!.getAttribute("data-scale-max")).toBe(scaleMax);

    const total = Number(pager.textContent!.match(/of (\d+)/)![1]);
    for (let i = 0; i < total; i++) if (!next.hasAttribute("disabled")) fireEvent.click(next);
    expect(next).toBeDisabled();
    const lastStart = total - ((total - 1) % 5);
    expect(pager).toHaveTextContent(`${lastStart}–${total} of ${total}`);
    expect(rows()).toHaveLength(total - lastStart + 1);

    // Changing the period re-ranks, rescales and resets to 1–5, on the same page.
    fireEvent.click(screen.getByRole("tab", { name: "Day" }));
    expect(pager).toHaveTextContent(/^1–5 of/);
    expect(track().dataset.page).toBe("2");
    expect(document.querySelector("[aria-label='Top vendors']")!.getAttribute("data-scale-max")).not.toBe(scaleMax);
  });

  it("shows every vendor in a drawer whose search keeps true ranks", () => {
    render(<SpendContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Next page/ }));
    fireEvent.click(screen.getByRole("button", { name: "See all vendors" }));
    const list = screen.getByTestId("all-vendors");
    const total = Number(screen.getByTestId("vendor-pager").textContent!.match(/of (\d+)/)![1]);
    expect(within(list).getAllByTestId("vendor-row")).toHaveLength(total);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search vendors" }), { target: { value: "sysco" } });
    const hits = within(list).getAllByTestId("vendor-row");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((r) => /sysco/i.test(r.textContent ?? ""))).toBe(true);
    expect(Number(hits[0].dataset.rank)).toBeGreaterThanOrEqual(1);
    // The rank is the vendor's place in the full list, not in the results.
    const full = screen.getAllByTestId("vendor-row").filter((r) => !list.contains(r));
    const sysco = full.find((r) => /sysco/i.test(r.textContent ?? ""));
    if (sysco) expect(hits[0].dataset.rank).toBe(sysco.dataset.rank);
  });

  it("opens on Week, remembers the view for the session, and switches the legend on hover", () => {
    render(<SpendContainer />);
    expect(screen.getByRole("tab", { name: "Week" })).toHaveAttribute("aria-selected", "true");
    const legend = screen.getByTestId("spend-legend");
    expect(legend).toHaveTextContent(/Invoices \$[\d,]+\.\d{2}\s*· \d+%/);
    expect(legend).toHaveTextContent(/Card \$[\d,]+\.\d{2}\s*· \d+%/);
    const hits = document.querySelectorAll("[data-hit]");
    expect(hits).toHaveLength(13);
    fireEvent.mouseEnter(hits[3]);
    expect(legend).not.toHaveTextContent("%");
    expect(legend).toHaveTextContent(/–/);
    expect(screen.getByTestId("chart-tooltip")).toBeInTheDocument();
    fireEvent.mouseLeave(document.querySelector("[data-column-chart] [role=img]")!);
    expect(legend).toHaveTextContent("%");

    fireEvent.click(screen.getByRole("tab", { name: "Month" }));
    expect(sessionStorage.getItem("atmos.spend-view")).toBe("month");
  });

  it("moves between columns with the arrow keys when the chart has focus", () => {
    render(<SpendContainer />);
    const chart = document.querySelector("[data-column-chart] [role=img]") as HTMLElement;
    fireEvent.focus(chart);
    expect(document.querySelector("[data-hit][data-active]")).toBe(document.querySelectorAll("[data-hit]")[12]);
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(document.querySelector("[data-hit][data-active]")).toBe(document.querySelectorAll("[data-hit]")[11]);
    // The container stays on page 1: the chart keeps its arrows.
    expect(track().dataset.page).toBe("1");
  });

  it("draws each period as one stacked shape: invoices below, card above, no tracks", () => {
    render(<SpendContainer />);
    const bars = document.querySelectorAll("[data-column-chart] [data-bar]");
    expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars) {
      expect(bar.querySelectorAll("clipPath rect")).toHaveLength(1);
      const segs = [...bar.querySelectorAll("rect[data-segment]")];
      segs.forEach((r) => expect(r.hasAttribute("rx")).toBe(false));
      if (segs.length === 2) expect(Number(segs[1].getAttribute("data-start"))).toBeCloseTo(Number(segs[0].getAttribute("data-start")) + Number(segs[0].getAttribute("data-length")), 9);
    }
    expect(document.querySelectorAll("[data-gridline]")).toHaveLength(3);
    expect(document.querySelector("[data-testid=spend-container] .bg-track")).toBeNull();
  });

  it("opens on the Top vendor from the insight link", () => {
    navState.search = "spend-page=2&vendor=sysco";
    render(<SpendContainer />);
    expect(track().dataset.page).toBe("2");
    expect(screen.getAllByTestId("vendor-row").some((r) => /Sysco/.test(r.textContent ?? ""))).toBe(true);
  });
});
