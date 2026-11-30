import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { CardsView } from "@/components/card/cards-view";
import { TransactionsView } from "@/components/card/transactions-view";
import { CardDetailView } from "@/components/card/card-detail-view";
import { CARDS, CARD_TRANSACTIONS, VIRTUAL_CARDS, OPERA_DECLINE } from "@/lib/seed/card";
import { cardsStore, cardTxnsStore } from "@/lib/stores/card-store";
import { toCents } from "@/lib/logic/money";

const tabCount = (name: RegExp) => within(screen.getByRole("combobox", { name: "Card list" })).getByRole("option", { name }).textContent?.match(/\((\d+)\)$/)?.[1];

describe("virtual cards", () => {
  beforeEach(() => {
    cleanup();
    cardsStore.reset();
    cardTxnsStore.reset();
    navState.pathname = "/card/cards";
    navState.search = "";
  });

  it("seeds about two dozen virtual cards of each kind", () => {
    expect(VIRTUAL_CARDS.length).toBeGreaterThanOrEqual(24);
    expect(VIRTUAL_CARDS.filter((c) => c.merchantLock?.merchantName === "Oracle Hospitality")).toHaveLength(7);
    expect(VIRTUAL_CARDS.filter((c) => c.merchantLock?.merchantName === "Mews Systems")).toHaveLength(5);
    const single = VIRTUAL_CARDS.filter((c) => c.type === "virtual-single-use");
    expect(single).toHaveLength(3);
    expect(single.filter((c) => c.status === "locked")).toHaveLength(1);
    expect(VIRTUAL_CARDS.find((c) => c.merchantLock?.merchantName === "Google Ads")).toMatchObject({ frequency: "usage-based", monthlyLimit: 18_000, allocation: { rule: "rooms" } });
  });

  it("Card list options count All, Physical and Virtual, and the Card type filter narrows them", () => {
    render(<CardsView />);
    const virtual = CARDS.filter((c) => c.type !== "physical").length;
    expect(tabCount(/^All/)).toBe(String(CARDS.length));
    expect(tabCount(/^Physical/)).toBe(String(CARDS.length - virtual));
    expect(tabCount(/^Virtual/)).toBe(String(virtual));
    cleanup();
    navState.search = "type=virtual-single-use";
    render(<CardsView />);
    expect(tabCount(/^All/)).toBe("3");
    expect(tabCount(/^Physical/)).toBe("0");
  });

  it("Transactions filtered to Virtual shows only virtual-card charges", () => {
    navState.pathname = "/card/transactions";
    navState.search = "cardType=virtual&range=90d";
    render(<TransactionsView />);
    const table = screen.getByRole("table", { name: "Card transactions" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(within(r).getByText("Virtual")).toBeInTheDocument();
  });

  it("the declined Opera Cloud charge at Midtown renders with its reason", () => {
    const t = CARD_TRANSACTIONS.find((x) => x.cardId === OPERA_DECLINE.cardId && x.status === "declined")!;
    expect(t).toMatchObject({ date: "2026-10-01", amount: 2_640, declineReason: "Over per-charge cap of $2,400.00" });
    navState.pathname = `/card/cards/${OPERA_DECLINE.cardId}`;
    render(<CardDetailView cardId={OPERA_DECLINE.cardId} />);
    expect(screen.getByText("Declined · Over per-charge cap of $2,400.00")).toBeInTheDocument();
    expect(screen.getAllByText("Per-charge cap").length).toBeGreaterThan(0);
  });

  it("allocated virtual-card charges split exactly to the cent", () => {
    const allocated = CARD_TRANSACTIONS.filter((t) => t.allocationSplits);
    expect(allocated.length).toBeGreaterThan(0);
    for (const t of allocated) {
      expect(t.propertyCode).toBe("GROUP");
      expect(t.allocationSplits).toHaveLength(12);
      expect(t.allocationSplits!.reduce((s, x) => s + toCents(x.amount), 0)).toBe(toCents(t.amount));
    }
  });

  it("virtual-card charges are coded from the card and carry vendor-email receipts", () => {
    for (const t of CARD_TRANSACTIONS.filter((x) => x.cardId.startsWith("VC-") && x.status !== "declined")) {
      const card = VIRTUAL_CARDS.find((c) => c.id === t.cardId)!;
      expect(t.glAccount).toBe(card.glAccount);
      expect(t.propertyCode).toBe(card.propertyCode);
      expect(t.receiptSource).toBe("vendor-email");
    }
  });
});
