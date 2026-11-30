"use client";

import { createElement } from "react";
import { Check, Clock, Hash, Mail, MessageCircleReply, MessagesSquare, Pause, Play, Send, Smartphone, UserRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/primitives/button";
import { CHANNEL_LABEL, formatAgentDay, formatAgentTime, type AgentChannel, type FollowUp, type FollowUpEvent } from "@/lib/data/agents";
import { agentActions } from "@/lib/stores/agents-store";
import { toast } from "@/lib/stores/toast-store";

export const CHANNEL_ICON: Record<AgentChannel, LucideIcon> = { sms: Smartphone, email: Mail, slack: Hash, teams: MessagesSquare };

function eventIcon(e: FollowUpEvent): LucideIcon {
  if (e.kind === "received") return Check;
  if (e.kind === "escalated" || e.kind === "told") return UserRound;
  if (e.kind === "paused") return Pause;
  if (e.kind === "stopped") return Check;
  if (e.kind === "reply") return MessageCircleReply;
  return e.channel ? CHANNEL_ICON[e.channel] : Send;
}

/** The latest message Atmos sent, as the person saw it. */
export function MessagePreview({ followUp, className }: { followUp: FollowUp; className?: string }) {
  const sent = [...followUp.events].reverse().find((e) => e.message && e.kind !== "escalated");
  if (!sent?.channel) return null;
  const Icon = CHANNEL_ICON[sent.channel];
  return (
    <div className={cn("rounded-[1.125rem] bg-surface-2 p-4", className)} data-testid="message-preview">
      <div className="flex items-center gap-2 text-[max(11px,0.75rem)] text-text-tertiary">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-1 text-text-secondary shadow-[0_0_0_1px_var(--color-border)]">
          <Icon size="0.75rem" strokeWidth={2} />
        </span>
        <span className="font-medium text-text-secondary">ΛTMOS</span>
        <span>
          {CHANNEL_LABEL[sent.channel]} to {followUp.subject.personName} · {formatAgentDay(sent.at)}, {formatAgentTime(sent.at)}
        </span>
      </div>
      <p className="mt-2.5 max-w-[46ch] rounded-[var(--radius-tile)] rounded-tl-[0.375rem] bg-surface-1 px-3.5 py-2.5 text-[0.8125rem] leading-relaxed text-text-primary shadow-[0_1px_0.125rem_rgba(0,0,0,0.05)]">{sent.message}</p>
    </div>
  );
}

/**
 * The receipt agent's timeline for one charge: each message with its channel,
 * then "Receipt received and matched" or "Waiting on reply".
 */
export function AgentTimeline({ followUp, showPreview = true, showActions = true, className }: { followUp: FollowUp; showPreview?: boolean; showActions?: boolean; className?: string }) {
  const id = followUp.subject.id;
  return (
    <div className={cn("flex flex-col gap-4", className)} data-testid="agent-timeline">
      {showPreview && <MessagePreview followUp={followUp} />}
      <ol className="relative flex flex-col gap-3 before:absolute before:bottom-3 before:left-[0.6875rem] before:top-3 before:w-px before:bg-border" aria-label="Receipt follow-up">
        {followUp.events.map((e, i) => {
          return (
            <li key={`${e.kind}-${e.at}-${i}`} className="relative flex items-start gap-3 text-[0.8125rem]">
              <span className={cn("relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full", e.kind === "received" ? "bg-positive text-white" : "bg-surface-1 text-text-secondary shadow-[0_0_0_1px_var(--color-border-strong)]")}>
                {createElement(eventIcon(e), { size: "0.75rem", strokeWidth: 2 })}
              </span>
              <span className="min-w-0">
                <span className="block text-text-primary">
                  {e.label} <span className="text-text-tertiary">· {formatAgentDay(e.at)}, {formatAgentTime(e.at)}</span>
                </span>
                {e.why && <span className="block text-[max(11px,0.75rem)] text-text-tertiary" data-why="">{e.why}</span>}
              </span>
            </li>
          );
        })}
        {followUp.status !== "received" && (
          <li className="relative flex items-center gap-3 text-[0.8125rem]">
            <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-tertiary">
              {followUp.status === "paused" ? <Pause size="0.75rem" /> : <Clock size="0.75rem" />}
            </span>
            <span className="min-w-0">
              <span className="block text-text-secondary">{followUp.status === "paused" ? "Follow-ups paused" : followUp.next ? `Next: ${followUp.next.label}` : "Waiting on reply"}</span>
              {followUp.status !== "paused" && followUp.next?.why && <span className="block text-[max(11px,0.75rem)] text-text-tertiary" data-why="">{followUp.next.why}</span>}
            </span>
          </li>
        )}
      </ol>
      {showActions && followUp.status !== "received" && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={followUp.status === "paused"}
            onClick={() => {
              agentActions.nudge(id);
              toast(`ΛTMOS nudged ${followUp.subject.personName}.`);
            }}
          >
            <Send size="0.8125rem" />
            Nudge now
          </Button>
          <Button
            size="sm"
            onClick={() => {
              const pausing = followUp.status !== "paused";
              agentActions.pause(id, pausing);
              toast(pausing ? "Follow-ups paused." : "Follow-ups resumed.");
            }}
          >
            {followUp.status === "paused" ? <Play size="0.8125rem" /> : <Pause size="0.8125rem" />}
            {followUp.status === "paused" ? "Resume follow-ups" : "Pause follow-ups"}
          </Button>
        </div>
      )}
    </div>
  );
}

/** One line for tables and lists: the last action, then the next planned step. */
export function AgentStatusLine({ followUp }: { followUp: FollowUp }) {
  const last = followUp.events.at(-1);
  if (followUp.status === "received" && last) return <span className="text-[max(11px,0.75rem)] text-positive">{last.label} · {formatAgentDay(last.at)}</span>;
  if (followUp.status === "paused") return <span className="text-[max(11px,0.75rem)] text-text-secondary">Paused</span>;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[max(11px,0.75rem)] text-text-secondary">
      {last && createElement(eventIcon(last), { size: "0.75rem", className: "shrink-0", "aria-hidden": true })}
      <span className="min-w-0 truncate">
        {last ? `${last.label} · ${formatAgentDay(last.at)}` : "No message yet"}
        {followUp.next ? <span className="text-text-tertiary"> · Next: {followUp.next.label}</span> : null}
      </span>
    </span>
  );
}
