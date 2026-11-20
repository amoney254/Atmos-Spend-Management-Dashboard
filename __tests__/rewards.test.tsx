import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { addTierRequest, canRequestTier, cashBackOf, requestStatusText, tierOf, tierUplift } from "@/lib/data/rewards";
import { CARD_TRANSACTIONS } from "@/lib/seed/card";
import { TIER_REQUESTS } from "@/lib/seed/tier-requests";
import { cardTxnsStore } from "@/lib/stores/card-store";
import { tierRequestsStore } from "@/lib/stores/rewards-store";
import { setPropertyScope } from "@/lib/stores/scope-store";
import { NAV_SECTIONS } from "@/components/layout/nav-config";
import { RewardsView } from "@/components/card/rewards-view";

const txn = (id: string) => CARD_TRANSACTIONS.find((t) => t.id === id)!;

describe("rewards: tiers and requests", () => {
  it("seeded requests cover approved, in review and stays-at-everything-else", () => {
    expect(TIER_REQUESTS.map((r) => [r.txnId, requestStatusText(r)])).toEqual([
      ["T-5101", "Approved · $6.38 added"],
      ["T-5103", "Approved · $4.13 added"],
      ["T-5102", "With Atmos for review"],
      ["T-5006", "Stays at Everything else"],
    ]);
    expect(TIER_REQUESTS.find((r) => r.txnId === "T-5006")?.reason).toBe("Gift cards don't qualify.");
    for (const r of TIER_REQUESTS.filter((x) => x.status === "approved")) expect(r.added).toBe(tierUplift(txn(r.txnId)));
  });

  it("an approved request moves the charge to Hotel operations and adds the difference", () => {
    const t = txn("T-5101");
    expect(tierOf(t)).toBe("everything-else");
    expect(tierOf(t, TIER_REQUESTS)).toBe("hotel-ops");
    expect(cashBackOf(t, TIER_REQUESTS)).toBeCloseTo(t.cashBack + 6.38, 2);
    expect(tierOf(txn("T-5102"), TIER_REQUESTS)).toBe("everything-else");
  });

  it("gates requests on the receipt, and new requests wait with Atmos", () => {
    const noReceipt = txn("T-5104");
    expect(canRequestTier(noReceipt, TIER_REQUESTS)).toEqual({ ok: false, reason: "needs-receipt", message: "Attach the receipt first" });
    expect(addTierRequest(TIER_REQUESTS, noReceipt, { category: "Guest amenities", note: "", requestedBy: "A", at: "x" }).ok).toBe(false);
    const withReceipt = { ...noReceipt, receipt: true };
    const r = addTierRequest(TIER_REQUESTS, withReceipt, { category: "Guest amenities", note: "Toothpaste", requestedBy: "A", at: "x" });
    expect(r.ok && r.request.status).toBe("review");
    expect(canRequestTier(txn("T-5102"), TIER_REQUESTS)).toMatchObject({ ok: false, reason: "already-requested" });
    expect(canRequestTier(CARD_TRANSACTIONS.find((t) => t.merchant === "Sysco")!, TIER_REQUESTS)).toMatchObject({ ok: false, reason: "not-eligible" });
  });
});

describe("Card › Rewards page", () => {
  beforeEach(() => {
    cleanup();
    cardTxnsStore.reset();
    tierRequestsStore.reset();
    setPropertyScope(null);
    navState.pathname = "/card/rewards";
    navState.search = "";
  });

  it("sits after Statements in the Card sub-nav", () => {
    const card = NAV_SECTIONS.find((s) => s.id === "card")!;
    expect(card.items.map((i) => i.label)).toEqual(["Transactions", "Cards", "Statements", "Rewards", "Analytics", "Card Policies"]);
  });

  it("never shows a cash back rate", () => {
    render(<RewardsView />);
    expect(document.body.textContent).not.toMatch(/\brates?\b|\d%\s*(cash )?back|earns \d/i);
    expect(screen.getByText("Cash back earned this year")).toBeInTheDocument();
  });

  it("attach the receipt, then send: the request stays with Atmos for review", () => {
    navState.search = "request=T-5104";
    render(<RewardsView />);
    const send = screen.getByRole("button", { name: "Attach the receipt first" });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Attach receipt/ }));
    fireEvent.change(screen.getByLabelText("What was it?"), { target: { value: "Guest amenities" } });
    fireEvent.click(screen.getByRole("button", { name: "Send for review" }));
    expect(tierRequestsStore.getState().find((r) => r.txnId === "T-5104")?.status).toBe("review");
  });
});
