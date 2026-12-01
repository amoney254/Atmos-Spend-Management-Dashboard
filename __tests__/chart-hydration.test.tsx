import { act } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ColumnChart, HBar } from "@/components/charts/bars";

const data = Array.from({ length: 13 }, (_, i) => ({
  key: `week-${i}`, label: `Week ${i + 1}`,
  segments: [{ value: i + 1, color: "orange" }],
  tooltip: { title: `Week ${i + 1}`, amount: "$100" },
}));

describe("chart hydration", () => {
  it.each([13.6, 20])("hydrates with a %spx browser root font and preserves hover", async (fontSize) => {
    const originalFont = document.documentElement.style.fontSize;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const container = document.createElement("div");
    document.body.append(container);
    const chart = <><ColumnChart data={data} scale heightRem={14} ariaLabel="Weekly spend" /><HBar segments={data[0].segments} /></>;
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      // The server uses a 16px fallback; the responsive browser font differs.
      document.documentElement.style.fontSize = "16px";
      container.innerHTML = renderToString(chart);
      document.documentElement.style.fontSize = `${fontSize}px`;
      await act(async () => { root = hydrateRoot(container, chart); });
      expect(errors.mock.calls).toEqual([]);
      const hit = container.querySelectorAll("[data-hit]")[5];
      fireEvent.mouseEnter(hit);
      expect(hit).toHaveAttribute("data-active", "true");
      expect(container.querySelector('[role="tooltip"]')).toHaveTextContent("Week 6");
      fireEvent.mouseLeave(container.querySelector('[role="img"]')!);
      expect(container.querySelector('[role="tooltip"]')).toBeNull();
    } finally {
      await act(async () => root?.unmount());
      container.remove();
      document.documentElement.style.fontSize = originalFont;
      errors.mockRestore();
    }
  });
});
