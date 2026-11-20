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

  it("is in the account menu and the command palette list", () => {
    expect(ACCOUNT_NAV.map((a) => a.href)).toContain("/agents");
    expect(ALL_PAGES.some((p) => p.href === "/agents")).toBe(true);
  });

  it("shows the three agents with status toggles and the follow-up settings", () => {
    render(<AgentsView />);
    expect(screen.getByText("Receipts collected by ΛTMOS this month")).toBeInTheDocument();
    for (const id of ["receipts", "coding", "capture"]) expect(screen.getByTestId(`agent-${id}`)).toBeInTheDocument();
    const receipts = screen.getByTestId("agent-receipts");
    fireEvent.click(within(receipts).getByRole("switch"));
    expect(agentsStore.getState().enabled.receipts).toBe(false);
    expect(within(receipts).getAllByText("Paused").length).toBeGreaterThan(0);
    const settings = screen.getByTestId("followup-settings");
    // Autonomous by default: guardrails, a live tone sample and the policy threshold.
    expect(within(settings).getByTestId("guardrails")).toBeInTheDocument();
    expect(within(settings).queryByTestId("fixed-cadence")).toBeNull();
    expect(within(settings).getByTestId("receipt-threshold")).toHaveTextContent("Receipts over $75.00");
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

  it("every agent offers Autonomous or fixed rules, with why lines in its decision feed", () => {
    render(<AgentsView />);
    const coding = screen.getByTestId("agent-coding");
    expect(within(coding).getByRole("tab", { name: "Autonomous" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(within(coding).getByRole("tab", { name: "Fixed rules" }));
    expect(agentsStore.getState().modes.coding).toBe("fixed");
    expect(within(coding).getAllByText("Fixed rules: merchant mapping").length).toBeGreaterThan(0);
    const receipts = screen.getByTestId("agent-receipts");
    expect(within(receipts).getByText("Messages per receipt")).toBeInTheDocument();
    expect(within(receipts).getByText("Matched from forwarded email")).toBeInTheDocument();
    expect(receipts.querySelectorAll("[data-why]").length).toBeGreaterThan(0);
  });

  it("messaging channels are connected in Settings › Connections", () => {
    expect(CONNECTIONS.filter((c) => ["Email", "SMS", "Slack", "Microsoft Teams"].includes(c.name)).map((c) => c.status)).toEqual(["connected", "connected", "connected", "connected"]);
  });
});
