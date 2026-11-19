import { ArrowLeftRight, BookOpen, Building2, CreditCard, FileText, Gauge, Receipt, Settings, Users, type LucideIcon } from "lucide-react";

/** Keys for the live counts shown on sidebar rows (see lib/data/nav-badges.ts). */
export type NavBadgeKey = "billsForApproval" | "vendorsForApproval" | "failedPayments" | "billDrafts" | "recurringBills" | "vendors";

export type NavItem = {
  label: string;
  href: string;
  /** Red count badge (needs action) or plain grey count. */
  badge?: { key: NavBadgeKey; tone: "alert" | "count" };
};

export type NavSection = {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "card",
    label: "Card",
    icon: CreditCard,
    href: "/card/transactions",
    items: [
      { label: "Transactions", href: "/card/transactions" },
      { label: "Analytics", href: "/card/analytics" },
      { label: "Cards", href: "/card/cards" },
      { label: "Statements", href: "/card/statements" },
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
      { label: "Bill Drafts", href: "/billpay/drafts", badge: { key: "billDrafts", tone: "count" } },
      { label: "Bills for Approval", href: "/billpay/approvals", badge: { key: "billsForApproval", tone: "alert" } },
      { label: "Payments Out", href: "/billpay/payments-out" },
      { label: "Recurring Bills", href: "/billpay/recurring", badge: { key: "recurringBills", tone: "count" } },
      { label: "Vendors", href: "/billpay/vendors", badge: { key: "vendors", tone: "count" } },
      { label: "Vendors for Approval", href: "/billpay/vendors/approvals", badge: { key: "vendorsForApproval", tone: "alert" } },
      { label: "Approval Workflows", href: "/billpay/workflows" },
      { label: "Roles and Permissions", href: "/billpay/roles" },
      { label: "BillPay Settings", href: "/billpay/settings" },
    ],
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
];

export const BOTTOM_NAV: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Properties", href: "/properties", icon: Building2 },
  { label: "Team", href: "/team", icon: Users },
  { label: "Settings", href: "/settings", icon: Settings },
];

/** Every navigable page, for the command palette and route tests. */
export const ALL_PAGES: { label: string; href: string; section: string }[] = [
  ...NAV_SECTIONS.flatMap((s) => s.items.map((i) => ({ label: i.label, href: i.href, section: s.label }))),
  ...BOTTOM_NAV.map((i) => ({ label: i.label, href: i.href, section: i.label })),
];

/** Detail routes whose parent sub-page isn't a path prefix. */
const DETAIL_PARENTS: { prefix: string; href: string }[] = [{ prefix: "/billpay/bills/", href: "/billpay/approvals" }];

/** Resolves which section and sub-page a pathname belongs to. */
export function matchNav(pathname: string): { sectionId: string | null; href: string | null } {
  const path = pathname.replace(/\/$/, "") || "/";
  for (const b of BOTTOM_NAV) if (path === b.href || path.startsWith(`${b.href}/`)) return { sectionId: null, href: b.href };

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
