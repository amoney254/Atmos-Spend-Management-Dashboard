"use client";

import { useMemo, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Avatar } from "@/components/primitives/avatar";
import { Button } from "@/components/primitives/button";
import { useCurrentUser } from "@/components/data/viewer-context";
import { useUsers } from "@/lib/stores/billpay-store";
import { addComment, deleteComment, useComments, type Comment } from "@/lib/stores/comments-store";
import { toast } from "@/lib/stores/toast-store";
import { demoNowISO } from "@/lib/demo-clock";
import { formatAgo } from "@/lib/format";
import { SEED_NOW } from "@/lib/seed/now";
import type { User } from "@/lib/types";

/** A comment thread with @mentions, for an invoice ("bill:B-1002") or a card charge ("txn:T-5004"). */
export function CommentsThread({ threadKey, title = "Comments", bare = false }: { threadKey: string; title?: string; bare?: boolean }) {
  const comments = useComments(threadKey);
  const users = useUsers();
  const me = useCurrentUser();
  const [text, setText] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const active = useMemo(() => users.filter((u) => u.status === "active"), [users]);
  const matches = query === null ? [] : active.filter((u) => u.id !== me.id && u.name.toLowerCase().includes(query.toLowerCase())).slice(0, 5);

  function onChange(v: string, caret: number) {
    setText(v);
    const m = /(^|\s)@([A-Za-z.]*)$/.exec(v.slice(0, caret));
    setQuery(m ? m[2] : null);
  }

  function mention(u: User) {
    const el = ref.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([A-Za-z.]*)$/, `@${u.name} `);
    const next = before + text.slice(caret);
    setText(next);
    setQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  }

  function post() {
    const body = text.trim();
    if (!body) return;
    const mentioned = active.filter((u) => body.includes(`@${u.name}`));
    addComment(threadKey, { author: me.id, text: body, at: demoNowISO(), mentions: mentioned.map((u) => u.id) });
    setText("");
    setQuery(null);
    toast(mentioned.length ? `Comment posted. ${mentioned.map((u) => u.name).join(" and ")} ${mentioned.length === 1 ? "was" : "were"} notified.` : "Comment posted.");
  }

  const body = (
    <>
      <ul className="flex flex-col gap-3.5" aria-label={title}>
        {comments.map((c) => (
          <CommentRow key={c.id} c={c} author={users.find((u) => u.id === c.author)} mine={c.author === me.id} names={active.map((u) => u.name)} onDelete={() => deleteComment(threadKey, c.id)} />
        ))}
        {comments.length === 0 && <li className="text-[0.8125rem] text-text-tertiary">No comments yet. Ask a question or @mention someone.</li>}
      </ul>
      <div className="relative mt-4">
        <label htmlFor={`comment-${threadKey}`} className="sr-only">
          Write a comment
        </label>
        <textarea
          id={`comment-${threadKey}`}
          ref={ref}
          value={text}
          rows={2}
          placeholder="Write a comment. Type @ to mention someone."
          onChange={(e) => onChange(e.target.value, e.target.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              post();
            }
            if (e.key === "Escape") setQuery(null);
          }}
          className="w-full resize-none rounded-[0.875rem] bg-surface-2 px-3.5 py-2.5 text-[0.8125rem] text-text-primary placeholder:text-text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/20"
        />
        {matches.length > 0 && (
          <ul role="listbox" aria-label="Mention someone" className="absolute bottom-full left-0 z-20 mb-1 w-64 rounded-[0.875rem] bg-surface-elevated p-1 shadow-pop">
            {matches.map((u) => (
              <li key={u.id}>
                <button type="button" role="option" aria-selected={false} onMouseDown={(e) => e.preventDefault()} onClick={() => mention(u)} className="flex w-full items-center gap-2 rounded-[0.625rem] px-2 py-1.5 text-left text-[0.8125rem] hover:bg-surface-2">
                  <Avatar name={u.name} size="xs" />
                  <span className="min-w-0">
                    <span className="block truncate text-text-primary">{u.name}</span>
                    <span className="block truncate text-[max(11px,0.75rem)] text-text-tertiary">{u.title}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="text-[max(11px,0.75rem)] text-text-tertiary">Ctrl + Enter to post</span>
          <Button size="sm" variant="primary" onClick={post} disabled={!text.trim()}>
            Post
          </Button>
        </div>
      </div>
    </>
  );

  if (bare) return <section aria-label={title}>{body}</section>;
  return (
    <section aria-label={title} className="info-surface rounded-[1.375rem] bg-surface-1 p-6 shadow-card" data-card="">
      <h2 className="mb-4 flex items-center gap-2 text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary">
        {title}
        {comments.length > 0 && <span className="text-[0.8125rem] font-normal text-text-tertiary">{comments.length}</span>}
      </h2>
      {body}
    </section>
  );
}

function CommentRow({ c, author, mine, names, onDelete }: { c: Comment; author?: User; mine: boolean; names: string[]; onDelete: () => void }) {
  const name = author?.name ?? "Someone";
  return (
    <li className="group flex gap-3">
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2 text-[0.8125rem]">
          <span className="font-normal text-text-primary">{name}</span>
          <span className="text-[max(11px,0.75rem)] text-text-tertiary">{formatAgo(c.at, laterOf(c.at))}</span>
          {mine && (
            <button type="button" onClick={onDelete} aria-label="Delete comment" className="ml-auto opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100">
              <Trash2 size="0.8125rem" className="text-text-tertiary hover:text-text-primary" />
            </button>
          )}
        </p>
        <p className="mt-0.5 whitespace-pre-wrap text-[0.8125rem] text-text-secondary">{withMentions(c.text, names)}</p>
      </div>
    </li>
  );
}

/** "Now" for ages: the demo clock, or the comment's own time if it was posted later in this session. */
function laterOf(at: string): Date {
  const now = new Date(demoNowISO());
  return new Date(Math.max(now.getTime(), SEED_NOW.getTime(), new Date(at).getTime()));
}

function withMentions(text: string, names: string[]): React.ReactNode[] {
  if (!names.length) return [text];
  const re = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");
  return text.split(re).map((part, i) => (part.startsWith("@") && names.includes(part.slice(1)) ? <strong key={i} className="font-normal text-text-primary">{part}</strong> : part));
}
