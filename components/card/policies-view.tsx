"use client";

import { useState } from "react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Field, Input } from "@/components/primitives/input";
import { Toggle } from "@/components/primitives/toggle";
import { SectionHeader } from "@/components/shared/page-header";
import { PolicyEditor } from "@/components/policy/policy-editor";
import { money } from "@/lib/format";
import { CARD_CATEGORIES } from "@/lib/data/card";
import { saveCardPolicy, useCardPolicies } from "@/lib/stores/payments-store";
import { useCards, useCardTxns, useStatements } from "@/lib/stores/card-store";
import { useUsers } from "@/lib/stores/billpay-store";
import { OPEN_STATEMENT_ID, cardCycleSpend } from "@/lib/data/card";
import { UsageBar } from "@/components/primitives/usage-bar";
import { toast } from "@/lib/stores/toast-store";
import type { CardPolicy } from "@/lib/types";
import { CategoryPicker } from "./cards-view";

function PolicyForm({ initial, onClose }: { initial: CardPolicy; onClose: () => void }) {
  const [p, setP] = useState(initial);
  const num = (v: string) => Number(v.replace(/\D/g, "")) || 0;
  const cats = p.allowedCategories.includes("All categories") ? CARD_CATEGORIES : p.allowedCategories;
  return (
    <div className="flex flex-col gap-4">
      <Field label="Monthly limit" htmlFor="pol-month">
        <Input id="pol-month" inputMode="numeric" value={String(p.monthlyLimit)} onChange={(e) => setP({ ...p, monthlyLimit: num(e.target.value) })} />
      </Field>
      <Field label="Per-transaction limit" htmlFor="pol-txn">
        <Input id="pol-txn" inputMode="numeric" value={String(p.perTransactionLimit)} onChange={(e) => setP({ ...p, perTransactionLimit: num(e.target.value) })} />
      </Field>
      <Field label="Receipt required above" htmlFor="pol-receipt">
        <Input id="pol-receipt" inputMode="numeric" value={String(p.receiptRequiredAbove)} onChange={(e) => setP({ ...p, receiptRequiredAbove: num(e.target.value) })} />
      </Field>
      <div className="flex items-center justify-between">
        <span className="text-[0.8125rem]">Memo required</span>
        <Toggle checked={p.memoRequired} label="Memo required" onChange={(v) => setP({ ...p, memoRequired: v })} />
      </div>
      <CategoryPicker value={cats} onChange={(v) => setP({ ...p, allowedCategories: v.length === CARD_CATEGORIES.length ? ["All categories"] : v })} />
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          onClick={() => {
            saveCardPolicy(p);
            toast(`${p.role} card controls saved.`);
            onClose();
          }}
        >
          Save policy
        </Button>
      </div>
    </div>
  );
}

export function CardPoliciesView() {
  const policies = useCardPolicies();
  const cards = useCards();
  const txns = useCardTxns();
  const statements = useStatements();
  const periodStart = statements.find((s) => s.id === OPEN_STATEMENT_ID)!.periodStart;
  const users = useUsers();
  const highest = (p: CardPolicy) => {
    const roleCards = cards.filter((c) => c.status !== "closed" && (users.find((u) => u.id === c.cardholderId)?.role ?? "Department Head") === p.role);
    const spends = roleCards.map((c) => ({ c, v: cardCycleSpend(c, txns, periodStart) })).sort((a, b) => b.v - a.v);
    return spends[0];
  };
  const [editing, setEditing] = useState<CardPolicy | null>(null);
  const columns: Column<CardPolicy>[] = [
    { key: "role", header: "Role", render: (p) => p.role },
    { key: "month", header: "Monthly limit", align: "right", render: (p) => money(p.monthlyLimit) },
    { key: "txn", header: "Per transaction", align: "right", render: (p) => money(p.perTransactionLimit) },
    { key: "cats", header: "Allowed categories", render: (p) => <span className="block max-w-[20rem] text-[max(11px,0.75rem)] text-text-secondary">{p.allowedCategories.join(", ")}</span> },
    { key: "receipt", header: "Receipt above", align: "right", render: (p) => money(p.receiptRequiredAbove) },
    { key: "memo", header: "Memo required", render: (p) => (p.memoRequired ? "Yes" : "No") },
    {
      key: "preview",
      header: "Highest card this cycle",
      render: (p) => {
        const h = highest(p);
        return h ? <UsageBar used={h.v} limit={p.monthlyLimit} size="sm" showLabel className="min-w-[11.25rem]" ariaLabel={`${p.role} card •••• ${h.c.last4} against the ${p.role} monthly limit`} /> : <span className="text-[max(11px,0.75rem)] text-text-tertiary">No cards</span>;
      },
    },
  ];
  return (
    <PolicyEditor
      scope="card"
      title="Card Policies"
      controls={
        <>
          <Card className="p-0">
            <SectionHeader title="Card controls by role" description="Hard limits applied at authorization. Plain-English checks above run after a transaction posts." />
            <div className="mt-4">
              <DataTable ariaLabel="Card controls by role" columns={columns} data={policies} rowKey={(p) => p.id} onRowClick={setEditing} />
            </div>
          </Card>
          <Drawer open={!!editing} onClose={() => setEditing(null)} title={editing ? `${editing.role} card controls` : ""}>
            {editing && <PolicyForm key={editing.id} initial={editing} onClose={() => setEditing(null)} />}
          </Drawer>
        </>
      }
    />
  );
}
