import "./test-utils";
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { CARDS, CARD_TRANSACTIONS, CARD_STATEMENTS, OPEN_STATEMENT_ID } from "@/lib/seed/card";
import { cardCycleSpend, cardDepartmentSpend, departmentSpend } from "@/lib/data/card";
import { cardColorField, cellCounts, deptShares, FIELD_COLS, FIELD_ROWS } from "@/lib/card-art";
import { CardFace, CardThumb } from "@/components/card/card-face";

const periodStart = CARD_STATEMENTS.find((s) => s.id === OPEN_STATEMENT_ID)!.periodStart;
const round = (n: number) => Math.round(n * 100) / 100;

describe("Atmos card colored by spend", () => {
  afterEach(cleanup);

  it("department shares sum to each card's cycle spend, without declined charges", () => {
    for (const card of CARDS) {
      const parts = Object.values(cardDepartmentSpend(card, CARD_TRANSACTIONS, periodStart));
      expect(round(parts.reduce((a, b) => a + b, 0))).toBeCloseTo(cardCycleSpend(card, CARD_TRANSACTIONS, periodStart), 2);
    }
    const declined = CARD_TRANSACTIONS.find((t) => t.status === "declined")!;
    expect(departmentSpend([declined])).toEqual({});
  });

  it("a card with zero spend renders the plain white face", () => {
    const { container } = render(<CardFace cardId="C-00" spend={{}} name="Dana Whitfield" last4="3125" />);
    expect(container.querySelector("[data-blooms]")).toHaveAttribute("data-blooms", "0");
    expect(container.textContent).toContain("ΛTMOS");
    expect(cardColorField("C-00", {})).toBeNull();
    const thumb = render(<CardThumb cardId="C-00" spend={{}} />);
    expect(thumb.container.querySelector("[data-blooms]")).toHaveAttribute("data-blooms", "0");
  });

  it("the color layout is deterministic: identical across two renders and on the server", () => {
    const spend = { fnb: 6200, rooms: 1800, pom: 400 };
    expect(cardColorField("C-01", spend)).toEqual(cardColorField("C-01", spend));
    expect(cardColorField("C-01", spend)).not.toEqual(cardColorField("C-02", spend));
    const a = renderToString(<CardFace cardId="C-01" spend={spend} name="A" last4="1111" />);
    const b = renderToString(<CardFace cardId="C-01" spend={spend} name="A" last4="1111" />);
    expect(a).toBe(b);
  });

  it("colors each department in proportion to its share of spend, every department visible", () => {
    const total = FIELD_COLS * FIELD_ROWS;
    for (const card of CARDS) {
      const spend = cardDepartmentSpend(card, CARD_TRANSACTIONS, periodStart);
      const field = cardColorField(card.id, spend);
      const shares = deptShares(spend);
      if (!shares.length) {
        expect(field).toBeNull();
        continue;
      }
      expect(field!.cells).toHaveLength(total);
      for (const s of shares) {
        const own = field!.cells.filter((d) => d === s.dept).length / total;
        // Within one cell (2.5%) of its share; a tiny share still gets one cell so it stays visible.
        expect(Math.abs(own - s.share)).toBeLessThanOrEqual(1 / total + 1e-9);
        expect(own).toBeGreaterThan(0);
      }
      const counts = shares.map((s) => field!.cells.filter((d) => d === s.dept).length);
      for (let i = 1; i < counts.length; i++) expect(counts[i - 1]).toBeGreaterThanOrEqual(counts[i]);
    }
    expect(cellCounts(deptShares({ fnb: 9000, rooms: 600, its: 25 }), 40)).toEqual([37, 2, 1]);
  });

  it("frozen cards desaturate and closed cards go plain white", () => {
    const frozen = render(<CardFace cardId="C-01" spend={{ fnb: 100 }} name="A" last4="1" state="frozen" />);
    expect(frozen.container.querySelector("[data-state]")).toHaveClass("saturate-[0.15]");
    cleanup();
    const closed = render(<CardFace cardId="C-01" spend={{ fnb: 100 }} name="A" last4="1" state="closed" />);
    expect(closed.container.querySelector("[data-blooms]")).toHaveAttribute("data-blooms", "0");
  });
});
