import { CARDHOLDERS } from "@/lib/seed/card";
import { USERS } from "@/lib/seed/users";
import { DEFAULT_TEAMS, teamForTitle, type Team } from "@/lib/seed/teams";
import type { AtmosCard, CardTransaction, Department, PropertyCode } from "@/lib/types";
import { departmentSpend } from "./card";

// The hotel's own teams. People belong to exactly one; each team has a
// default USALI department. Pure functions here, the client store wraps them.

export type TeamPerson = { id: string; name: string; title: string; property: PropertyCode | null };

/** Everyone who can belong to a team: cardholders, then the remaining users. */
export const TEAM_PEOPLE: TeamPerson[] = (() => {
  const out = new Map<string, TeamPerson>();
  for (const h of CARDHOLDERS) out.set(h.id, { id: h.id, name: h.name, title: h.title, property: h.property });
  for (const u of USERS) if (!out.has(u.id) && u.status !== "deactivated") out.set(u.id, { id: u.id, name: u.name, title: u.title, property: u.scope === "all" || u.scope.length !== 1 ? null : u.scope[0] });
  return [...out.values()];
})();

export type TeamsState = { teams: Team[]; membership: Record<string, string> };

export function initialTeamsState(): TeamsState {
  return { teams: DEFAULT_TEAMS, membership: Object.fromEntries(TEAM_PEOPLE.map((p) => [p.id, teamForTitle(p.title)])) };
}

export type TeamResult = { ok: true; state: TeamsState; team?: Team } | { ok: false; state: TeamsState; error: string };

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "team";

export function membersOf(state: TeamsState, teamId: string): TeamPerson[] {
  return TEAM_PEOPLE.filter((p) => state.membership[p.id] === teamId);
}

export function moveMember(state: TeamsState, personId: string, teamId: string): TeamResult {
  if (!state.teams.some((t) => t.id === teamId)) return { ok: false, state, error: "That team doesn't exist." };
  return { ok: true, state: { ...state, membership: { ...state.membership, [personId]: teamId } } };
}

export function createTeam(state: TeamsState, name: string, defaultDept: Department): TeamResult {
  const clean = name.trim();
  if (!clean) return { ok: false, state, error: "Give the team a name." };
  if (state.teams.some((t) => t.name.toLowerCase() === clean.toLowerCase())) return { ok: false, state, error: `${clean} already exists.` };
  let id = slug(clean);
  for (let i = 2; state.teams.some((t) => t.id === id); i++) id = `${slug(clean)}-${i}`;
  const team: Team = { id, name: clean, defaultDept, custom: true };
  return { ok: true, state: { ...state, teams: [...state.teams, team] }, team };
}

export function renameTeam(state: TeamsState, teamId: string, name: string): TeamResult {
  const clean = name.trim();
  if (!clean) return { ok: false, state, error: "Give the team a name." };
  if (state.teams.some((t) => t.id !== teamId && t.name.toLowerCase() === clean.toLowerCase())) return { ok: false, state, error: `${clean} already exists.` };
  return { ok: true, state: { ...state, teams: state.teams.map((t) => (t.id === teamId ? { ...t, name: clean } : t)) } };
}

export function setTeamDept(state: TeamsState, teamId: string, defaultDept: Department): TeamResult {
  return { ok: true, state: { ...state, teams: state.teams.map((t) => (t.id === teamId ? { ...t, defaultDept } : t)) } };
}

/** Deleting is allowed only once everyone has moved to another team. */
export function deleteTeam(state: TeamsState, teamId: string): TeamResult {
  const n = membersOf(state, teamId).length;
  if (n > 0) return { ok: false, state, error: `Move ${n === 1 ? "its 1 person" : `its ${n} people`} to another team first.` };
  return { ok: true, state: { ...state, teams: state.teams.filter((t) => t.id !== teamId) } };
}

export type GroupSummary = { id: string; name: string; people: TeamPerson[]; cards: AtmosCard[]; spend: number; limit: number; byDept: Partial<Record<Department, number>> };

/** Physical cards grouped by a key, with this cycle's spend and combined limits. */
function summarize(groups: { id: string; name: string; people: TeamPerson[]; cards: AtmosCard[] }[], txns: CardTransaction[], periodStart: string): GroupSummary[] {
  return groups.map((g) => {
    const ids = new Set(g.cards.map((c) => c.id));
    const cycle = txns.filter((t) => ids.has(t.cardId) && t.status !== "declined" && t.date >= periodStart);
    const byDept = departmentSpend(cycle);
    const spend = Math.round(Object.values(byDept).reduce((s, v) => s + (v ?? 0), 0) * 100) / 100;
    const limit = g.cards.filter((c) => c.status !== "closed").reduce((s, c) => s + c.monthlyLimit, 0);
    return { ...g, spend, limit, byDept };
  });
}

const physical = (cards: AtmosCard[]) => cards.filter((c) => c.type === "physical");

export function teamSummaries(state: TeamsState, cards: AtmosCard[], txns: CardTransaction[], periodStart: string, scope: string | null = null): GroupSummary[] {
  const phys = physical(cards).filter((c) => !scope || c.propertyCode === scope);
  return summarize(
    state.teams.map((t) => {
      const people = membersOf(state, t.id).filter((p) => !scope || p.property === scope || phys.some((c) => c.cardholderId === p.id));
      const ids = new Set(people.map((p) => p.id));
      return { id: t.id, name: t.name, people, cards: phys.filter((c) => ids.has(c.cardholderId)) };
    }),
    txns,
    periodStart
  );
}

export function propertySummaries(properties: { code: PropertyCode; name: string }[], cards: AtmosCard[], txns: CardTransaction[], periodStart: string): GroupSummary[] {
  const phys = physical(cards);
  return summarize(
    properties.map((p) => {
      const pc = phys.filter((c) => c.propertyCode === p.code);
      const holderIds = new Set(pc.map((c) => c.cardholderId));
      return { id: p.code, name: p.name, people: TEAM_PEOPLE.filter((x) => holderIds.has(x.id)), cards: pc };
    }),
    txns,
    periodStart
  );
}
