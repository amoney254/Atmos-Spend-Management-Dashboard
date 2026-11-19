import "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { SyncStatusView } from "@/components/accounting/accounting-views";
import { billsStore } from "@/lib/stores/billpay-store";
import { buildJournal } from "@/lib/data/journal";
import { BILLS } from "@/lib/seed/bills";
import { CARD_TRANSACTIONS, CARD_STATEMENTS } from "@/lib/seed/card";
import { loansFromBills } from "@/lib/data/flexpay";

describe("Sync Status", () => {
  beforeEach(() => {
    cleanup();
    billsStore.reset();
  });

  it("shows no failed items and no Failed tile", () => {
    const { container } = render(<SyncStatusView />);
    expect(screen.queryByText(/^Failed$/i)).not.toBeInTheDocument();
    expect(screen.queryAllByTestId("sync-failure")).toHaveLength(0);
    expect(container.textContent).not.toMatch(/failed|couldn't post|not mapped/i);
    for (const label of ["Posted today", "Posted this month", "Pending sync", "Last sync"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByText("4 min ago")).toBeInTheDocument();
  });

  it("lists 0–5 pending lines, each queued for the next sync", () => {
    render(<SyncStatusView />);
    const pending = screen.queryAllByTestId("pending-line");
    expect(pending.length).toBeLessThanOrEqual(5);
    for (const p of pending) expect(within(p).getByText("Queued · next sync in 11 min")).toBeInTheDocument();
  });

  it("every posted line has a Sage Intacct document and a posting time", () => {
    const journal = buildJournal(BILLS, loansFromBills(BILLS), CARD_TRANSACTIONS, CARD_STATEMENTS);
    expect(journal.every((l) => l.status === "posted" || l.status === "pending")).toBe(true);
    for (const l of journal.filter((x) => x.status === "posted")) {
      expect(l.sageDocument).toMatch(/^[A-Z]+-\d{6}$/);
      expect(l.postedAt! <= "2026-10-19T08:56:00-04:00" || !l.postedAt!.startsWith("2026-10-19")).toBe(true);
    }
    render(<SyncStatusView />);
    expect(screen.getByRole("table", { name: "Recently posted" })).toBeInTheDocument();
  });
});
