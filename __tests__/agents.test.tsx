import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DEFAULT_FOLLOWUP_SETTINGS, buildFollowUp, outsideQuietHours, receiptAgentStats, type FollowUpSubject } from "@/lib/data/agents";
import { agentsStore } from "@/lib/stores/agents-store";
import { cardTxnsStore } from "@/lib/stores/card-store";
import { AgentTimeline } from "@/components/agents/agent-timeline";
import { AgentsView } from "@/components/agents/agents-view";
import { ALL_PAGES, ACCOUNT_NAV } from "@/components/layout/nav-config";
import { CONNECTIONS } from "@/lib/seed/connections";

const subject = (id: string, postedAt: string): FollowUpSubject => ({ kind: "txn", id, personId: "emp-3", personName: "Maria Lopez", merchant: "Home Depot Pro", amount: 412.18, postedAt, propertyCode: "NYC-MID" });
const HOUR = 3_600_000;
const posted = "2026-10-12T10:00:00-04:00";
const at = (h: number) => Date.parse(posted) + h * HOUR;

describe("agent timeline states", () => {
  it("asks at post, reminds at 24h and 72h, lets the manager know after 5 days", () => {
    const kinds = (h: number) => buildFollowUp(subject("T-X", posted), { received: false, now: at(h) }).events.map((e) => e.kind);
    expect(kinds(1)).toEqual(["request"]);
    expect(kinds(25)).toEqual(["request", "reminder"]);
    expect(kinds(73)).toEqual(["request", "reminder", "reminder"]);
    expect(kinds(24 * 5 + 1)).toEqual(["request", "reminder", "reminder", "escalated"]);
    const f = buildFollowUp(subject("T-X", posted), { received: false, now: at(24 * 5 + 1) });
    expect(f.status).toBe("waiting");
    expect(f.events[0].label).toBe({ sms: "ΛTMOS texted Maria Lopez", email: "ΛTMOS emailed Maria Lopez", slack: "ΛTMOS messaged Maria Lopez on Slack", teams: "ΛTMOS messaged Maria Lopez on Teams" }[f.events[0].channel!]);
    expect(f.events[3].label).toBe(`Let ${f.manager} know`);
  });

  it("stops once the receipt is received and matched", () => {
    const f = buildFollowUp(subject("T-Y", posted), { received: true, now: at(24 * 7) });
    expect(f.status).toBe("received");
    expect(f.events.at(-1)?.label).toBe("Receipt received and matched");
    expect(f.events.filter((e) => e.kind === "escalated")).toEqual([]);
  });

  it("paused follow-ups send nothing after the first request; nudges add a message", () => {
    const paused = buildFollowUp(subject("T-Z", posted), { received: false, now: at(100), paused: true });
    expect(paused.status).toBe("paused");
    expect(paused.events.map((e) => e.kind)).toEqual(["request"]);
    const nudged = buildFollowUp(subject("T-Z", posted), { received: false, now: at(2), nudges: [new Date(at(1.5)).toISOString()] });
    expect(nudged.events.map((e) => e.kind)).toEqual(["request", "nudge"]);
  });

  it("quiet hours move a 10pm message to 7am", () => {
    const ten = Date.parse("2026-10-12T22:00:00-04:00");
    expect(new Date(outsideQuietHours(ten, DEFAULT_FOLLOWUP_SETTINGS.quietHours)).toISOString()).toBe(new Date("2026-10-13T07:00:00-04:00").toISOString());
  });

  it("most receipts arrive after one reminder or less", () => {
    const all = Array.from({ length: 200 }, (_, i) => buildFollowUp(subject(`T-${i}`, "2026-10-01T10:00:00-04:00"), { received: true, now: Date.parse("2026-10-19T09:00:00-04:00") }));
    const s = receiptAgentStats(all, "2026-10");
    expect(s.collected).toBe(200);
    expect(s.afterOneReminder / s.collected).toBeGreaterThan(0.8);
  });

  it("renders the message preview and Waiting on reply, with Nudge now and Pause follow-ups", () => {
    agentsStore.reset();
    const f = buildFollowUp(subject("T-Q", posted), { received: false, now: at(30) });
    render(<AgentTimeline followUp={f} />);
    expect(screen.getByTestId("message-preview")).toHaveTextContent("Maria Lopez");
    expect(screen.getByText("Waiting on reply")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Nudge now/ }));
    expect(agentsStore.getState().nudges["T-Q"]).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Pause follow-ups/ }));
    expect(agentsStore.getState().paused).toContain("T-Q");
  });
});

describe("/agents", () => {
  beforeEach(() => {
    cleanup();
    agentsStore.reset();
    cardTxnsStore.reset();
    navState.pathname = "/agents";
    navState.search = "";
  });

  it("is deferred from the account menu and command palette", () => {
    expect(ACCOUNT_NAV.map((a) => a.href)).not.toContain("/agents");
    expect(ALL_PAGES.some((p) => p.href === "/agents")).toBe(false);
  });

  it("is about receipt follow-ups only: the hero, then the follow-ups container", () => {
    render(<AgentsView />);
    expect(screen.getByText("Receipts collected by ΛTMOS this month")).toBeInTheDocument();
    expect(screen.getByTestId("agent-receipts")).toBeInTheDocument();
    expect(screen.queryByTestId("agent-coding")).toBeNull();
    expect(screen.queryByTestId("agent-capture")).toBeNull();
    expect(screen.queryByText(/USALI coding/)).toBeNull();
    expect(screen.queryByText(/Invoice capture/)).toBeNull();
    const receipts = screen.getByTestId("agent-receipts");
    fireEvent.click(within(receipts).getAllByRole("switch")[0]);
    expect(agentsStore.getState().enabled.receipts).toBe(false);
    expect(within(receipts).getAllByText("Paused").length).toBeGreaterThan(0);
    const settings = screen.getByTestId("followup-settings");
    // Autonomous by default: guardrails and a live tone sample.
    expect(within(settings).getByTestId("guardrails")).toBeInTheDocument();
    expect(within(settings).queryByTestId("fixed-cadence")).toBeNull();
    expect(within(settings).getByLabelText("Most messages per person per week")).toHaveValue("3");
    const sample = within(settings).getByTestId("tone-sample");
    expect(sample).toHaveTextContent(/^Hi Maria! Could you send the receipt/);
    fireEvent.click(within(settings).getByRole("tab", { name: "Firm" }));
    expect(sample).toHaveTextContent(/^Maria, the receipt for Home Depot Pro/);
    // Fixed schedule reveals the old cadence instead.
    fireEvent.click(within(settings).getByRole("tab", { name: "Fixed schedule" }));
    expect(agentsStore.getState().settings.mode).toBe("fixed");
    expect(within(settings).queryByTestId("guardrails")).toBeNull();
    expect(within(settings).getByLabelText("First reminder after (hours)")).toHaveValue("24");
    expect(within(settings).getByLabelText("Second reminder after (hours)")).toHaveValue("72");
    expect(within(settings).getByLabelText("Let their manager know after (days)")).toHaveValue("5");
  });

  it("sets each hotel's leniency and urgency: a group default and a row per property", () => {
    render(<AgentsView />);
    const bounds = screen.getByTestId("hotel-bounds");
    expect(within(bounds).getByTestId("receipt-threshold")).toHaveTextContent("Over $75.00 · from the card policy");
    expect(within(bounds).getByLabelText("Speed up days before statement close")).toHaveValue("5");
    expect(within(bounds).getByLabelText("Chase sooner above")).toHaveValue("1000");
    // Demo variety: Midtown Strict, King Street Relaxed, the rest Balanced.
    expect(within(bounds).getByLabelText("Leniency at Hotelify Midtown")).toHaveValue("strict");
    expect(within(bounds).getByLabelText("Leniency at Hotelify King Street")).toHaveValue("relaxed");
    expect(within(bounds).getByLabelText("Leniency at Hotelify Pike Place")).toHaveValue("balanced");
    expect(within(bounds).getByLabelText("Escalation contact at Hotelify Midtown")).toHaveDisplayValue(/\(GM\)$/);
    // Editing a row gives it its own settings; reset returns it to the group default.
    fireEvent.change(within(bounds).getByLabelText("Leniency at Hotelify Pike Place"), { target: { value: "strict" } });
    expect(agentsStore.getState().bounds.byProperty["SEA-PKE"]).toEqual({ leniency: "strict" });
    const row = within(bounds).getByLabelText("Leniency at Hotelify Pike Place").closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /Reset to group default/ }));
    expect(agentsStore.getState().bounds.byProperty["SEA-PKE"]).toBeUndefined();
    // The group default changes every hotel without its own settings.
    fireEvent.click(within(within(bounds).getByTestId("group-default")).getByRole("tab", { name: "Relaxed" }));
    expect(within(bounds).getByLabelText("Leniency at Hotelify Pike Place")).toHaveValue("relaxed");
    expect(within(bounds).getByLabelText("Leniency at Hotelify Midtown")).toHaveValue("strict");
  });

  it("has metrics and a decision feed with why lines that cite the bounds", () => {
    render(<AgentsView />);
    const receipts = screen.getByTestId("agent-receipts");
    expect(within(receipts).getByText("Messages per receipt")).toBeInTheDocument();
    expect(within(receipts).getByText("Matched from forwarded email")).toBeInTheDocument();
    const whys = [...receipts.querySelectorAll("[data-why]")].map((el) => el.textContent ?? "");
    expect(whys.length).toBeGreaterThan(0);
    expect(whys.some((w) => /^(Strict at Midtown|Relaxed at King Street)/.test(w))).toBe(true);
  });

  it("messaging channels are connected in Settings › Connections", () => {
    expect(CONNECTIONS.filter((c) => ["Email", "SMS", "Slack", "Microsoft Teams"].includes(c.name)).map((c) => c.status)).toEqual(["connected", "connected", "connected", "connected"]);
  });
});
