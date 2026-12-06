import { isLaunchHref } from "@/lib/launch-scope";
import { ArrowLeftRight, BookOpen, Building2, CreditCard, FileText, Gauge, LayoutGrid, Receipt, Settings, Users, type LucideIcon } from "lucide-react";

/** Keys for the live counts shown on sub-page segments (see lib/data/nav-badges.ts). */
export type NavBadgeKey = "billsForApproval" | "vendorsForApproval" | "failedPayments" | "billDrafts" | "recurringBills" | "vendors";

export type NavItem = {
  label: string;
  href: string;
  /** Needs-action count (orange-tint pill) or a plain grey count. */
  badge?: { key: NavBadgeKey; tone: "alert" | "count" };
};

export type NavSection = {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
  /** Sub-pages, shown as the level-2 segmented control when there is more than one. */
  items: NavItem[];
  /** Sub-pages that sit under "More" in the segmented control. */
  more?: string[];
};

/** The landing page: "/" redirects here, the wordmark links here and sign out returns here. */
export const HOME_HREF = "/overview";

/** Level 1, in order: the pill nav. */
const ALL_SECTIONS: NavSection[] = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutGrid,
    href: "/overview",
    items: [{ label: "Overview", href: "/overview" }],
  },
  {
    id: "card",
    label: "Card",
    icon: CreditCard,
    href: "/card/transactions",
    items: [
      { label: "Transactions", href: "/card/transactions" },
      { label: "Cards", href: "/card/cards" },
      { label: "Statements", href: "/card/statements" },
      { label: "Rewards", href: "/card/rewards" },
      { label: "Analytics", href: "/card/analytics" },
      { label: "Card Policies", href: "/card/policies" },
    ],
  },
  {
    id: "expenses",
    label: "Expenses",
    icon: Receipt,
    href: "/expenses",
    items: [
      { label: "All Expenses", href: "/expenses" },
      { label: "Recurring", href: "/expenses/recurring" },
      { label: "Reimbursements", href: "/expenses/reimbursements" },
      { label: "Receipts", href: "/expenses/receipts" },
      { label: "Expense Policies", href: "/expenses/policies" },
    ],
  },
  {
    id: "billpay",
    label: "BillPay",
    icon: FileText,
    href: "/billpay/approvals",
    items: [
      { label: "Invoice Drafts", href: "/billpay/drafts", badge: { key: "billDrafts", tone: "count" } },
      { label: "Invoices for Approval", href: "/billpay/approvals", badge: { key: "billsForApproval", tone: "alert" } },
      { label: "Payments Out", href: "/billpay/payments-out", badge: { key: "failedPayments", tone: "alert" } },
      { label: "Recurring Invoices", href: "/billpay/recurring", badge: { key: "recurringBills", tone: "count" } },
      { label: "Vendors", href: "/billpay/vendors", badge: { key: "vendors", tone: "count" } },
      { label: "Vendors for Approval", href: "/billpay/vendors/approvals", badge: { key: "vendorsForApproval", tone: "alert" } },
      { label: "Approval Workflows", href: "/billpay/workflows" },
      { label: "Roles and Permissions", href: "/billpay/roles" },
      { label: "BillPay Settings", href: "/billpay/settings" },
    ],
    more: ["/billpay/workflows", "/billpay/roles", "/billpay/settings"],
  },
  {
    id: "payments",
    label: "Payments",
    icon: ArrowLeftRight,
    href: "/payments",
    items: [
      { label: "Upcoming", href: "/payments" },
      { label: "Make a Payment", href: "/payments/new" },
      { label: "Payment History", href: "/payments/history" },
      { label: "Autopay", href: "/payments/autopay" },
      { label: "Bank Accounts", href: "/payments/bank-accounts" },
    ],
  },
  {
    id: "accounting",
    label: "Accounting",
    icon: BookOpen,
    href: "/accounting",
    items: [
      { label: "Sync Status", href: "/accounting" },
      { label: "Chart of Accounts", href: "/accounting/accounts" },
      { label: "USALI Mapping", href: "/accounting/usali" },
      { label: "Sync Log", href: "/accounting/log" },
    ],
  },
  {
    id: "credit",
    label: "Credit",
    icon: Gauge,
    href: "/credit",
    items: [
      { label: "Overview", href: "/credit" },
      { label: "FlexPay", href: "/credit/flexpay" },
    ],
  },
  {
    id: "properties",
    label: "Properties",
    icon: Building2,
    href: "/properties",
    items: [{ label: "Properties", href: "/properties" }],
  },
];

export const NAV_SECTIONS: NavSection[] = ALL_SECTIONS
  .filter((section) => isLaunchHref(section.href))
  .map((section) => ({ ...section, items: section.items.filter((item) => isLaunchHref(item.href)) }));

/** Level-1 sections that sit under "More" in the pill nav, so the top bar shows five. */
export const PILL_MORE_IDS: string[] = ["accounting", "credit", "properties"];

/** Most items a level-2 segmented control shows before the rest go under "More". */
export const MAX_SEGMENTS = 5;

/** Splits a section's sub-pages into visible segments and the "More" menu. */
export function splitSegments(section: NavSection): { visible: NavItem[]; more: NavItem[] } {
  const pinned = new Set(section.more ?? []);
  const rest = section.items.filter((i) => !pinned.has(i.href));
  const visible = rest.slice(0, MAX_SEGMENTS);
  const overflow = [...rest.slice(MAX_SEGMENTS), ...section.items.filter((i) => pinned.has(i.href))];
  return { visible, more: overflow };
}

/** Pages reached from the account menu rather than the pill nav. */
export const ACCOUNT_NAV: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Team", href: "/team", icon: Users },

  { label: "Settings", href: "/settings", icon: Settings },
];

/** Every navigable page, for the command palette and route tests. */
export const ALL_PAGES: { label: string; href: string; section: string }[] = [
  ...NAV_SECTIONS.flatMap((s) => s.items.map((i) => ({ label: i.label, href: i.href, section: s.label }))),
  ...ACCOUNT_NAV.map((i) => ({ label: i.label, href: i.href, section: i.label })),
];

/** Detail routes whose parent sub-page isn't a path prefix. */
const DETAIL_PARENTS: { prefix: string; href: string }[] = [{ prefix: "/billpay/bills/", href: "/billpay/approvals" }];

/** Resolves which section and sub-page a pathname belongs to. */
export function matchNav(pathname: string): { sectionId: string | null; href: string | null } {
  if (!isLaunchHref(pathname)) return { sectionId: null, href: null };
  const path = pathname.replace(/\/$/, "") || "/";
  for (const a of ACCOUNT_NAV) if (path === a.href || path.startsWith(`${a.href}/`)) return { sectionId: null, href: a.href };

  let best: { sectionId: string; href: string } | null = null;
  for (const s of NAV_SECTIONS) {
    for (const i of s.items) {
      if (path === i.href) return { sectionId: s.id, href: i.href };
      if (path.startsWith(`${i.href}/`) && (!best || i.href.length > best.href.length)) best = { sectionId: s.id, href: i.href };
    }
  }
  for (const d of DETAIL_PARENTS) {
    if (path.startsWith(d.prefix)) {
      const s = NAV_SECTIONS.find((sec) => sec.items.some((i) => i.href === d.href));
      return { sectionId: s?.id ?? null, href: d.href };
    }
  }
  return best ?? { sectionId: null, href: null };
}

/** Label of the sub-page a detail route belongs to, for its back capsule. */
export function parentLabel(href: string): string | null {
  for (const s of NAV_SECTIONS) for (const i of s.items) if (i.href === href) return i.label;
  return null;
}

/** A section's needs-action count: the sum of its alert-tone sub-page badges. */
export function sectionNeedsAction(section: NavSection, badges: Partial<Record<NavBadgeKey, number>>): number {
  return section.items.reduce((sum, i) => sum + (i.badge?.tone === "alert" ? (badges[i.badge.key] ?? 0) : 0), 0);
}
