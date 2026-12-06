"use client";

import { isLaunchHref } from "@/lib/launch-scope";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { answer, SUGGESTIONS, type AssistantAnswer, type AssistantContext } from "@/lib/assistant/answer";
import { useAllSpend } from "@/components/overview/all-spend";
import { useWaitingOnYou } from "@/components/overview/overview-view";
import { useCurrentUser } from "@/components/data/viewer-context";
import { useBills } from "@/lib/stores/billpay-store";
import { useCardTxns } from "@/lib/stores/card-store";
import { useCardBalance } from "@/lib/stores/derived";
import { useAutopay } from "@/lib/stores/payments-store";
import { TODAY } from "@/lib/seed/now";

type Message = { id: number; from: "you" | "atmos"; text: string; answer?: AssistantAnswer };

/** "Ask ΛTMOS": a chat button bottom-right that answers questions from the dashboard's numbers. */
export function AssistantPanel() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { all } = useAllSpend();
  const bills = useBills();
  const txns = useCardTxns();
  const waiting = useWaitingOnYou();
  const card = useCardBalance();
  const autopay = useAutopay();
  const me = useCurrentUser();

  const ctx: AssistantContext = useMemo(
    () => ({
      records: all,
      bills,
      txns,
      waiting,
      card: { balance: card.balance, available: card.available, limit: card.limit, dueDate: card.dueDate, paysOn: card.paysOn, autopay: autopay.cardStatements },
      today: TODAY,
      firstName: me.name.split(" ")[0],
    }),
    [all, bills, txns, waiting, card, autopay, me.name]
  );

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function ask(text: string) {
    const q = text.trim();
    if (!q || typing) return;
    setMessages((m) => [...m, { id: nextId.current++, from: "you", text: q }]);
    setInput("");
    setTyping(true);
    // A short pause so the reply reads like a reply.
    setTimeout(() => {
      const result = answer(q, ctx);
      const a = { ...result, links: result.links?.filter((link) => isLaunchHref(link.href)) };
      setMessages((m) => [...m, { id: nextId.current++, from: "atmos", text: a.text, answer: a }]);
      setTyping(false);
    }, 550);
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="press fixed bottom-6 right-6 z-[55] flex h-11 items-center gap-2 rounded-full bg-text-primary px-4 text-[0.8125rem] font-normal text-white shadow-pop focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30"
          aria-label="Ask ΛTMOS"
        >
          Ask ΛTMOS
        </button>
      )}
      {open && (
        <section
          role="dialog"
          aria-label="Ask ΛTMOS"
          className="fixed bottom-4 right-4 z-[55] flex h-[min(36rem,calc(100vh-2rem))] w-[min(24rem,calc(100vw-2rem))] animate-drop-in flex-col overflow-hidden rounded-[1.375rem] bg-surface-elevated shadow-pop"
        >
          <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
            <div className="flex items-center gap-2">
              <div>
                <h2 className="text-[1.0625rem] font-semibold text-text-primary">Ask ΛTMOS</h2>
                <p className="text-[max(11px,0.75rem)] text-text-tertiary">Demo assistant · local rules, no AI service</p>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2">
              <X size="1rem" />
            </button>
          </header>

          <div ref={listRef} className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-4" aria-live="polite">
            {messages.length === 0 && (
              <div className="flex flex-col gap-3">
                <p className="text-[0.8125rem] text-text-primary">Hi {ctx.firstName}. Ask about spend, vendors, properties, approvals or the card.</p>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} type="button" onClick={() => ask(s)} className="rounded-full bg-surface-2 px-3 py-1.5 text-left text-[max(11px,0.75rem)] text-text-primary hover:bg-bg">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m) => (m.from === "you" ? <YouBubble key={m.id} text={m.text} /> : <AtmosBubble key={m.id} a={m.answer!} onAsk={ask} onNavigate={() => setOpen(false)} />))}
            {typing && (
              <div className="flex gap-1 self-start rounded-2xl bg-surface-2 px-3.5 py-3" aria-label="ΛTMOS is typing">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-text-tertiary" style={{ animationDelay: `${i * 150}ms` }} />
                ))}
              </div>
            )}
          </div>

          <form
            className="flex items-center gap-2 border-t border-border px-3 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <label htmlFor="ask-atmos" className="sr-only">
              Ask a question
            </label>
            <input
              id="ask-atmos"
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question…"
              autoComplete="off"
              className="h-10 min-w-0 flex-1 rounded-full bg-surface-2 px-4 text-[0.8125rem] text-text-primary placeholder:text-text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/20"
            />
            <button type="submit" disabled={!input.trim() || typing} aria-label="Send" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-text-primary text-white disabled:opacity-35">
              <ArrowUp size="1rem" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}

function YouBubble({ text }: { text: string }) {
  return <p className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-text-primary px-3.5 py-2 text-[0.8125rem] text-white">{text}</p>;
}

function AtmosBubble({ a, onAsk, onNavigate }: { a: AssistantAnswer; onAsk: (q: string) => void; onNavigate: () => void }) {
  const suggestionList = a.bullets && a.bullets.every((b) => SUGGESTIONS.includes(b));
  return (
    <div className="flex max-w-[92%] flex-col gap-2 self-start rounded-2xl rounded-bl-md bg-surface-2 px-3.5 py-2.5 text-[0.8125rem] text-text-primary">
      <p>{a.text}</p>
      {a.bullets && a.bullets.length > 0 &&
        (suggestionList ? (
          <div className="flex flex-wrap gap-1.5">
            {a.bullets.map((b) => (
              <button key={b} type="button" onClick={() => onAsk(b)} className="rounded-full bg-surface-1 px-3 py-1 text-left text-[max(11px,0.75rem)] shadow-[0_0_0_1px_var(--color-border)] hover:bg-bg">
                {b}
              </button>
            ))}
          </div>
        ) : (
          <ul className="flex flex-col gap-0.5 tabular-nums text-text-secondary">
            {a.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        ))}
      {a.links && a.links.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
          {a.links.map((l) => (
            <Link key={l.href + l.label} href={l.href} onClick={onNavigate} className={cn("text-[max(11px,0.75rem)] font-normal text-text-primary underline underline-offset-2 hover:opacity-70")}>
              {l.label} →
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
