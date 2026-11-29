"use client";

import { useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Modal } from "@/components/primitives/modal";
import { Field, Input, Select } from "@/components/primitives/input";
import { Checkbox } from "@/components/primitives/checkbox";
import { Avatar } from "@/components/primitives/avatar";
import { Pill } from "@/components/primitives/pill";
import { SectionHeader } from "@/components/shared/page-header";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatCurrency, formatRelativeDate } from "@/lib/format";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { APPROVAL_LIMITS, PERMISSIONS, ROLES, ROLE_PERMISSIONS } from "@/lib/seed/policies";
import { useUsers } from "@/lib/stores/billpay-store";
import { inviteMember, setMemberStatus } from "@/lib/stores/member-actions";
import { useCurrentUser } from "@/components/data/viewer-context";
import { createStore } from "@/lib/stores/create-store";
import { toast } from "@/lib/stores/toast-store";
import type { Permission, PropertyCode, Role, User } from "@/lib/types";

export function limitLabel(limit: number | null): string {
  if (limit === null) return "Unlimited";
  if (limit === 0) return "Cannot approve";
  return formatCurrency(limit);
}

function InviteForm({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("AP Clerk");
  const [allProperties, setAllProperties] = useState(true);
  const [codes, setCodes] = useState<PropertyCode[]>([]);
  const valid = name.trim() && /.+@.+\..+/.test(email) && (allProperties || codes.length > 0);
  return (
    <div className="flex flex-col gap-4">
      <Field label="Full name" htmlFor="inv-name">
        <Input id="inv-name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Work email" htmlFor="inv-email">
        <Input id="inv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Role" htmlFor="inv-role" hint={`Approval limit: ${limitLabel(APPROVAL_LIMITS[role] === undefined ? 0 : APPROVAL_LIMITS[role]!)}`}>
        <Select id="inv-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLES.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </Select>
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[0.8125rem] font-medium text-text-primary">Property scope</legend>
        <Checkbox label="All properties" checked={allProperties} onChange={setAllProperties} />
        {!allProperties && (
          <div role="group" aria-label="Properties" className="grid grid-cols-1 gap-2 pl-6 sm:grid-cols-2">
            {PROPERTIES.map((p) => (
              <Checkbox key={p.code} label={p.name} checked={codes.includes(p.code)} onChange={(on) => setCodes((cs) => (on ? [...cs, p.code] : cs.filter((c) => c !== p.code)))} />
            ))}
          </div>
        )}
      </fieldset>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => {
            inviteMember({ name: name.trim(), email: email.trim(), role, title: role, scope: allProperties ? "all" : codes, approvalLimit: APPROVAL_LIMITS[role] === undefined ? 0 : APPROVAL_LIMITS[role]! });
            onClose();
          }}
        >
          Send invite
        </Button>
      </div>
    </div>
  );
}

export function UsersPanel({ allowDeactivate = false, title = "Users" }: { allowDeactivate?: boolean; title?: string }) {
  const me = useCurrentUser();
  const loading = useSimulatedLoading();
  const users = useUsers();
  const [inviting, setInviting] = useState(false);
  const [confirm, setConfirm] = useState<User | null>(null);
  const columns: Column<User>[] = [
    {
      key: "name",
      header: "Name",
      render: (u) => (
        <span className="flex min-w-[13.75rem] items-center gap-2.5">
          <Avatar name={u.name} />
          <span>
            <span className="block text-text-primary">{u.name}</span>
            <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{u.email}</span>
          </span>
        </span>
      ),
      sortValue: (u) => u.name,
    },
    { key: "role", header: "Role", render: (u) => <span className="block min-w-[7.5rem]">{u.role}{u.title !== u.role && <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{u.title}</span>}</span>, sortValue: (u) => u.role },
    { key: "scope", header: "Property scope", render: (u) => (u.scope === "all" ? "All properties" : u.scope.map(propertyName).join(", ")) },
    { key: "limit", header: "Approval limit", align: "right", render: (u) => limitLabel(u.approvalLimit), sortValue: (u) => u.approvalLimit ?? Number.MAX_SAFE_INTEGER },
    { key: "active", header: "Last active", render: (u) => (u.status === "invited" ? "Invite sent" : formatRelativeDate(u.lastActiveAt)), sortValue: (u) => u.lastActiveAt },
    { key: "status", header: "Status", render: (u) => <Pill tone={u.status === "active" ? "positive" : u.status === "invited" ? "warning" : "neutral"}>{u.status === "active" ? "Active" : u.status === "invited" ? "Invited" : "Deactivated"}</Pill> },
    ...(allowDeactivate
      ? [
          {
            key: "actions",
            header: "",
            render: (u: User) =>
              u.id === me.id ? null : u.status === "deactivated" ? (
                <Button size="sm" onClick={() => setMemberStatus(u.id, "active")}>
                  Reactivate
                </Button>
              ) : (
                <Button size="sm" onClick={() => setConfirm(u)}>
                  Deactivate
                </Button>
              ),
          },
        ]
      : []),
  ];
  return (
    <>
      <Card className="p-0">
        <SectionHeader
          title={title}
          description={`${users.filter((u) => u.status === "active").length} active · ${users.filter((u) => u.status === "invited").length} invited`}
          right={
            <Button size="sm" variant="primary" onClick={() => setInviting(true)}>
              <Plus size="0.8125rem" />
              Invite user
            </Button>
          }
        />
        <div className="mt-4">
          <DataTable ariaLabel={title} columns={columns} data={users} rowKey={(u) => u.id} loading={loading} initialSortKey="name" initialSortDir="asc" />
        </div>
      </Card>
      <Drawer open={inviting} onClose={() => setInviting(false)} title="Invite user">
        <InviteForm onClose={() => setInviting(false)} />
      </Drawer>
      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={`Deactivate ${confirm?.name}`}
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (confirm) setMemberStatus(confirm.id, "deactivated");
                toast(`${confirm?.name} deactivated.`);
                setConfirm(null);
              }}
            >
              Deactivate
            </Button>
          </>
        }
      >
        They lose access right away. Bills waiting on them stay in their approval step until a workflow rule is changed.
      </Modal>
    </>
  );
}

type CustomRole = { name: string; permissions: Permission[] };
const customRolesStore = createStore<CustomRole[]>([]);

export function RolesMatrix() {
  const custom = customRolesStore.useStore();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const cols: { name: string; perms: Permission[]; custom: boolean }[] = [...ROLES.map((r) => ({ name: r, perms: ROLE_PERMISSIONS[r], custom: false })), ...custom.map((c) => ({ name: c.name, perms: c.permissions, custom: true }))];
  function toggle(role: string, p: Permission, on: boolean) {
    customRolesStore.setState((rs) => rs.map((r) => (r.name === role ? { ...r, permissions: on ? [...r.permissions, p] : r.permissions.filter((x) => x !== p) } : r)));
  }
  return (
    <Card className="p-0">
      <SectionHeader
        title="Roles"
        description="Built-in roles are fixed. Custom roles can be edited."
        right={
          <Button size="sm" onClick={() => setNaming(true)}>
            <Plus size="0.8125rem" />
            Custom role
          </Button>
        }
      />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-[0.8125rem]">
          <thead>
            <tr className="border-b border-border text-[max(11px,0.75rem)] font-normal text-text-tertiary">
              <th scope="col" className="sticky left-0 bg-surface-1 px-4 py-2.5 text-left font-medium">Permission</th>
              {cols.map((c) => (
                <th key={c.name} scope="col" className="whitespace-nowrap px-3 py-2.5 text-center font-medium">
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMISSIONS.map((p) => (
              <tr key={p.id} className="border-b border-border" style={{ height: "2.5rem" }}>
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-surface-1 px-4 text-left font-normal text-text-primary">
                  {p.label}
                </th>
                {cols.map((c) => (
                  <td key={c.name} className="px-3 text-center">
                    {c.custom ? (
                      <span className="inline-flex justify-center">
                        <Checkbox label={`${c.name}: ${p.label}`} hideLabel checked={c.perms.includes(p.id)} onChange={(on) => toggle(c.name, p.id, on)} />
                      </span>
                    ) : c.perms.includes(p.id) ? (
                      <Check size="0.875rem" className="mx-auto text-text-primary" aria-label="Allowed" />
                    ) : (
                      <Minus size="0.875rem" className="mx-auto text-text-tertiary" aria-label="Not allowed" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
            <tr style={{ height: "2.5rem" }}>
              <th scope="row" className="sticky left-0 bg-surface-1 px-4 text-left font-normal text-text-secondary">
                Approval limit
              </th>
              {cols.map((c) => (
                <td key={c.name} className="whitespace-nowrap px-3 text-center tabular-nums text-text-secondary">
                  {c.custom ? "Set per user" : limitLabel(APPROVAL_LIMITS[c.name as Role] === undefined ? (c.name === "Admin" ? null : 0) : APPROVAL_LIMITS[c.name as Role]!)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="px-5 py-3 text-[max(11px,0.75rem)] text-text-tertiary">Approval limit is the largest invoice a person can give final approval to.</p>
      <Modal
        open={naming}
        onClose={() => setNaming(false)}
        title="New custom role"
        footer={
          <>
            <Button onClick={() => setNaming(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!name.trim() || cols.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())}
              onClick={() => {
                customRolesStore.setState((rs) => [...rs, { name: name.trim(), permissions: ["view-bills"] }]);
                setName("");
                setNaming(false);
                toast("Custom role added.");
              }}
            >
              Add role
            </Button>
          </>
        }
      >
        <Field label="Role name" htmlFor="role-name">
          <Input id="role-name" data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </Modal>
    </Card>
  );
}
