"use client";

import { useState } from "react";
import { Card } from "@/components/primitives/card";
import { Avatar } from "@/components/primitives/avatar";
import { Button } from "@/components/primitives/button";
import { Input } from "@/components/primitives/input";
import { formatTimestamp } from "@/lib/format";
import { actorName, CURRENT_USER_ID } from "@/lib/data/users";
import { addBillNote } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";
import type { HistoryEntry } from "@/lib/types";

export function Timeline({ entries }: { entries: HistoryEntry[] }) {
  return (
    <ol className="relative flex flex-col">
      {entries.map((h, i) => (
        <li key={`${h.timestamp}-${i}`} className="relative flex gap-3 pb-4 last:pb-0">
          {i < entries.length - 1 && <span className="absolute left-[13px] top-8 h-[calc(100%-28px)] w-px bg-border" aria-hidden />}
          <Avatar name={actorName(h.actor)} initials={h.actor === "system" ? "AT" : undefined} />
          <div className="min-w-0 pt-0.5">
            <p className="text-[13px] text-text-primary">
              <span className="font-medium">{actorName(h.actor)}</span> <span className="text-text-secondary">{h.action.charAt(0).toLowerCase() + h.action.slice(1)}</span>
            </p>
            <p className="text-[12px] text-text-tertiary">{formatTimestamp(h.timestamp)}</p>
            {h.detail && <p className="mt-0.5 text-[12px] text-text-secondary">{h.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ActivityCard({ billId, history }: { billId: string; history: HistoryEntry[] }) {
  const [note, setNote] = useState("");
  const sorted = [...history].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return (
    <Card className="p-5">
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] mb-4 text-text-primary">Activity</h2>
      <form
        className="mb-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!note.trim()) return;
          addBillNote(billId, CURRENT_USER_ID, note.trim());
          setNote("");
          toast("Note added.");
        }}
      >
        <Input aria-label="Add a note" placeholder="Add a note for the team" value={note} onChange={(e) => setNote(e.target.value)} className="flex-1" />
        <Button type="submit" disabled={!note.trim()}>
          Add note
        </Button>
      </form>
      <Timeline entries={sorted} />
    </Card>
  );
}
