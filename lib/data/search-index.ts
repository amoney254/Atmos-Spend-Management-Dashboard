import { isLaunchHref } from "@/lib/launch-scope";
import { ALL_PAGES } from "@/components/layout/nav-config";
import type { AtmosCard, Bill, FlexPayLoan, Vendor, VirtualAccount } from "@/lib/types";
import { PURPOSE_LABEL, virtualAccountLabel } from "./banking";
import { PROPERTIES } from "./properties";
import { billPropertyLabel } from "./bills";
import { formatCurrency } from "@/lib/format";
import { flexPayLabel } from "./flexpay";

export type SearchResult = { id: string; label: string; sublabel: string; href: string; keywords: string; group: string };

const SETTINGS_TABS: [string, string][] = [
  ["company", "Company"],
  ["members", "Members"],
  ["properties", "Properties"],
  ["connections", "Connections"],
  ["notifications", "Notifications"],
  ["security", "Security"],
];

/** Everything the command palette can find: pages, Settings tabs, bills, vendors, properties, cards, virtual accounts and FlexPay. */
export function buildSearchIndex(data: { bills: Bill[]; vendors: Vendor[]; cards: AtmosCard[]; loans: FlexPayLoan[]; accounts?: VirtualAccount[] }): SearchResult[] {
  const vendorName = (id: string | null) => data.vendors.find((v) => v.id === id)?.name ?? "Unknown vendor";
  const pages: SearchResult[] = ALL_PAGES.map((p) => ({ id: `page-${p.href}`, label: p.label, sublabel: p.section, href: p.href, keywords: `${p.label} ${p.section}`, group: "Pages" }));
  const properties: SearchResult[] = PROPERTIES.map((p) => ({ id: `prop-${p.code}`, label: `${p.name} · ${p.code}`, sublabel: `${p.city}, ${p.state} · ${p.brand}`, href: `/properties/${p.code}`, keywords: `${p.name} ${p.code} ${p.city} ${p.state}`, group: "Properties" }));
  const bills: SearchResult[] = data.bills.map((b) => {
    const amount = formatCurrency(b.total, { cents: true });
    return {
      id: `bill-${b.id}`,
      label: `${vendorName(b.vendorId)} · ${b.invoiceNumber || b.id}`,
      sublabel: `${amount} · ${billPropertyLabel(b).replace("Hotelify ", "")}`,
      href: `/billpay/bills/${b.id}`,
      keywords: `${vendorName(b.vendorId)} ${b.invoiceNumber} ${b.id} ${b.poNumber ?? ""} ${amount} ${amount.replace(/[$,]/g, "")} ${b.total}`,
      group: "Invoices",
    };
  });
  const vendors: SearchResult[] = data.vendors.map((v) => ({ id: `vendor-${v.id}`, label: v.name, sublabel: `${v.city}, ${v.state}`, href: `/billpay/vendors/${v.id}`, keywords: `${v.name} ${v.city} ${v.state}`, group: "Vendors" }));
  const settings: SearchResult[] = SETTINGS_TABS.map(([id, label]) => ({ id: `settings-${id}`, label: `Settings · ${label}`, sublabel: "Settings", href: `/settings?tab=${id}`, keywords: `settings ${label} ${id === "connections" ? "sage intacct bank email sms slack microsoft teams" : id === "members" ? "users team invite people roles" : ""}`, group: "Pages" }));
  const cards: SearchResult[] = data.cards.map((c) =>
    c.merchantLock
      ? { id: `card-${c.id}`, label: `${c.merchantLock.merchantName} · •••• ${c.last4}`, sublabel: `Virtual card · ${c.nickname.split(" · ")[1] ?? ""}`, href: `/card/cards/${c.id}`, keywords: `${c.merchantLock.merchantName} ${c.last4} ${c.nickname} virtual card`, group: "Virtual cards" }
      : { id: `card-${c.id}`, label: `•••• ${c.last4} · ${c.nickname}`, sublabel: c.cardholderName, href: `/card/cards/${c.id}`, keywords: `${c.last4} ${c.nickname} ${c.cardholderName} card`, group: "Cards" }
  );
  const accounts: SearchResult[] = (data.accounts ?? []).map((a) => {
    const owner = a.propertyCode === "GROUP" ? "Group" : a.propertyCode;
    return { id: `va-${a.id}`, label: `${owner} ${PURPOSE_LABEL[a.purpose]}`, sublabel: `${virtualAccountLabel(a)} · ${formatCurrency(a.balance)}`, href: `/payments/bank-accounts?account=${a.id}`, keywords: `${owner} ${PURPOSE_LABEL[a.purpose]} ${a.accountLast4} virtual account bank`, group: "Virtual accounts" };
  });
  const loans: SearchResult[] = data.loans.map((l) => ({ id: `flexpay-${l.id}`, label: flexPayLabel(l, vendorName(l.vendorId)), sublabel: `${formatCurrency(l.totalRepay, { cents: true })} repayment · FlexPay ${l.term} · ${l.billId}`, href: `/credit/flexpay/${l.id}`, keywords: `${l.id} ${l.billId} ${l.invoiceNumber} ${vendorName(l.vendorId)} flexpay`, group: "FlexPay" }));
  return [...pages, ...settings, ...properties, ...bills, ...vendors, ...cards, ...accounts, ...loans].filter((item) => isLaunchHref(item.href));
}
