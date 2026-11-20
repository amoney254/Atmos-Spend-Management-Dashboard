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

  it("pages vendors two at a time, disabled at the ends, and keeps the view between pages", () => {
    render(<SpendContainer />);
    fireEvent.click(screen.getByRole("button", { name: /Next page/ }));
    const pager = screen.getByTestId("vendor-pager");
    const prev = within(pager).getByRole("button", { name: "Previous two vendors" });
    const next = within(pager).getByRole("button", { name: "Next two vendors" });
    expect(prev).toBeDisabled();
    expect(pager).toHaveTextContent(/^1–2 of \d+/);
    const rows = () => screen.getAllByTestId("vendor-row").map((r) => r.textContent);
    const first = rows();
    expect(first[0]).toMatch(/^#1/);
    fireEvent.click(next);
    expect(pager).toHaveTextContent(/3–4 of/);
    expect(rows()[0]).toMatch(/^#3/);
    expect(prev).toBeEnabled();
    const total = Number(pager.textContent!.match(/of (\d+)/)![1]);
    for (let i = 0; i < total; i++) if (!next.hasAttribute("disabled")) fireEvent.click(next);
    expect(next).toBeDisabled();
    // Changing the range re-ranks and resets to 1–2, on the same page.
    fireEvent.click(screen.getByRole("tab", { name: "Week" }));
    expect(pager).toHaveTextContent(/^1–2 of/);
    expect(track().dataset.page).toBe("2");
  });

  it("opens on the Top vendor from the insight link", () => {
    navState.search = "spend-page=2&vendor=sysco";
    render(<SpendContainer />);
    expect(track().dataset.page).toBe("2");
    expect(screen.getAllByTestId("vendor-row").some((r) => /Sysco/.test(r.textContent ?? ""))).toBe(true);
  });
});
