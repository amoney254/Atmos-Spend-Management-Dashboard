// Builds SQL that loads the demo portfolio (lib/seed) into the `spend` schema
// for one company. Used by scripts/db/generate-seed.ts (writes
// supabase/seed/01_demo_data.sql) and by the PGlite tests.
//
// Ids are deterministic (UUIDs derived from the seed keys), so re-generating
// produces the same file and the rows line up across runs.

import { createHash } from "node:crypto";
import { BILLS, VENDORS } from "@/lib/seed/bills";
import { USERS } from "@/lib/seed/users";
import { PROPERTIES } from "@/lib/seed/properties";
import { CHART_OF_ACCOUNTS } from "@/lib/seed/chart-of-accounts";
import { WORKFLOW_RULES } from "@/lib/seed/workflow-rules";
import { billToRows, propertyDetailsToDb, ROLE_TO_DB, type IdResolver } from "./mappers";
import { CARDHOLDERS, CARDS, CARD_STATEMENTS, CARD_TRANSACTIONS } from "@/lib/seed/card";
import { EXPENSES, EXPENSE_POLICIES, RECEIPTS, REIMBURSEMENT_BATCHES } from "@/lib/seed/expenses";
import { cardToRow, statementToRows, txnToRow } from "./card-mappers";
import { batchesToRows, expenseToRow, policyToRow, receiptToRow } from "./expense-mappers";
import { dollarsToCents, nullableDollarsToCents } from "./cents";

import { DEMO_COMPANY } from "./seed-company";

export { DEMO_COMPANY };

/** Stable UUID (v5-style layout) for a seed key. */
export function seedUuid(kind: string, key: string): string {
  const h = createHash("sha1").update(`atmos:${kind}:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16)}${h.slice(18, 20)}-${h.slice(20, 32)}`;
}

export const DEMO_COMPANY_ID = seedUuid("company", DEMO_COMPANY.slug);

export function sqlLiteral(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error(`sqlLiteral: ${v}`);
    return String(v);
  }
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "string") return `'${v.replace(/'/g, "''")}'`;
  throw new Error(`sqlLiteral: unsupported ${typeof v}`);
}

const jsonb = (v: unknown) => `${sqlLiteral(JSON.stringify(v ?? null))}::jsonb`;
const textArray = (xs: string[]) => `${sqlLiteral(`{${xs.map((x) => `"${x.replace(/(["\\])/g, "\\$1")}"`).join(",")}}`)}`;
const uuidArray = (xs: string[]) => `${textArray(xs)}::uuid[]`;

function insert(table: string, rows: Record<string, string>[], chunk = 200): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const out: string[] = [];
  for (let i = 0; i < rows.length; i += chunk) {
    const values = rows.slice(i, i + chunk).map((r) => `  (${cols.map((c) => r[c]).join(", ")})`);
    out.push(`insert into spend.${table} (${cols.join(", ")}) values\n${values.join(",\n")};\n`);
  }
  return out.join("\n");
}

export const memberId = (userKey: string) => seedUuid("member", userKey);
export const vendorId = (key: string) => seedUuid("vendor", key);
export const propertyId = (code: string) => seedUuid("property", code);
export const invoiceId = (key: string) => seedUuid("invoice", key);
export const cardId = (key: string) => seedUuid("card", key);
export const cardTxnId = (key: string) => seedUuid("card-txn", key);
export const statementId = (key: string) => seedUuid("statement", key);
export const expenseId = (key: string) => seedUuid("expense", key);
export const receiptId = (key: string) => seedUuid("receipt", key);

/**
 * People on file who hold a card, file expenses or get stipends but aren't
 * app users in the demo (the seed's "emp-N" cardholders). They become
 * members with app_access = false, so they don't show in Team or sign in.
 */
export const ON_FILE_PEOPLE = CARDHOLDERS.filter((h) => !USERS.some((u) => u.id === h.id)).map((h) => ({
  id: h.id,
  name: h.name,
  email: `${h.name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}@hotelify.com`,
  title: h.title,
  property: h.property,
}));

/** SQL literal for a value of a known column type. */
function lit(v: unknown, type?: "uuid[]" | "text[]" | "jsonb" | string): string {
  if (type === "jsonb") return jsonb(v);
  if (type === "uuid[]") return uuidArray(v as string[]);
  if (type === "text[]") return textArray(v as string[]);
  if (type && v !== null && v !== undefined) return `${sqlLiteral(v)}::${type}`;
  return sqlLiteral(v);
}

/** Rows (objects keyed by column) → insert statements, with casts for typed columns. */
function insertRows(table: string, rows: object[], types: Record<string, string> = {}): string {
  return insert(
    table,
    rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, lit(v, types[k])])))
  );
}

export function buildDemoSeedSql(): string {
  const c = sqlLiteral(DEMO_COMPANY_ID);
  const userKeys = new Set(USERS.map((u) => u.id));
  const ids: IdResolver = {
    member: (k) => (userKeys.has(k) ? memberId(k) : null),
    vendor: (k) => vendorId(k),
    property: (code) => propertyId(code),
  };

  const parts: string[] = [
    "-- Generated by scripts/db/generate-seed.ts from lib/seed. Do not edit by hand.",
    "-- Loads the Hotelify Group demo into the spend schema. Local/dev databases only.",
    "",
    `insert into spend.companies (id, name, slug) values (${c}, ${sqlLiteral(DEMO_COMPANY.name)}, ${sqlLiteral(DEMO_COMPANY.slug)});`,
    "",
  ];

  parts.push(
    insert(
      "members",
      USERS.map((u) => ({
        id: sqlLiteral(memberId(u.id)),
        company_id: c,
        seed_key: sqlLiteral(u.id),
        name: sqlLiteral(u.name),
        email: sqlLiteral(u.email.toLowerCase()),
        role: `${sqlLiteral(ROLE_TO_DB[u.role])}::spend.member_role`,
        title: sqlLiteral(u.title),
        all_properties: sqlLiteral(u.scope === "all"),
        approval_limit_cents: sqlLiteral(nullableDollarsToCents(u.approvalLimit)),
        status: `${sqlLiteral(u.status)}::spend.member_status`,
        last_active_at: sqlLiteral(u.lastActiveAt),
      }))
    )
  );

  parts.push(
    insert(
      "members",
      ON_FILE_PEOPLE.map((p) => ({
        id: sqlLiteral(memberId(p.id)),
        company_id: c,
        seed_key: sqlLiteral(p.id),
        name: sqlLiteral(p.name),
        email: sqlLiteral(p.email),
        role: `'department_head'::spend.member_role`,
        title: sqlLiteral(p.title),
        all_properties: "false",
        approval_limit_cents: "0",
        status: `'active'::spend.member_status`,
        app_access: "false",
      }))
    )
  );

  parts.push(
    insert(
      "properties",
      PROPERTIES.map((p) => ({
        id: sqlLiteral(propertyId(p.code)),
        company_id: c,
        code: sqlLiteral(p.code),
        name: sqlLiteral(p.name),
        short_name: sqlLiteral(p.shortName),
        city: sqlLiteral(p.city),
        state: sqlLiteral(p.state),
        region: sqlLiteral(p.region),
        brand: sqlLiteral(p.brand),
        rooms: sqlLiteral(p.rooms),
        gm_member_id: sqlLiteral(memberId(p.gmUserId)),
        outlets: jsonb(p.outlets),
        details: jsonb(propertyDetailsToDb(p)),
      }))
    )
  );

  parts.push(
    insert(
      "member_properties",
      [
        ...USERS.flatMap((u) => (u.scope === "all" ? [] : u.scope.map((code) => ({ company_id: c, member_id: sqlLiteral(memberId(u.id)), property_id: sqlLiteral(propertyId(code)) })))),
        ...ON_FILE_PEOPLE.map((p) => ({ company_id: c, member_id: sqlLiteral(memberId(p.id)), property_id: sqlLiteral(propertyId(p.property)) })),
      ]
    )
  );

  parts.push(
    insert(
      "gl_accounts",
      CHART_OF_ACCOUNTS.map((a) => ({
        id: sqlLiteral(seedUuid("gl", a.code)),
        company_id: c,
        code: sqlLiteral(a.code),
        name: sqlLiteral(a.name),
        type: sqlLiteral(a.type),
        department: a.department ? `${sqlLiteral(a.department)}::spend.usali_department` : "null",
        active: sqlLiteral(a.active),
        required_dimensions: textArray(a.requiredDimensions),
        sage_record_no: sqlLiteral(a.id),
      }))
    )
  );

  parts.push(
    insert(
      "approval_rules",
      WORKFLOW_RULES.map((r, i) => ({
        id: sqlLiteral(seedUuid("rule", r.id)),
        company_id: c,
        seed_key: sqlLiteral(r.id),
        name: sqlLiteral(r.name),
        position: sqlLiteral(i),
        condition_groups: jsonb(r.conditionGroups),
        steps: jsonb(r.steps),
        active: sqlLiteral(r.active),
      }))
    )
  );

  parts.push(
    insert(
      "vendors",
      VENDORS.map((v) => ({
        id: sqlLiteral(vendorId(v.id)),
        company_id: c,
        seed_key: sqlLiteral(v.id),
        name: sqlLiteral(v.name),
        initials: sqlLiteral(v.initials),
        category: `${sqlLiteral(v.category)}::spend.usali_department`,
        city: sqlLiteral(v.city),
        state: sqlLiteral(v.state),
        status: `${sqlLiteral(v.status.replace("-", "_"))}::spend.vendor_status`,
        net_terms: sqlLiteral(v.netTerms),
        default_method: `${sqlLiteral(v.defaultMethod === "ach" ? "ach" : "flexpay")}::spend.payment_method`,
        bank_name: sqlLiteral(v.bank.bankName),
        routing_last4: sqlLiteral(v.bank.routingLast4),
        account_last4: sqlLiteral(v.bank.accountLast4),
        bank_verified_at: sqlLiteral(v.bank.verifiedAt),
        w9_status: sqlLiteral(v.w9),
        details: jsonb({
          defaultMethod: v.defaultMethod,
          bankLastChangedAt: v.bank.lastChangedAt,
          bankHistory: v.bankHistory,
          certificateOfInsurance: v.certificateOfInsurance,
          contract: v.contract.status === "on-file" ? { ...v.contract, monthlyAmountCents: nullableDollarsToCents(v.contract.monthlyAmount), monthlyAmount: undefined } : v.contract,
          propertiesServed: v.propertiesServed,
          contact: v.contact,
          address: v.address,
          totalSpendCents: dollarsToCents(v.totalSpend),
          spendLast30DaysCents: dollarsToCents(v.spendLast30Days),
        }),
        created_at: sqlLiteral(v.createdAt),
      }))
    )
  );

  const invoices: Record<string, string>[] = [];
  const lines: Record<string, string>[] = [];
  const approvals: Record<string, string>[] = [];
  for (const b of BILLS) {
    const r = billToRows(b, invoiceId(b.id), DEMO_COMPANY_ID, ids);
    const i = r.invoice;
    invoices.push({
      id: sqlLiteral(i.id),
      company_id: c,
      seed_key: sqlLiteral(i.seed_key),
      vendor_id: sqlLiteral(i.vendor_id),
      invoice_number: sqlLiteral(i.invoice_number),
      po_number: sqlLiteral(i.po_number),
      property_id: sqlLiteral(i.property_id),
      allocated_property_ids: uuidArray(i.allocated_property_ids),
      allocation: i.allocation ? jsonb(i.allocation) : "null",
      department: `${sqlLiteral(i.department)}::spend.usali_department`,
      gl_account_code: sqlLiteral(i.gl_account_code),
      description: sqlLiteral(i.description),
      subtotal_cents: sqlLiteral(i.subtotal_cents),
      tax_cents: sqlLiteral(i.tax_cents),
      total_cents: sqlLiteral(i.total_cents),
      received_via: sqlLiteral(i.received_via),
      received_at: sqlLiteral(i.received_at),
      invoice_date: sqlLiteral(i.invoice_date),
      due_date: sqlLiteral(i.due_date),
      net_terms: sqlLiteral(i.net_terms),
      period: sqlLiteral(i.period),
      status: `${sqlLiteral(i.status)}::spend.invoice_status`,
      payment_method: `${sqlLiteral(i.payment_method)}::spend.payment_method`,
      payment_rail: sqlLiteral(i.payment_rail),
      flexpay_term_days: sqlLiteral(i.flexpay_term_days),
      pay_date: sqlLiteral(i.pay_date),
      approval_chain: uuidArray(i.approval_chain),
      flags: textArray(i.flags),
      details: jsonb(i.details),
      created_by: sqlLiteral(i.created_by),
    });
    for (const li of r.lineItems)
      lines.push({
        company_id: c,
        invoice_id: sqlLiteral(li.invoice_id),
        position: sqlLiteral(li.position),
        description: sqlLiteral(li.description),
        quantity: sqlLiteral(li.quantity),
        unit: sqlLiteral(li.unit),
        unit_price_cents: sqlLiteral(li.unit_price_cents),
        amount_cents: sqlLiteral(li.amount_cents),
      });
    for (const a of r.approvals)
      approvals.push({
        company_id: c,
        invoice_id: sqlLiteral(a.invoice_id),
        round: sqlLiteral(a.round),
        step_index: sqlLiteral(a.step_index),
        approver_member_id: sqlLiteral(a.approver_member_id),
        approver_role: `${sqlLiteral(a.approver_role)}::spend.member_role`,
        decision: sqlLiteral(a.decision),
        note: sqlLiteral(a.note),
        decided_at: sqlLiteral(a.decided_at),
      });
  }
  parts.push(insert("invoices", invoices), insert("invoice_line_items", lines), insert("approvals", approvals));
  parts.push(`insert into spend.audit_log(company_id, action, entity_type, entity_id, detail)
    select a.company_id, 'invoice.approval_skipped', 'invoices', a.invoice_id::text,
      jsonb_build_object('round', a.round, 'step', a.step_index, 'approver_member_id', a.approver_member_id, 'reason', 'over_limit')
    from spend.approvals a where a.decision = 'skipped';`);
  parts.push(buildCardAndExpenseSeedSql());
  return parts.join("\n");
}

/** Local-only sign-in accounts for a few demo members (Supabase local stack). */
export const LOCAL_DEMO_LOGINS = ["u-amanda", "u-dana", "u-jordan", "u-nina"] as const;
export const LOCAL_DEMO_PASSWORD = "atmos-local-demo";

export function buildLocalAuthSql(): string {
  const rows = LOCAL_DEMO_LOGINS.map((k) => {
    const u = USERS.find((x) => x.id === k)!;
    const id = sqlLiteral(seedUuid("auth-user", k));
    const email = sqlLiteral(u.email.toLowerCase());
    return { id, email, name: sqlLiteral(u.name) };
  });
  return [
    "-- Generated by scripts/db/generate-seed.ts. LOCAL SUPABASE ONLY: creates demo sign-ins",
    `-- (password ${LOCAL_DEMO_PASSWORD}) and links them to the demo members. Never run against a hosted project.`,
    "",
    ...rows.map(
      (r) => `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', ${r.id}, 'authenticated', 'authenticated', ${r.email}, extensions.crypt(${sqlLiteral(LOCAL_DEMO_PASSWORD)}, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', ${r.name}), now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), ${r.id}, ${r.id}, jsonb_build_object('sub', ${r.id}::text, 'email', ${r.email}, 'email_verified', true), 'email', now(), now(), now());`
    ),
    "",
    "update spend.members m set user_id = u.id from auth.users u where lower(u.email) = m.email and m.user_id is null;",
    "",
  ].join("\n");
}

/** Card and Expenses areas: cards, transactions, statements (+ payments, cash back), policies, expenses, receipts, reimbursements. */
export function buildCardAndExpenseSeedSql(): string {
  const company = DEMO_COMPANY_ID;
  const people = new Set([...USERS.map((u) => u.id), ...ON_FILE_PEOPLE.map((p) => p.id)]);
  const member = (k: string) => (people.has(k) ? memberId(k) : null);
  const byName = new Map([...USERS.map((u) => [u.name, u.id] as const), ...ON_FILE_PEOPLE.map((p) => [p.name, p.id] as const)]);
  const txnKeys = new Set(CARD_TRANSACTIONS.map((t) => t.id));
  const ids = {
    member,
    property: (code: string) => propertyId(code),
    card: (k: string) => cardId(k),
    cardTransaction: (k: string) => (txnKeys.has(k) ? cardTxnId(k) : null),
    expense: (k: string) => expenseId(k),
    memberByName: (name: string) => {
      const k = byName.get(name);
      return k ? memberId(k) : null;
    },
  };
  const out: string[] = ["-- Card and Expenses areas"];

  out.push(insertRows("cards", CARDS.map((card) => cardToRow(card, cardId(card.id), company, ids)), { type: "spend.card_type", status: "spend.card_status", allowed_categories: "text[]", details: "jsonb" }));
  out.push(
    insertRows(
      "card_transactions",
      CARD_TRANSACTIONS.map((t) => txnToRow(t, cardTxnId(t.id), company, ids)),
      { allocated_property_ids: "uuid[]", department: "spend.usali_department", status: "spend.card_txn_status", details: "jsonb" }
    )
  );

  const statements = CARD_STATEMENTS.map((st) => statementToRows(st, statementId(st.id), seedUuid("payment", `pay-${st.id}`), company));
  out.push(insertRows("statements", statements.map((x) => ({ ...x.statement, closed_at: `${x.statement.period_end}T23:59:59-04:00` }))));
  out.push(insertRows("payments", statements.flatMap((x) => (x.payment ? [x.payment] : [])), { method: "spend.payment_method" }));
  out.push(insertRows("payment_events", statements.flatMap((x) => (x.paymentEvent ? [x.paymentEvent] : [])), { status: "spend.payment_status" }));
  out.push(insertRows("cashback", statements.flatMap((x) => (x.cashback ? [x.cashback] : []))));

  out.push(insertRows("policies", EXPENSE_POLICIES.map((p) => policyToRow(p, company))));
  out.push(insertRows("expenses", EXPENSES.map((e) => expenseToRow(e, expenseId(e.id), company, ids)), { details: "jsonb" }));

  const txnById = new Map(CARD_TRANSACTIONS.map((t) => [t.id, t]));
  out.push(
    insertRows(
      "receipts",
      RECEIPTS.map((r) => {
        // Inbox receipts belong to the property of the charge they came from.
        const t = (r.matchedTransactionId && txnById.get(r.matchedTransactionId)) || CARD_TRANSACTIONS.find((x) => x.merchant === r.merchant && x.date === r.date && x.cardholderName === r.uploadedBy);
        const code = t && t.propertyCode !== "GROUP" ? t.propertyCode : null;
        return receiptToRow(r, receiptId(r.id), company, ids, code);
      })
    )
  );
  out.push(insertRows("reimbursements", batchesToRows(REIMBURSEMENT_BATCHES, EXPENSES, company, ids), { details: "jsonb" }));
  return out.join("\n");
}
