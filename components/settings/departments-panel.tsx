"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { Avatar } from "@/components/primitives/avatar";
import { Field, Input, Select } from "@/components/primitives/input";
import { SectionHeader } from "@/components/shared/page-header";
import { DEPARTMENTS, DEPARTMENT_LABEL } from "@/lib/config/usali";
import { membersOf } from "@/lib/data/teams";
import { propertyName } from "@/lib/data/properties";
import { teamActions, useTeams } from "@/lib/stores/teams-store";
import { useCards } from "@/lib/stores/card-store";
import { toast } from "@/lib/stores/toast-store";
import type { Department } from "@/lib/types";

function DeptSelect({ id, value, onChange, label }: { id: string; value: Department; onChange: (d: Department) => void; label: string }) {
  return (
    <Select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Department)} className="w-56">
      {DEPARTMENTS.map((d) => (
        <option key={d} value={d}>
          {DEPARTMENT_LABEL[d]}
        </option>
      ))}
    </Select>
  );
}

function NewTeam() {
  const [name, setName] = useState("");
  const [dept, setDept] = useState<Department>("ag");
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <SectionHeader title="New department" description="For a team that isn't listed, such as Spa or Security." />
      <form
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const r = teamActions.create(name, dept);
          if (!r.ok) return setError(r.error);
          setError(null);
          setName("");
          toast(`${r.team?.name} added.`);
        }}
      >
        <Field label="Name" htmlFor="team-new-name" hint={error ? <span className="text-negative">{error}</span> : undefined}>
          <Input id="team-new-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Spa" className="w-56" />
        </Field>
        <Field label="Default USALI department" htmlFor="team-new-dept">
          <DeptSelect id="team-new-dept" value={dept} onChange={setDept} label="Default USALI department" />
        </Field>
        <Button type="submit" variant="secondary">
          <Plus size="0.875rem" />
          Add department
        </Button>
      </form>
    </Card>
  );
}

/**
 * The hotel's own teams. Each has members, their cards and a default USALI
 * department that coding uses for their charges. Teams can be renamed and
 * people moved; a team is deleted only once nobody is left in it.
 */
export function DepartmentsPanel() {
  const state = useTeams();
  const cards = useCards();
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  return (
    <div className="flex flex-col gap-4">
      {state.teams.map((t) => {
        const people = membersOf(state, t.id);
        const cardCount = cards.filter((c) => c.type === "physical" && c.status !== "closed" && people.some((p) => p.id === c.cardholderId)).length;
        return (
          <Card key={t.id} className="p-0" data-testid="team-card">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
              {renaming?.id === t.id ? (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const r = teamActions.rename(t.id, renaming.name);
                    if (!r.ok) return toast(r.error);
                    setRenaming(null);
                  }}
                >
                  <Input aria-label={`Rename ${t.name}`} value={renaming.name} onChange={(e) => setRenaming({ id: t.id, name: e.target.value })} className="w-56" autoFocus />
                  <Button type="submit" size="sm" variant="primary">
                    Save
                  </Button>
                  <Button type="button" size="sm" onClick={() => setRenaming(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <div>
                  <h3 className="text-[1.0625rem] font-semibold text-text-primary">{t.name}</h3>
                  <p className="text-[max(11px,0.75rem)] text-text-tertiary">
                    {people.length} {people.length === 1 ? "person" : "people"} · {cardCount} {cardCount === 1 ? "card" : "cards"}
                    {t.custom ? " · Added by you" : ""}
                  </p>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <DeptSelect id={`team-dept-${t.id}`} label={`Default USALI department for ${t.name}`} value={t.defaultDept} onChange={(d) => teamActions.setDept(t.id, d)} />
                {renaming?.id !== t.id && (
                  <Button size="sm" onClick={() => setRenaming({ id: t.id, name: t.name })}>
                    Rename
                  </Button>
                )}
                <Button
                  size="sm"
                  disabled={people.length > 0}
                  title={people.length > 0 ? "Move everyone to another department first" : undefined}
                  onClick={() => {
                    const r = teamActions.remove(t.id);
                    toast(r.ok ? `${t.name} deleted.` : r.error);
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
            {people.length > 0 ? (
              <ul className="mt-3 border-t border-border" aria-label={`${t.name} members`}>
                {people.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 border-b border-border px-5 py-2.5 text-[0.8125rem] last:border-b-0">
                    <Avatar name={p.name} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-text-primary">{p.name}</span>
                      <span className="block truncate text-[max(11px,0.75rem)] text-text-tertiary">
                        {p.title}
                        {p.property ? ` · ${propertyName(p.property).replace("Hotelify ", "")}` : " · All properties"}
                      </span>
                    </span>
                    <Select aria-label={`Move ${p.name} to`} value={t.id} onChange={(e) => teamActions.move(p.id, e.target.value)} className="w-48">
                      {state.teams.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </Select>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 pt-3 text-[0.8125rem] text-text-tertiary">Nobody in this department.</p>
            )}
          </Card>
        );
      })}
      <NewTeam />
    </div>
  );
}
