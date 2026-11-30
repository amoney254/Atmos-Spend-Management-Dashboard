"use client";

import { UsageBar } from "@/components/primitives/usage-bar";
import { CardThumb } from "./card-face";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Button } from "@/components/primitives/button";
import { DataTable, type Column } from "@/components/primitives/table";
import { Drawer } from "@/components/primitives/drawer";
import { Field, Input, Select, SearchInput } from "@/components/primitives/input";
import { Checkbox } from "@/components/primitives/checkbox";
import { Pill } from "@/components/primitives/pill";
import { Avatar } from "@/components/primitives/avatar";
import { RadioCard } from "@/components/primitives/radio";
import { FilterChip } from "@/components/primitives/filter-chip";
import { SegmentedControl } from "@/components/primitives/segmented";
import { CardGroupGrid } from "./card-groups";
import { useTeams } from "@/lib/stores/teams-store";
import { propertySummaries, teamSummaries } from "@/lib/data/teams";
import {
  PageBody,
  PageHeader,
  SectionHeader,
} from "@/components/shared/page-header";
import { PageTabs } from "@/components/shared/page-tabs";
import { GlSelect } from "@/components/shared/gl-select";
import {
  PropertyScopePill,
  usePropertyScope,
} from "@/components/shared/property-scope-pill";
import { useQueryParams } from "@/hooks/use-query-state";
import { useSimulatedLoading } from "@/hooks/use-simulated-loading";
import { formatCurrency, formatDate, money } from "@/lib/format";
import { RecurringLink } from "@/components/expenses/recurring-bits";
import { useRecurringItems } from "@/lib/stores/recurring-store";
import {
  CARD_CATEGORIES,
  CARD_TYPE_LABEL,
  FREQUENCY_LABEL,
  KNOWN_MERCHANTS,
  OPEN_STATEMENT_ID,
  cardCycleSpend,
  cardOwnerLabel,
  isVirtual,
} from "@/lib/data/card";
import { PROPERTIES, propertyName } from "@/lib/data/properties";
import { useCards, useCardTxns, useStatements } from "@/lib/stores/card-store";
import { issueOrRequestCard } from "@/lib/stores/card-actions";
import { useUsers } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";
import type {
  AllocationRule,
  AtmosCard,
  CardFrequency,
  CardTransaction,
  CardType,
  PropertyCode,
  PropertyOwner,
} from "@/lib/types";

const STATUS_LABEL: Record<AtmosCard["status"], string> = {
  active: "Active",
  frozen: "Frozen",
  closed: "Closed",
  locked: "Used · locked",
};

/** Active is routine and stays quiet text; frozen, locked and closed get a status. */
export function CardStatusPill({ status }: { status: AtmosCard["status"] }) {
  if (status === "active") return <span className="whitespace-nowrap text-[0.8125rem] text-text-tertiary">{STATUS_LABEL[status]}</span>;
  return <Pill tone={status === "frozen" ? "warning" : "neutral"}>{STATUS_LABEL[status]}</Pill>;
}

/**
 * Spend against the cycle limit: the amount spent, and what is left on the
 * right (orange when under 10% remains). The bar sits underneath, grey until
 * it nears the limit.
 */
export function LimitBar({
  spent,
  limit,
  last4,
}: {
  spent: number;
  limit: number;
  last4: string;
}) {
  const left = limit - spent;
  const tight = left >= 0 && limit > 0 && left / limit < 0.1;
  return (
    <span className="block min-w-[11.5rem]">
      <span className="flex items-baseline justify-between gap-3 whitespace-nowrap text-[max(11px,0.75rem)] tabular-nums">
        <span className="text-text-primary">
          {formatCurrency(spent)} <span className="text-text-tertiary">of {formatCurrency(limit)}</span>
        </span>
        <span className={left < 0 ? "text-negative" : tight ? "font-medium text-accent-ink" : "text-text-tertiary"}>
          {left < 0 ? `Over by ${formatCurrency(-left)}` : `${formatCurrency(left)} left`}
        </span>
      </span>
      <UsageBar used={spent} limit={limit} size="sm" className="mt-1.5" ariaLabel={`Card •••• ${last4} monthly limit`} />
    </span>
  );
}

export function CategoryPicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-[max(11px,0.75rem)] text-text-secondary">
        Allowed categories
      </legend>
      {CARD_CATEGORIES.map((c) => (
        <Checkbox
          key={c}
          label={c}
          checked={value.includes(c)}
          onChange={(on) =>
            onChange(on ? [...value, c] : value.filter((x) => x !== c))
          }
        />
      ))}
    </fieldset>
  );
}

function shortProperty(code: string) {
  return propertyName(code).replace("Hotelify ", "");
}

/** Last successful charge on a card. */
export function lastCharge(
  card: AtmosCard,
  txns: CardTransaction[],
): CardTransaction | undefined {
  return txns
    .filter((t) => t.cardId === card.id && t.status !== "declined")
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
}

function PhysicalCardForm({ onClose }: { onClose: () => void }) {
  const users = useUsers();
  const [holder, setHolder] = useState("u-priya");
  const [limit, setLimit] = useState("5000");
  const [cats, setCats] = useState<string[]>(["Office supplies"]);
  const [property, setProperty] = useState<PropertyCode>("NYC-MID");
  const holderName = users.find((u) => u.id === holder)?.name ?? "";
  return (
    <div className="flex flex-col gap-4">
      <Field label="Cardholder" htmlFor="ic-holder">
        <Select
          id="ic-holder"
          value={holder}
          onChange={(e) => setHolder(e.target.value)}
        >
          {users
            .filter((u) => u.status === "active")
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.title}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Monthly limit" htmlFor="ic-limit">
        <Input
          id="ic-limit"
          inputMode="numeric"
          value={limit}
          onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))}
        />
      </Field>
      <Field label="Property" htmlFor="ic-prop">
        <Select
          id="ic-prop"
          value={property}
          onChange={(e) => setProperty(e.target.value as PropertyCode)}
        >
          {PROPERTIES.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <CategoryPicker value={cats} onChange={setCats} />
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!Number(limit) || cats.length === 0}
          onClick={() => {
            const c = issueOrRequestCard({
              cardholderId: holder,
              cardholderName: holderName,
              type: "physical",
              monthlyLimit: Number(limit),
              allowedCategories: cats,
              propertyCode: property,
              nickname: `${holderName} · ${shortProperty(property)}`,
            });
            if (c) toast(`Physical card •••• ${c.last4} issued to ${holderName}.`);
            onClose();
          }}
        >
          Issue card
        </Button>
      </div>
    </div>
  );
}

type Placement =
  | { kind: "property"; code: PropertyCode }
  | { kind: "group" }
  | { kind: "allocated"; rule: Exclude<AllocationRule, "custom"> };

/** Issue a virtual card: form, then a review step. */
export function VirtualCardForm({ onClose }: { onClose: () => void }) {
  const users = useUsers();
  const [step, setStep] = useState<"form" | "review">("form");
  const [type, setType] =
    useState<Exclude<CardType, "physical">>("virtual-recurring");
  const [merchant, setMerchant] = useState("");
  const known = KNOWN_MERCHANTS.find(
    (m) => m.name.toLowerCase() === merchant.trim().toLowerCase(),
  );
  const [placement, setPlacement] = useState<Placement>({
    kind: "property",
    code: "NYC-MID",
  });
  const [gl, setGl] = useState("6420");
  const [cap, setCap] = useState("1000");
  const [frequency, setFrequency] = useState<CardFrequency>("monthly");
  const [expiry, setExpiry] = useState("10/28");
  const [owner, setOwner] = useState("u-priya");
  const ownerName = users.find((u) => u.id === owner)?.name ?? "";
  const name = known?.name ?? merchant.trim();
  const placementValue =
    placement.kind === "property"
      ? `p:${placement.code}`
      : placement.kind === "group"
        ? "group"
        : `a:${placement.rule}`;
  const propertyCode: PropertyOwner =
    placement.kind === "property" ? placement.code : "GROUP";
  const where =
    placement.kind === "property"
      ? propertyName(placement.code)
      : placement.kind === "group"
        ? "Group"
        : `Portfolio · split by ${placement.rule === "occupied-room-nights" ? "occupied room nights" : placement.rule === "equal" ? "equal shares" : "rooms"}`;
  const valid =
    name.length > 1 && Number(cap) > 0 && /^\d{2}\/\d{2}$/.test(expiry);
  const review: [string, string][] = [
    ["Type", CARD_TYPE_LABEL[type]],
    ["Merchant", known ? `${name} · MCC ${known.mcc}` : name],
    ["Property", where],
    ["GL account", gl],
    ["Per-charge cap", money(Number(cap))],
    [
      "Frequency",
      FREQUENCY_LABEL[type === "virtual-single-use" ? "one-time" : frequency],
    ],
    ["Expiry", expiry],
    ["Owner", ownerName],
  ];

  if (step === "review")
    return (
      <div className="flex flex-col gap-4">
        <dl className="flex flex-col gap-2 rounded-lg bg-surface-2 p-4 text-[0.8125rem]">
          {review.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-text-secondary">{k}</dt>
              <dd className="text-right text-text-primary">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">
          Charges from other merchants are declined.{" "}
          {type === "virtual-single-use"
            ? "The card locks after its first successful charge."
            : ""}
        </p>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button onClick={() => setStep("form")}>Back</Button>
          <Button
            variant="primary"
            onClick={() => {
              const created = issueOrRequestCard({
                cardholderId: owner,
                cardholderName: ownerName,
                type,
                monthlyLimit: Number(cap),
                allowedCategories: [known?.category ?? "Software"],
                propertyCode,
                nickname: `${name} · ${placement.kind === "property" ? shortProperty(placement.code) : placement.kind === "group" ? "Group" : "Portfolio"}`,
                merchantLock: { merchantName: name, mcc: known?.mcc ?? "5734" },
                perChargeCap: Number(cap),
                frequency:
                  type === "virtual-single-use" ? "one-time" : frequency,
                expiry,
                allocation:
                  placement.kind === "allocated"
                    ? { rule: placement.rule }
                    : undefined,
                glAccount: gl,
                expectedNextCharge: null,
              });
              if (created) toast(`Virtual card created for ${name}`);
              onClose();
            }}
          >
            Create virtual card
          </Button>
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[max(11px,0.75rem)] text-text-secondary">Type</legend>
        <RadioCard
          name="vc-type"
          value="virtual-recurring"
          checked={type === "virtual-recurring"}
          onChange={() => setType("virtual-recurring")}
          title="Recurring"
          description="Locked to one merchant, for subscriptions and ads"
        />
        <RadioCard
          name="vc-type"
          value="virtual-single-use"
          checked={type === "virtual-single-use"}
          onChange={() => setType("virtual-single-use")}
          title="Single-use"
          description="Locks after the first successful charge"
        />
      </fieldset>
      <Field label="Merchant" htmlFor="vc-merchant">
        <SearchInput
          id="vc-merchant"
          list="vc-merchants"
          placeholder="Search merchants or enter a name"
          value={merchant}
          onChange={(e) => {
            setMerchant(e.target.value);
            const m = KNOWN_MERCHANTS.find(
              (x) =>
                x.name.toLowerCase() === e.target.value.trim().toLowerCase(),
            );
            if (m) setGl(m.gl);
          }}
        />
        <datalist id="vc-merchants">
          {KNOWN_MERCHANTS.map((m) => (
            <option key={m.name} value={m.name} />
          ))}
        </datalist>
      </Field>
      <Field label="Property or allocation" htmlFor="vc-place">
        <Select
          id="vc-place"
          value={placementValue}
          onChange={(e) => {
            const v = e.target.value;
            setPlacement(
              v === "group"
                ? { kind: "group" }
                : v.startsWith("a:")
                  ? {
                      kind: "allocated",
                      rule: v.slice(2) as Exclude<AllocationRule, "custom">,
                    }
                  : { kind: "property", code: v.slice(2) as PropertyCode },
            );
          }}
        >
          <optgroup label="Property">
            {PROPERTIES.map((p) => (
              <option key={p.code} value={`p:${p.code}`}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Shared">
            <option value="group">Group (not allocated)</option>
            <option value="a:rooms">Portfolio · split by rooms</option>
            <option value="a:occupied-room-nights">
              Portfolio · split by occupied room nights
            </option>
            <option value="a:equal">Portfolio · equal shares</option>
          </optgroup>
        </Select>
      </Field>
      <Field label="GL account" htmlFor="vc-gl">
        <GlSelect id="vc-gl" value={gl} onChange={setGl} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Per-charge cap" htmlFor="vc-cap">
          <Input
            id="vc-cap"
            inputMode="numeric"
            value={cap}
            onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))}
          />
        </Field>
        <Field label="Expiry (MM/YY)" htmlFor="vc-exp">
          <Input
            id="vc-exp"
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
          />
        </Field>
      </div>
      {type === "virtual-recurring" && (
        <Field label="Frequency" htmlFor="vc-freq">
          <Select
            id="vc-freq"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as CardFrequency)}
          >
            {(["monthly", "annual", "usage-based"] as CardFrequency[]).map(
              (f) => (
                <option key={f} value={f}>
                  {FREQUENCY_LABEL[f]}
                </option>
              ),
            )}
          </Select>
        </Field>
      )}
      <Field
        label="Owner (receives receipts and decline notices)"
        htmlFor="vc-owner"
      >
        <Select
          id="vc-owner"
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
        >
          {users
            .filter((u) => u.status === "active")
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.title}
              </option>
            ))}
        </Select>
      </Field>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => setStep("review")}
        >
          Review
        </Button>
      </div>
    </div>
  );
}

function IssueCardDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<"physical" | "virtual">("virtual");
  return (
    <Drawer open={open} onClose={onClose} title="Issue card" width={520}>
      <div className="mb-5 flex gap-2" role="radiogroup" aria-label="Card kind">
        {(["virtual", "physical"] as const).map((k) => (
          <Button
            key={k}
            size="sm"
            variant={kind === k ? "primary" : "secondary"}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {k === "virtual" ? "Virtual" : "Physical"}
          </Button>
        ))}
      </div>
      {kind === "virtual" ? (
        <VirtualCardForm key="v" onClose={onClose} />
      ) : (
        <PhysicalCardForm key="p" onClose={onClose} />
      )}
    </Drawer>
  );
}

type Tab = "all" | "physical" | "virtual";
const TABS: Tab[] = ["all", "physical", "virtual"];
const TAB_LABEL: Record<Tab, string> = {
  all: "All",
  physical: "Physical",
  virtual: "Virtual",
};
const VIEWS = ["people", "departments", "properties"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = {
  people: "People",
  departments: "Departments",
  properties: "Properties",
};

export function CardsView() {
  const router = useRouter();
  const loading = useSimulatedLoading();
  const cards = useCards();
  const txns = useCardTxns();
  const recurring = useRecurringItems();
  const statements = useStatements();
  const { scope, setScope } = usePropertyScope();
  const { get, set } = useQueryParams();
  const tab = (TABS as string[]).includes(get("tab") ?? "")
    ? (get("tab") as Tab)
    : "all";
  const q = get("q") ?? "";
  const type = get("type") ?? "";
  const holder = get("holder") ?? "";
  const status = get("status") ?? "";
  const team = get("team") ?? "";
  const view: View = (VIEWS as readonly string[]).includes(get("view") ?? "")
    ? (get("view") as View)
    : "people";
  const teams = useTeams();
  const [issuing, setIssuing] = useState(false);
  const periodStart = statements.find(
    (s) => s.id === OPEN_STATEMENT_ID,
  )!.periodStart;

  const base = useMemo(
    () =>
      cards.filter((c) => {
        if (scope && c.propertyCode !== scope) return false;
        if (type && c.type !== type) return false;
        if (holder && c.cardholderId !== holder) return false;
        if (status && c.status !== status) return false;
        if (team && (isVirtual(c) || teams.membership[c.cardholderId] !== team))
          return false;
        if (q) {
          const hay =
            `${c.last4} ${c.nickname} ${c.cardholderName} ${c.merchantLock?.merchantName ?? ""}`.toLowerCase();
          if (!hay.includes(q.toLowerCase())) return false;
        }
        return true;
      }),
    [cards, scope, type, holder, status, q, team, teams],
  );
  const inTab = (c: AtmosCard, t: Tab) =>
    t === "all" || (t === "virtual" ? isVirtual(c) : !isVirtual(c));
  const rows = base.filter((c) => inTab(c, tab));
  const holders = [
    ...new Map(cards.map((c) => [c.cardholderId, c.cardholderName])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));

  const cardCell: Column<AtmosCard> = {
    key: "card",
    header: "Card",
    render: (c) => (
      <span className="flex items-center gap-3 whitespace-nowrap">
        <CardThumb
          virtual={isVirtual(c)}
          state={
            c.status === "frozen"
              ? "frozen"
              : c.status === "closed"
                ? "closed"
                : "active"
          }
        />
        <span>
          <span className="block font-medium tabular-nums text-text-primary">
            •••• {c.last4}
          </span>
          <span className="block text-[max(11px,0.75rem)] text-text-tertiary">
            {CARD_TYPE_LABEL[c.type]}
          </span>
        </span>
      </span>
    ),
    sortValue: (c) => c.last4,
  };
  const physicalColumns: Column<AtmosCard>[] = [
    cardCell,
    {
      key: "nick",
      header: "Nickname",
      render: (c) => <span className="block min-w-[10rem]">{c.nickname}</span>,
      sortValue: (c) => c.nickname,
    },
    {
      key: "holder",
      header: "Cardholder",
      render: (c) => (
        <span className="whitespace-nowrap">{c.cardholderName}</span>
      ),
      sortValue: (c) => c.cardholderName,
    },
    {
      key: "prop",
      header: "Property",
      render: (c) => (
        <span className="whitespace-nowrap">
          {shortProperty(c.propertyCode)}
        </span>
      ),
    },
    {
      key: "limit",
      header: "Monthly limit",
      render: (c) => (
        <LimitBar
          spent={cardCycleSpend(c, txns, periodStart)}
          limit={c.monthlyLimit}
          last4={c.last4}
        />
      ),
      sortValue: (c) => cardCycleSpend(c, txns, periodStart),
    },
    {
      key: "cats",
      header: "Allowed categories",
      render: (c) => (
        <span
          className="block max-w-[13.75rem] truncate text-[max(11px,0.75rem)] text-text-secondary"
          title={c.allowedCategories.join(", ")}
        >
          {c.allowedCategories.length === CARD_CATEGORIES.length
            ? "All categories"
            : c.allowedCategories.join(", ")}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (c) => <CardStatusPill status={c.status} />,
      sortValue: (c) => c.status,
    },
  ];
  const virtualColumns: Column<AtmosCard>[] = [
    cardCell,
    {
      key: "merchant",
      header: "Merchant lock",
      render: (c) => (
        <span className="flex min-w-[10.625rem] items-center gap-2">
          <Avatar name={c.merchantLock?.merchantName ?? c.nickname} size="sm" />
          <span className="text-text-primary">
            {c.merchantLock?.merchantName}
          </span>
        </span>
      ),
      sortValue: (c) => c.merchantLock?.merchantName ?? "",
    },
    {
      key: "prop",
      header: "Property",
      render: (c) => (
        <span className="whitespace-nowrap">
          {cardOwnerLabel(c, shortProperty)}
        </span>
      ),
    },
    {
      key: "freq",
      header: "Frequency",
      render: (c) => {
        const item = recurring.find((i) => i.cardId === c.id);
        if (item && c.frequency)
          return <RecurringLink item={item} frequency={c.frequency} />;
        return c.frequency ? FREQUENCY_LABEL[c.frequency] : "—";
      },
    },
    {
      key: "cap",
      header: "Per-charge cap",
      align: "right",
      render: (c) => (c.perChargeCap ? money(c.perChargeCap) : "—"),
      sortValue: (c) => c.perChargeCap ?? 0,
    },
    {
      key: "last",
      header: "Last charge",
      render: (c) => {
        const l = lastCharge(c, txns);
        return l ? (
          <span className="whitespace-nowrap tabular-nums">
            {formatDate(l.date)} · {money(l.amount)}
          </span>
        ) : (
          <span className="text-text-tertiary">None</span>
        );
      },
      sortValue: (c) => lastCharge(c, txns)?.date ?? "",
    },
    {
      key: "next",
      header: "Next expected",
      render: (c) =>
        c.expectedNextCharge ? (
          <span className="whitespace-nowrap tabular-nums">
            {formatDate(c.expectedNextCharge.date)} ·{" "}
            {money(c.expectedNextCharge.amount)}
          </span>
        ) : (
          <span className="text-text-tertiary">—</span>
        ),
      sortValue: (c) => c.expectedNextCharge?.date ?? "",
    },
    {
      key: "owner",
      header: "Owner",
      render: (c) => (
        <span className="whitespace-nowrap">{c.cardholderName}</span>
      ),
      sortValue: (c) => c.cardholderName,
    },
    {
      key: "status",
      header: "Status",
      render: (c) => <CardStatusPill status={c.status} />,
      sortValue: (c) => c.status,
    },
  ];
  const mixedColumns: Column<AtmosCard>[] = [
    cardCell,
    {
      key: "nick",
      header: "Nickname",
      render: (c) => <span className="block min-w-[10rem]">{c.nickname}</span>,
      sortValue: (c) => c.nickname,
    },
    {
      key: "holder",
      header: "Cardholder or owner",
      render: (c) => (
        <span className="whitespace-nowrap">{c.cardholderName}</span>
      ),
      sortValue: (c) => c.cardholderName,
    },
    {
      key: "prop",
      header: "Property",
      render: (c) => (
        <span className="whitespace-nowrap">
          {cardOwnerLabel(c, shortProperty)}
        </span>
      ),
    },
    {
      key: "limit",
      header: "Spend this cycle",
      render: (c) => (
        <LimitBar
          spent={cardCycleSpend(c, txns, periodStart)}
          limit={c.monthlyLimit}
          last4={c.last4}
        />
      ),
      sortValue: (c) => cardCycleSpend(c, txns, periodStart),
    },
    {
      key: "status",
      header: "Status",
      render: (c) => <CardStatusPill status={c.status} />,
      sortValue: (c) => c.status,
    },
  ];
  const columns =
    tab === "virtual"
      ? virtualColumns
      : tab === "physical"
        ? physicalColumns
        : mixedColumns;

  const chips: { k: string; label: string; clear: () => void }[] = [];
  if (q)
    chips.push({
      k: "q",
      label: `Search: ${q}`,
      clear: () => set({ q: null }),
    });
  if (type)
    chips.push({
      k: "t",
      label: `Card type: ${CARD_TYPE_LABEL[type as CardType]}`,
      clear: () => set({ type: null }),
    });
  if (scope)
    chips.push({
      k: "p",
      label: `Property: ${propertyName(scope)}`,
      clear: () => setScope(null),
    });
  if (holder)
    chips.push({
      k: "h",
      label: `Cardholder: ${holders.find(([id]) => id === holder)?.[1] ?? holder}`,
      clear: () => set({ holder: null }),
    });
  if (status)
    chips.push({
      k: "s",
      label: `Status: ${STATUS_LABEL[status as AtmosCard["status"]]}`,
      clear: () => set({ status: null }),
    });
  if (team)
    chips.push({
      k: "d",
      label: `Department: ${teams.teams.find((t) => t.id === team)?.name ?? team}`,
      clear: () => set({ team: null }),
    });
  const groups =
    view === "departments"
      ? teamSummaries(teams, cards, txns, periodStart, scope)
      : view === "properties"
        ? propertySummaries(
            PROPERTIES.filter((p) => !scope || p.code === scope),
            cards,
            txns,
            periodStart,
          )
        : [];

  return (
    <PageBody>
      <PageHeader
        title="Cards"
        subtitle="Physical cards for people, virtual cards for merchants that charge a card directly."
        right={
          <>
            <SegmentedControl
              ariaLabel="Group cards by"
              role="tablist"
              size="sm"
              segments={VIEWS.map((v) => ({ key: v, label: VIEW_LABEL[v] }))}
              active={view}
              onChange={(v) => set({ view: v === "people" ? null : v, page: null })}
            />
            <PropertyScopePill />
            <Button variant="primary" onClick={() => setIssuing(true)}>
              <Plus size="0.875rem" />
              Issue card
            </Button>
          </>
        }
      />
      {view !== "people" ? (
        <CardGroupGrid
          kind={view === "departments" ? "department" : "property"}
          groups={groups}
          onOpen={(id) => {
            if (view === "departments")
              set({ view: null, team: id, tab: "physical", page: null });
            else {
              setScope(id);
              set({ view: null, tab: "physical", page: null });
            }
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <PageTabs
            ariaLabel="Card type"
            tabs={TABS.map((t) => ({
              id: t,
              label: TAB_LABEL[t],
              count: base.filter((c) => inTab(c, t)).length,
            }))}
            active={tab}
            onChange={(t) => set({ tab: t === "all" ? null : t, page: null })}
          />
          <div className="filter-bar">
            <SearchInput
              aria-label="Search cards"
              placeholder="Search card, nickname, cardholder or merchant…"
              value={q}
              onChange={(e) => set({ q: e.target.value || null })}
            />
            <Select
              aria-label="Card type"
              value={type}
              onChange={(e) => set({ type: e.target.value || null })}
            >
              <option value="">All card types</option>
              {(Object.keys(CARD_TYPE_LABEL) as CardType[]).map((t) => (
                <option key={t} value={t}>
                  {CARD_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Property"
              value={scope ?? ""}
              onChange={(e) => setScope(e.target.value || null)}
            >
              <option value="">All properties</option>
              {PROPERTIES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Cardholder or owner"
              value={holder}
              onChange={(e) => set({ holder: e.target.value || null })}
            >
              <option value="">All cardholders and owners</option>
              {holders.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Status"
              value={status}
              onChange={(e) => set({ status: e.target.value || null })}
            >
              <option value="">All statuses</option>
              {(Object.keys(STATUS_LABEL) as AtmosCard["status"][]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
            {chips.map((c) => (
              <FilterChip key={c.k} label={c.label} onRemove={c.clear} />
            ))}
          </div>
          </div>
          <Card className="p-0">
            <SectionHeader
              title={
                TAB_LABEL[tab] === "All" ? "Cards" : `${TAB_LABEL[tab]} cards`
              }
              description={`${rows.filter((c) => c.status === "active").length} active · ${rows.filter((c) => c.status === "frozen").length} frozen · ${rows.filter((c) => c.status === "closed" || c.status === "locked").length} closed or used`}
            />
            <div className="mt-4">
              <DataTable
                ariaLabel="Cards"
                columns={columns}
                data={rows}
                rowKey={(c) => c.id}
                loading={loading}
                pageSize={25}
                initialSortKey={tab === "virtual" ? "merchant" : "limit"}
                initialSortDir={tab === "virtual" ? "asc" : "desc"}
                onRowClick={(c) => router.push(`/card/cards/${c.id}`)}
                emptyMessage="No cards match these filters."
              />
            </div>
          </Card>
        </>
      )}
      <IssueCardDrawer open={issuing} onClose={() => setIssuing(false)} />
    </PageBody>
  );
}
