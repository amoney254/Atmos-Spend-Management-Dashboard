"use client";

import { createStore } from "./create-store";
import { createTeam, deleteTeam, initialTeamsState, moveMember, renameTeam, setTeamDept, type TeamResult } from "@/lib/data/teams";
import type { Department } from "@/lib/types";

export const teamsStore = createStore(initialTeamsState());
export const useTeams = teamsStore.useStore;

function apply(r: TeamResult): TeamResult {
  if (r.ok) teamsStore.setState(r.state);
  return r;
}

export const teamActions = {
  move: (personId: string, teamId: string) => apply(moveMember(teamsStore.getState(), personId, teamId)),
  create: (name: string, dept: Department) => apply(createTeam(teamsStore.getState(), name, dept)),
  rename: (teamId: string, name: string) => apply(renameTeam(teamsStore.getState(), teamId, name)),
  setDept: (teamId: string, dept: Department) => apply(setTeamDept(teamsStore.getState(), teamId, dept)),
  remove: (teamId: string) => apply(deleteTeam(teamsStore.getState(), teamId)),
};
