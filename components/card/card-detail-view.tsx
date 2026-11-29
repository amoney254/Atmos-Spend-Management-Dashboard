"use client";

import { UsageBar } from "@/components/primitives/usage-bar";
import { useState } from "react";
import { CreditCard } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable } from "@/components/primitives/table";
import { Modal } from "@/components/primitives/modal";
import { Field, Input } from "@/components/primitives/input";
import { Toggle } from "@/components/primitives/toggle";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { StatRow, StatTile } from "@/components/shared/stat-tile";
import { useQueryState } from "@/hooks/use-query-state";
import { formatCurrency, money } from "@/lib/format";
import { CARD_TYPE_LABEL, FREQUENCY_LABEL, OPEN_STATEMENT_ID, cardCycleCashBack, cardCycleSpend, cardDepartmentSpend, cardOwnerLabel, isVirtual } from "@/lib/data/card";
import { propertyName } from "@/lib/data/properties";
import { updateCard, useCards, useCardTxns, useStatements } from "@/lib/stores/card-store";
import { replaceOrRequestCard, setCardLimits, setCardStatus } from "@/lib/stores/card-actions";
import { toast } from "@/lib/stores/toast-store";
import { useCardPolicyResults } from "@/lib/stores/policy-store";
import type { AtmosCard } from "@/lib/types";
import { CardStatusPill, CategoryPicker } from "./cards-view";
import { Drawer } from "@/components/primitives/drawer";
import { Select } from "@/components/primitives/input";
import { Pill } from "@/components/primitives/pill";
import { GlSelect } from "@/components/shared/gl-select";
import { useUsers } from "@/lib/stores/billpay-store";
import { formatDate } from "@/lib/format";
import { TODAY } from "@/lib/seed/now";
import type { CardFrequency } from "@/lib/types";
import { TxnDrawer, txnColumns } from "./transactions-view";
import { CardFace, CardSpendLegend } from "./card-face";
import { RecurringLink } from "@/components/expenses/recurring-bits";
import { useRecurringItems } from "@/lib/stores/recurring-store";

/** The card face with this cycle's spend by department beside it. */
function CardVisual({ card }: { card: AtmosCard }) {
  const txns = useCardTxns();
  const statements = useStatements();
  const periodStart = statements.find((s) => s.id === OPEN_STATEMENT_ID)!.periodStart;
  const spend = cardDepartmentSpend(card, txns, periodStart);
  const state = card.status === "frozen" ? "frozen" : card.status === "closed" ? "closed" : "active";
  return (
    <Card className="flex min-w-0 flex-[2] basis-[38.75rem] flex-wrap items-center gap-6">
      <div className="flex flex-col items-start gap-2.5">
        <CardFace cardId={card.id} spend={spend} virtual={isVirtual(card)} state={state} name={card.merchantLock ? card.merchantLock.merchantName : card.cardholderName} last4={card.last4} className="w-[18.75rem] max-w-full sm:w-[23.75rem]" />
        {state === "frozen" && <Pill tone="warning">Frozen</Pill>}
      </div>
      <div className="min-w-[13.75rem] flex-1">
        <p className="text-[0.8125rem] text-text-secondary">This cycle by department</p>
        <CardSpendLegend spend={spend} className="mt-2" />
      </div>
    </Card>
  );
}

export function CardDetailView({ cardId }: { cardId: string }) {
  const cards = useCards();
  const txns = useCardTxns();
  const policy = useCardPolicyResults();
  const statements = useStatements();
  const card = cards.find((c) => c.id === cardId);
  const [openTxn, setOpenTxn] = useQueryState<string>("txn", "");
  const [modal, setModal] = useState<null | "limit" | "categories" | "replace" | "close">(null);
  const [limit, setLimit] = useState(String(card?.monthlyLimit ?? ""));
  const [cats, setCats] = useState<string[]>(card?.allowedCategories ?? []);
  if (!card)
    return (
      <PageBody>
        <PageHeader title="Card not found" back={{ href: "/card/cards", label: "Cards" }} />
        <EmptyState icon={CreditCard} title="This card doesn't exist." />
      </PageBody>
    );
  if (isVirtual(card)) return <VirtualCardDetail card={card} />;
  const periodStart = statements.find((s) => s.id === OPEN_STATEMENT_ID)!.periodStart;
  const spent = cardCycleSpend(card, txns, periodStart);
  const mine = txns.filter((t) => t.cardId === card.id);
  const closed = card.status === "closed";
  return (
    <PageBody>
      <PageHeader back={{ href: "/card/cards", label: "Cards" }} title={card.nickname} status={<CardStatusPill status={card.status} />} subtitle={`${card.cardholderName} · ${propertyName(card.propertyCode)} · •••• ${card.last4}`} />
      <div className="flex flex-wrap items-start gap-6">
        <CardVisual card={card} />
        <Card className="min-w-0 flex-1 basis-[20rem] p-5">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Controls</h2>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-4">
              <span className="text-[0.8125rem]">Freeze card</span>
              <Toggle
                checked={card.status === "frozen"}
                disabled={closed}
                label="Freeze card"
                onChange={(on) => {
                  setCardStatus(card.id, on ? "frozen" : "active");
                  toast(on ? `Card •••• ${card.last4} frozen.` : `Card •••• ${card.last4} unfrozen.`);
                }}
              />
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              <Button size="sm" disabled={closed} onClick={() => setModal("limit")}>
                Change limit
              </Button>
              <Button size="sm" disabled={closed} onClick={() => setModal("categories")}>
                Change allowed categories
              </Button>
              <Button size="sm" disabled={closed} onClick={() => setModal("replace")}>
                Replace card
              </Button>
              <Button size="sm" disabled={closed} onClick={() => setModal("close")}>
                Close card
              </Button>
            </div>
          </div>
        </Card>
      </div>
      <StatRow>
        <StatTile label="Spent this cycle" value={formatCurrency(spent, { compact: true })} />
        <StatTile label="Monthly limit" value={formatCurrency(card.monthlyLimit, { compact: true })} />
        <StatTile label="Available" value={formatCurrency(Math.max(0, card.monthlyLimit - spent), { compact: true })} />
        <StatTile label="Cash back this cycle" value={formatCurrency(cardCycleCashBack(card, txns, periodStart), { cents: true })} />
      </StatRow>
      <Card className="p-5">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-3">Spent this cycle</h2>
        <UsageBar used={spent} limit={card.monthlyLimit} showLabel ariaLabel={`Card •••• ${card.last4} monthly limit`} />
      </Card>
      <Card className="p-0">
        <SectionHeader title="Transactions" description={`${mine.length} in the last 90 days`} />
        <div className="mt-4">
          <DataTable ariaLabel="Card transactions" columns={txnColumns(policy).filter((c) => c.key !== "card" && c.key !== "holder")} data={mine} rowKey={(t) => t.id} pageSize={25} initialSortKey="date" onRowClick={(t) => setOpenTxn(t.id)} emptyMessage="No transactions on this card." />
        </div>
      </Card>
      <TxnDrawer txn={txns.find((t) => t.id === openTxn) ?? null} onClose={() => setOpenTxn("")} />

      <Modal open={modal === "limit"} onClose={() => setModal(null)} title="Change monthly limit" footer={<><Button onClick={() => setModal(null)}>Cancel</Button><Button variant="primary" disabled={!Number(limit)} onClick={() => { setCardLimits(card.id, { monthlyLimit: Number(limit) }); toast(`Limit set to ${money(Number(limit))}.`); setModal(null); }}>Save</Button></>}>
        <Field label="Monthly limit" htmlFor="card-limit">
          <Input id="card-limit" data-autofocus inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} />
        </Field>
      </Modal>
      <Modal open={modal === "categories"} onClose={() => setModal(null)} title="Allowed categories" footer={<><Button onClick={() => setModal(null)}>Cancel</Button><Button variant="primary" disabled={cats.length === 0} onClick={() => { updateCard(card.id, { allowedCategories: cats }); toast("Allowed categories updated."); setModal(null); }}>Save</Button></>}>
        <CategoryPicker value={cats} onChange={setCats} />
      </Modal>
      <Modal open={modal === "replace"} onClose={() => setModal(null)} title="Replace card" footer={<><Button onClick={() => setModal(null)}>Cancel</Button><Button variant="primary" onClick={() => { const n = replaceOrRequestCard(card.id); if (n) toast(`Card •••• ${card.last4} closed. Replacement •••• ${n.last4} issued.`); setModal(null); }}>Replace</Button></>}>
        This card closes now and a new card with the same limit and categories is issued to {card.cardholderName}.
      </Modal>
      <Modal open={modal === "close"} onClose={() => setModal(null)} title="Close card" footer={<><Button onClick={() => setModal(null)}>Keep card</Button><Button variant="primary" onClick={() => { setCardStatus(card.id, "closed"); toast(`Card •••• ${card.last4} closed.`); setModal(null); }}>Close card</Button></>}>
        Closing •••• {card.last4} declines any new charges. Pending charges still post. This can&apos;t be undone.
      </Modal>
    </PageBody>
  );
}

function VirtualCardDetail({ card }: { card: AtmosCard }) {
  const txns = useCardTxns();
  const recurring = useRecurringItems();
  const users = useUsers();
  const [openTxn, setOpenTxn] = useQueryState<string>("txn", "");
  const [modal, setModal] = useState<null | "cap" | "close" | "settings">(null);
  const [cap, setCap] = useState(String(card.perChargeCap ?? ""));
  const [draft, setDraft] = useState({ frequency: card.frequency ?? "monthly", expiry: card.expiry ?? "", owner: card.cardholderId, gl: card.glAccount ?? "6420" });
  const mine = txns.filter((t) => t.cardId === card.id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const ok = mine.filter((t) => t.status !== "declined");
  const month = ok.filter((t) => t.date.startsWith(TODAY.slice(0, 7)));
  const year = ok.filter((t) => t.date.startsWith(TODAY.slice(0, 4)));
  const ended = card.status === "closed" || card.status === "locked";
  const short = (c: string) => propertyName(c).replace("Hotelify ", "");
  const item = recurring.find((i) => i.cardId === card.id);
  const settings: [string, React.ReactNode][] = [
    ["Type", CARD_TYPE_LABEL[card.type]],
    ["Merchant lock", card.merchantLock ? `${card.merchantLock.merchantName} · MCC ${card.merchantLock.mcc}` : "—"],
    ["Per-charge cap", card.perChargeCap ? money(card.perChargeCap) : "—"],
    ["Frequency", item && card.frequency ? <RecurringLink key="f" item={item} frequency={card.frequency} /> : card.frequency ? FREQUENCY_LABEL[card.frequency] : "—"],
    ["Expiry", card.expiry ?? "—"],
    ["Owner", card.cardholderName],
    ["Coding", card.glAccount ? `GL ${card.glAccount}` : "—"],
    ["Property", cardOwnerLabel(card, short)],
  ];
  return (
    <PageBody>
      <PageHeader back={{ href: "/card/cards?tab=virtual", label: "Cards" }} title={card.nickname} status={<CardStatusPill status={card.status} />} subtitle={`${CARD_TYPE_LABEL[card.type]} · ${cardOwnerLabel(card, short)} · •••• ${card.last4}`} />
      <div className="flex flex-wrap items-start gap-6">
        <CardVisual card={card} />
        <Card className="min-w-0 flex-1 basis-[20rem] p-5">
          <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Controls</h2>
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-4">
              <span className="text-[0.8125rem]">Freeze card</span>
              <Toggle checked={card.status === "frozen"} disabled={ended} label="Freeze card" onChange={(on) => { setCardStatus(card.id, on ? "frozen" : "active"); toast(on ? `Card •••• ${card.last4} frozen.` : `Card •••• ${card.last4} unfrozen.`); }} />
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              <Button size="sm" disabled={ended} onClick={() => setModal("cap")}>Change cap</Button>
              <Button size="sm" disabled={ended} onClick={() => setModal("settings")}>Edit settings</Button>
              <Button size="sm" disabled={card.status === "closed"} onClick={() => setModal("close")}>Close card</Button>
            </div>
          </div>
        </Card>
      </div>
      <StatRow>
        <StatTile label="Charged this month" value={formatCurrency(month.reduce((x, t) => x + t.amount, 0), { cents: true })} caption={`${month.length} ${month.length === 1 ? "charge" : "charges"}`} />
        <StatTile label="Per-charge cap" value={card.perChargeCap ? formatCurrency(card.perChargeCap) : "—"} />
        <StatTile label="Next expected charge" value={card.expectedNextCharge ? formatCurrency(card.expectedNextCharge.amount, { cents: true }) : "—"} caption={card.expectedNextCharge ? formatDate(card.expectedNextCharge.date) : card.type === "virtual-single-use" ? "Single-use" : "None expected"} />
        <StatTile label="Charges this year" value={formatCurrency(year.reduce((x, t) => x + t.amount, 0), { cents: true })} caption={`${year.length} ${year.length === 1 ? "charge" : "charges"}`} />
      </StatRow>
      <Card className="p-5">
        <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em] mb-4">Settings</h2>
        <dl className="grid grid-cols-1 gap-3 text-[0.8125rem] sm:grid-cols-2">
          {settings.map(([k, v]) => (
            <div key={k}>
              <dt className="text-[max(11px,0.75rem)] text-text-tertiary">{k}</dt>
              <dd className="mt-0.5 text-text-primary">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card className="p-0">
        <SectionHeader title="Charge history" description={`${mine.length} ${mine.length === 1 ? "charge" : "charges"} · ${mine.filter((t) => t.status === "declined").length} declined`} />
        <ul className="mt-4 flex flex-col" aria-label="Charge history">
          {mine.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setOpenTxn(t.id)} className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-left text-[0.8125rem] hover:bg-surface-2" data-testid="vcc-charge">
                <span>
                  <span className="text-text-primary">{formatDate(t.date)} · {t.merchant}</span>
                  {t.declineReason ? <span className="block text-[max(11px,0.75rem)] text-negative">Declined · {t.declineReason}</span> : <span className="block text-[max(11px,0.75rem)] text-text-tertiary">{t.receiptSource === "vendor-email" ? "Receipt from vendor email" : t.receipt ? "Receipt attached" : "No receipt"} · GL {t.glAccount}</span>}
                </span>
                <span className={t.status === "declined" ? "tabular-nums text-text-tertiary line-through" : "tabular-nums text-text-primary"}>{money(t.amount)}</span>
              </button>
            </li>
          ))}
          {mine.length === 0 && <li className="border-t border-border px-5 py-4 text-[0.8125rem] text-text-secondary">No charges on this card yet.</li>}
        </ul>
      </Card>
      <TxnDrawer txn={txns.find((t) => t.id === openTxn) ?? null} onClose={() => setOpenTxn("")} />
      <Modal open={modal === "cap"} onClose={() => setModal(null)} title="Change per-charge cap" footer={<><Button onClick={() => setModal(null)}>Cancel</Button><Button variant="primary" disabled={!Number(cap)} onClick={() => { setCardLimits(card.id, { perChargeCap: Number(cap) }); toast(`Per-charge cap set to ${money(Number(cap))}.`); setModal(null); }}>Save</Button></>}>
        <Field label="Per-charge cap" htmlFor="vc-cap-edit">
          <Input id="vc-cap-edit" data-autofocus inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))} />
        </Field>
      </Modal>
      <Modal open={modal === "close"} onClose={() => setModal(null)} title="Close card" footer={<><Button onClick={() => setModal(null)}>Keep card</Button><Button variant="primary" onClick={() => { setCardStatus(card.id, "closed", { expectedNextCharge: null }); toast(`Card •••• ${card.last4} closed.`); setModal(null); }}>Close card</Button></>}>
        Closing •••• {card.last4} declines new charges from {card.merchantLock?.merchantName ?? "the merchant"}. This can&apos;t be undone.
      </Modal>
      <Drawer open={modal === "settings"} onClose={() => setModal(null)} title="Card settings">
        <div className="flex flex-col gap-4">
          <p className="text-[0.8125rem] text-text-secondary">
            Locked to <Pill>{card.merchantLock?.merchantName}</Pill>
          </p>
          {card.type === "virtual-recurring" && (
            <Field label="Frequency" htmlFor="vcs-freq">
              <Select id="vcs-freq" value={draft.frequency} onChange={(e) => setDraft({ ...draft, frequency: e.target.value as CardFrequency })}>
                {(["monthly", "annual", "usage-based"] as CardFrequency[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABEL[f]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Expiry (MM/YY)" htmlFor="vcs-exp">
            <Input id="vcs-exp" value={draft.expiry} onChange={(e) => setDraft({ ...draft, expiry: e.target.value })} />
          </Field>
          <Field label="Owner" htmlFor="vcs-owner">
            <Select id="vcs-owner" value={draft.owner} onChange={(e) => setDraft({ ...draft, owner: e.target.value })}>
              {users.filter((u) => u.status === "active").map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} · {u.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="GL account" htmlFor="vcs-gl">
            <GlSelect id="vcs-gl" value={draft.gl} onChange={(gl) => setDraft({ ...draft, gl })} />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button onClick={() => setModal(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!/^\d{2}\/\d{2}$/.test(draft.expiry)}
              onClick={() => {
                updateCard(card.id, { frequency: draft.frequency, expiry: draft.expiry, cardholderId: draft.owner, cardholderName: users.find((u) => u.id === draft.owner)?.name ?? card.cardholderName, glAccount: draft.gl });
                toast("Card settings saved.");
                setModal(null);
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Drawer>
    </PageBody>
  );
}
