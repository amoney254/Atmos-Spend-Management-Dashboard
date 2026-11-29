"use client";

import { useCurrentUser } from "@/components/data/viewer-context";
import { useState } from "react";
import { Pill, type PillTone } from "@/components/primitives/pill";
import { Button } from "@/components/primitives/button";
import { Modal } from "@/components/primitives/modal";
import { Field, Input, Textarea } from "@/components/primitives/input";
import { Timeline } from "@/components/billpay/detail/activity-card";
import { formatDate, formatTimestamp, money } from "@/lib/format";
import { actorName } from "@/lib/data/users";
import type { PolicyClause, PolicyDocument, PolicyItem, PolicyResult, PolicyStatus } from "@/lib/policy/types";
import { detailsStore, markReviewed, recordRequest, setAttendees, usePolicyHistory } from "@/lib/stores/policy-store";
import { toast } from "@/lib/stores/toast-store";
import { sentByText } from "@/lib/notifications-store";

export const POLICY_LABEL: Record<PolicyStatus, string> = { within: "Within policy", "needs-info": "Needs information", outside: "Outside policy", overridden: "Reviewed" };
const POLICY_TONE: Record<PolicyStatus, PillTone> = { within: "positive", "needs-info": "warning", outside: "negative", overridden: "neutral" };

export function PolicyPill({ status }: { status: PolicyStatus }) {
  return <Pill tone={POLICY_TONE[status]}>{POLICY_LABEL[status]}</Pill>;
}

export function SourceChip({ source }: { source: string }) {
  return <span className="inline-flex shrink-0 items-center rounded-full bg-surface-2 px-2 py-0.5 text-[max(11px,0.6875rem)] text-text-secondary">{source}</span>;
}

export function CitedSentence({ doc, clause }: { doc: PolicyDocument; clause: PolicyClause }) {
  return (
    <figure>
      <figcaption className="mb-1.5 text-[max(11px,0.75rem)] text-text-tertiary">
        {doc.scope === "card" ? "Card" : "Expense"} policy v{doc.version} · Sentence {clause.sentenceIndex}
      </figcaption>
      <blockquote className="rounded-lg bg-surface-2 px-4 py-3 text-[0.8125rem] text-text-primary">{clause.sourceText}</blockquote>
    </figure>
  );
}

/** Factual request text built only from what's missing and the cited sentence. */
export function requestMessage(item: PolicyItem, result: PolicyResult, clause: PolicyClause | undefined, scopeName: string): string {
  const what = (result.missing ?? []).join("; ");
  const ref = clause ? ` ${scopeName}, sentence ${clause.sentenceIndex}: ${clause.sourceText.charAt(0).toLowerCase()}${clause.sourceText.slice(1)}` : "";
  return `Add ${what.charAt(0).toLowerCase()}${what.slice(1)} for your ${formatDate(item.date)} ${item.merchant} purchase (${money(item.amount)}).${ref}`;
}

export function PolicySection({ item, result, doc, clauses }: { item: PolicyItem; result: PolicyResult | undefined; doc: PolicyDocument; clauses: PolicyClause[] }) {
  const me = useCurrentUser();
  const history = usePolicyHistory()[item.id] ?? [];
  const details = detailsStore.useStore()[item.id];
  const [modal, setModal] = useState<null | "request" | "review">(null);
  const scopeName = doc.scope === "card" ? "Card policy" : "Expense policy";
  const cited = result?.clauseIds.map((id) => clauses.find((c) => c.id === id)).filter((c): c is PolicyClause => !!c) ?? [];
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [attendees, setAttendeesDraft] = useState((details?.attendees ?? []).join(", "));
  const needsAttendees = result?.missing?.some((m) => /attending/i.test(m));
  if (!result) return null;

  return (
    <section aria-label="Policy" className="flex flex-col gap-4 border-t border-border pt-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[0.8125rem] font-medium text-text-primary">Policy</h3>
        <PolicyPill status={result.status} />
      </div>
      {cited.length === 0 && <p className="text-[0.8125rem] text-text-secondary">No sentence in {scopeName.toLowerCase()} v{doc.version} applies to this purchase.</p>}
      {cited.map((c) => (
        <CitedSentence key={c.id} doc={doc} clause={c} />
      ))}
      {result.evidence.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Evidence">
          {result.evidence.map((e, i) => (
            <li key={i} className="flex items-start justify-between gap-3 text-[0.8125rem]">
              <span className="text-text-primary">
                {e.label}
                {e.value && <span className="text-text-secondary"> · {e.value}</span>}
              </span>
              <SourceChip source={e.source} />
            </li>
          ))}
        </ul>
      )}
      {result.status === "needs-info" && result.missing && (
        <div className="rounded-lg border border-warning/30 p-3">
          <p className="text-[max(11px,0.75rem)] text-text-tertiary">Missing</p>
          <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-[0.8125rem] text-text-primary">
            {result.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          {needsAttendees && (
            <div className="mt-3 flex gap-2">
              <Input aria-label="Attendee names, separated by commas" placeholder="Names, separated by commas" value={attendees} onChange={(e) => setAttendeesDraft(e.target.value)} className="flex-1" />
              <Button
                size="sm"
                disabled={!attendees.trim()}
                onClick={() => {
                  setAttendees(item.id, attendees.split(",").map((s) => s.trim()).filter(Boolean), doc.scope === "card" ? "card" : "expense");
                  toast("Attendees added. Re-checked against the policy.");
                }}
              >
                Add attendees
              </Button>
            </div>
          )}
          <Button
            size="sm"
            className="mt-3"
            onClick={() => {
              setMessage(requestMessage(item, result, cited[0], scopeName));
              setModal("request");
            }}
          >
            Request from {item.personName}
          </Button>
        </div>
      )}
      {result.status === "outside" && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setModal("review")}>
            Mark as reviewed
          </Button>
        </div>
      )}
      {result.status === "overridden" && result.override && (
        <div className="rounded-lg bg-surface-2 p-3 text-[0.8125rem]">
          <p className="text-text-primary">
            Reviewed by {actorName(result.override.by)} · {formatTimestamp(result.override.at)}
          </p>
          <p className="mt-1 text-text-secondary">{result.override.note}</p>
        </div>
      )}
      {history.length > 0 && (
        <div>
          <p className="mb-2 text-[max(11px,0.75rem)] text-text-tertiary">Policy history</p>
          <Timeline entries={history} />
        </div>
      )}

      <Modal
        open={modal === "request"}
        onClose={() => setModal(null)}
        title={`Request from ${item.personName}`}
        footer={
          <>
            <Button onClick={() => setModal(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!message.trim()}
              onClick={() => {
                recordRequest(item.id, me.id, item.personName, message.trim());
                const sentBy = sentByText(item.personId, "policy-info-needed");
                toast(`Request sent to ${item.personName}.${sentBy ? ` ${sentBy}` : ""}`);
                setModal(null);
              }}
            >
              Send
            </Button>
          </>
        }
      >
        <Field label="Message" htmlFor={`req-${item.id}`}>
          <Textarea id={`req-${item.id}`} data-autofocus value={message} onChange={(e) => setMessage(e.target.value)} className="min-h-[7.5rem]" />
        </Field>
      </Modal>
      <Modal
        open={modal === "review"}
        onClose={() => setModal(null)}
        title="Mark as reviewed"
        footer={
          <>
            <Button onClick={() => setModal(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!note.trim()}
              onClick={() => {
                markReviewed(item.id, me.id, note.trim());
                toast("Marked as reviewed.");
                setModal(null);
                setNote("");
              }}
            >
              Mark as reviewed
            </Button>
          </>
        }
      >
        <Field label="Note (required)" htmlFor={`rev-${item.id}`}>
          <Textarea id={`rev-${item.id}`} data-autofocus value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Modal>
    </section>
  );
}
