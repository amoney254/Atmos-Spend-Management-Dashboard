"use client";

import { useCurrentUser } from "@/components/data/viewer-context";
import { useState } from "react";
import { Accordion } from "@/components/primitives/accordion";
import { Avatar } from "@/components/primitives/avatar";
import { Button } from "@/components/primitives/button";
import { Input } from "@/components/primitives/input";
import { formatTimestamp, plural } from "@/lib/format";
import { actorName } from "@/lib/data/users";
import { addBillNote } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";
import type { HistoryEntry } from "@/lib/types";

export function Timeline({ entries }: { entries: HistoryEntry[] }) {
  return (
    <ol className="relative flex flex-col">
      {entries.map((h, i) => (
        <li key={`${h.timestamp}-${i}`} className="relative flex gap-3 pb-4 last:pb-0">
          {i < entries.length - 1 && <span className="absolute left-[0.8125rem] top-8 h-[calc(100%-1.75rem)] w-px bg-border" aria-hidden />}
          <Avatar name={actorName(h.actor)} initials={h.actor === "system" ? "AT" : undefined} />
          <div className="min-w-0 pt-0.5">
            <p className="text-[0.8125rem] text-text-primary">
              <span className="font-normal">{actorName(h.actor)}</span> <span className="text-text-secondary">{h.action.charAt(0).toLowerCase() + h.action.slice(1)}</span>
            </p>
            <p className="text-[max(11px,0.75rem)] text-text-tertiary">{formatTimestamp(h.timestamp)}</p>
            {h.detail && <p className="mt-0.5 text-[max(11px,0.75rem)] text-text-secondary">{h.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ActivityCard({ billId, history }: { billId: string; history: HistoryEntry[] }) {
  const me = useCurrentUser();
  const [note, setNote] = useState("");
  const sorted = [...history].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return (
    <Accordion id="activity" title="Activity" summary={sorted[0] ? `${plural(sorted.length, "entry", "entries")} · latest ${sorted[0].action.toLowerCase()}, ${formatTimestamp(sorted[0].timestamp)}` : "No activity yet"}>
      <form
        className="mb-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!note.trim()) return;
          addBillNote(billId, me.id, note.trim());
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
    </Accordion>
  );
}
