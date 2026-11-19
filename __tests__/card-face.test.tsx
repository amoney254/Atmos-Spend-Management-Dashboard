import "./test-utils";
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { CARDS, CARD_TRANSACTIONS, CARD_STATEMENTS, OPEN_STATEMENT_ID } from "@/lib/seed/card";
import { cardCycleSpend, cardDepartmentSpend, departmentSpend } from "@/lib/data/card";
import { cardBlooms, deptShares } from "@/lib/card-art";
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
    const thumb = render(<CardThumb cardId="C-00" spend={{}} />);
    expect(thumb.container.querySelector("[data-blooms]")).toHaveAttribute("data-blooms", "0");
  });

  it("bloom positions are deterministic: identical across two renders and on the server", () => {
    const spend = { fnb: 6200, rooms: 1800, pom: 400 };
    expect(cardBlooms("C-01", spend)).toEqual(cardBlooms("C-01", spend));
    expect(cardBlooms("C-01", spend)).not.toEqual(cardBlooms("C-02", spend));
    const a = renderToString(<CardFace cardId="C-01" spend={spend} name="A" last4="1111" />);
    const b = renderToString(<CardFace cardId="C-01" spend={spend} name="A" last4="1111" />);
    expect(a).toBe(b);
  });

  it("keeps every department visible and gives a dominant share a second bloom", () => {
    const blooms = cardBlooms("C-07", { fnb: 9000, rooms: 600, its: 25 });
    expect(new Set(blooms.map((b) => b.dept))).toEqual(new Set(["fnb", "rooms", "its"]));
    expect(blooms.filter((b) => b.dept === "fnb")).toHaveLength(2);
    expect(Math.min(...blooms.map((b) => b.size))).toBeGreaterThanOrEqual(21);
    expect(deptShares({ fnb: 9000, rooms: 600, its: 25 })[0].dept).toBe("fnb");
  });

  it("frozen cards desaturate and closed cards go plain white", () => {
    const frozen = render(<CardFace cardId="C-01" spend={{ fnb: 100 }} name="A" last4="1" state="frozen" />);
    expect(frozen.container.querySelector("[data-state]")).toHaveClass("saturate-[0.15]");
    cleanup();
    const closed = render(<CardFace cardId="C-01" spend={{ fnb: 100 }} name="A" last4="1" state="closed" />);
    expect(closed.container.querySelector("[data-blooms]")).toHaveAttribute("data-blooms", "0");
  });
});
