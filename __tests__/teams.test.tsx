import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TEAM_PEOPLE, createTeam, deleteTeam, initialTeamsState, membersOf, moveMember, renameTeam, teamSummaries } from "@/lib/data/teams";
import { CARDS, CARD_TRANSACTIONS } from "@/lib/seed/card";
import { DEFAULT_TEAMS, teamForTitle } from "@/lib/seed/teams";
import { teamsStore } from "@/lib/stores/teams-store";
import { setPropertyScope } from "@/lib/stores/scope-store";
import { SettingsView } from "@/components/settings/settings-view";
import { CardsView } from "@/components/card/cards-view";

describe("teams from titles", () => {
  it("maps titles to teams and teams to USALI defaults", () => {
    expect(teamForTitle("Executive Chef")).toBe("kitchen");
    expect(teamForTitle("F&B Director")).toBe("fnb");
    expect(teamForTitle("Executive Housekeeper")).toBe("housekeeping");
    expect(teamForTitle("Chief Engineer")).toBe("engineering");
    expect(teamForTitle("Director of Sales")).toBe("sales");
    expect(teamForTitle("Front Office Manager")).toBe("front-office");
    expect(teamForTitle("General Manager")).toBe("management");
    expect(teamForTitle("AP Manager")).toBe("finance");
    expect(teamForTitle("Regional Controller")).toBe("finance");
    const dept = Object.fromEntries(DEFAULT_TEAMS.map((t) => [t.id, t.defaultDept]));
    expect(dept).toEqual({ kitchen: "fnb", fnb: "fnb", housekeeping: "rooms", "front-office": "rooms", engineering: "pom", sales: "sm", management: "ag", finance: "ag" });
  });

  it("puts every person in exactly one team", () => {
    const s = initialTeamsState();
    expect(TEAM_PEOPLE.every((p) => s.teams.some((t) => t.id === s.membership[p.id]))).toBe(true);
    expect(s.teams.reduce((n, t) => n + membersOf(s, t.id).length, 0)).toBe(TEAM_PEOPLE.length);
  });
});

describe("department CRUD", () => {
  it("creates, renames, moves people and deletes only an empty team", () => {
    let s = initialTeamsState();
    const created = createTeam(s, "Spa", "rooms");
    expect(created.ok).toBe(true);
    s = created.state;
    expect(createTeam(s, "spa", "rooms")).toMatchObject({ ok: false, error: "spa already exists." });
    expect(createTeam(s, "  ", "rooms").ok).toBe(false);
    s = renameTeam(s, "spa", "Spa & Wellness").state;
    expect(s.teams.find((t) => t.id === "spa")?.name).toBe("Spa & Wellness");

    const person = membersOf(s, "kitchen")[0];
    s = moveMember(s, person.id, "spa").state;
    expect(membersOf(s, "spa").map((p) => p.id)).toEqual([person.id]);

    const blocked = deleteTeam(s, "spa");
    expect(blocked).toMatchObject({ ok: false, error: "Move its 1 person to another team first." });
    s = moveMember(s, person.id, "kitchen").state;
    const done = deleteTeam(s, "spa");
    expect(done.ok).toBe(true);
    expect(done.state.teams.some((t) => t.id === "spa")).toBe(false);
  });

  it("department spend adds up to the physical cards' spend", () => {
    const s = initialTeamsState();
    const start = "2026-10-01";
    const groups = teamSummaries(s, CARDS, CARD_TRANSACTIONS, start);
    const total = groups.reduce((n, g) => n + g.spend, 0);
    const phys = new Set(CARDS.filter((c) => c.type === "physical").map((c) => c.id));
    const expected = CARD_TRANSACTIONS.filter((t) => phys.has(t.cardId) && t.status !== "declined" && t.date >= start).reduce((n, t) => n + t.amount, 0);
    expect(total).toBeCloseTo(expected, 1);
  });
});

describe("Settings › Departments", () => {
  beforeEach(() => {
    cleanup();
    teamsStore.reset();
    navState.pathname = "/settings";
    navState.search = "tab=departments";
  });

  it("lists the eight teams with members and disables Delete while anyone is in them", () => {
    render(<SettingsView />);
    const cards = screen.getAllByTestId("team-card");
    expect(cards.map((c) => within(c).getByRole("heading").textContent)).toEqual(DEFAULT_TEAMS.map((t) => t.name));
    for (const c of cards) expect(within(c).getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("adds a department from the form", () => {
    render(<SettingsView />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Security" } });
    fireEvent.click(screen.getByRole("button", { name: /Add department/ }));
    const added = screen.getAllByTestId("team-card").at(-1)!;
    expect(within(added).getByRole("heading")).toHaveTextContent("Security");
    expect(within(added).getByRole("button", { name: "Delete" })).toBeEnabled();
  });
});

describe("Card › Cards views", () => {
  beforeEach(() => {
    cleanup();
    teamsStore.reset();
    setPropertyScope(null);
    navState.pathname = "/card/cards";
  });

  it("Departments shows a colored card per team; clicking filters People to its members", () => {
    navState.search = "view=departments";
    render(<CardsView />);
    const list = screen.getByRole("list", { name: "Departments" });
    const kitchen = within(list).getByRole("button", { name: /^Kitchen:/ });
    expect(kitchen.querySelector(".card-face")).not.toBeNull();
    fireEvent.click(kitchen);
    expect(navState.search).toContain("team=kitchen");
  });

  it("Properties shows one card per property with cards", () => {
    navState.search = "view=properties";
    render(<CardsView />);
    expect(within(screen.getByRole("list", { name: "Properties" })).getAllByRole("button").length).toBe(12);
  });

  it("the team filter shows only that team's physical cards, as a removable chip", () => {
    navState.search = "team=engineering&tab=physical";
    render(<CardsView />);
    expect(screen.getByText("Department: Engineering")).toBeInTheDocument();
    const holders = screen.getAllByRole("row").slice(1).map((r) => r.textContent ?? "");
    expect(holders.length).toBeGreaterThan(0);
    const engineers = TEAM_PEOPLE.filter((p) => p.title === "Chief Engineer").map((p) => p.name);
    for (const h of holders) expect(engineers.some((n) => h.includes(n))).toBe(true);
  });
});
