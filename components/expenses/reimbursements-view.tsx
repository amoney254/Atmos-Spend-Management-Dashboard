"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/primitives/card";
import { Pill } from "@/components/primitives/pill";
import { PageBody, PageHeader, SectionHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { formatDate, formatDateLong, money } from "@/lib/format";
import { useBatches, useExpenses } from "@/lib/stores/expenses-store";

export function ReimbursementsView() {
  const batches = useBatches();
  const expenses = useExpenses();
  const [open, setOpen] = useState<string | null>(batches[0]?.id ?? null);
  return (
    <PageBody>
      <PageHeader title="Reimbursements" subtitle="Out-of-pocket expenses paid back by ACH every Friday. Monthly stipends are paid in the first batch of each month." />
      <Card className="p-0">
        <SectionHeader title="Batches" description={`${batches.length} batches`} />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-[0.8125rem]">
            <thead>
              <tr className="border-b border-border text-left text-[max(11px,0.75rem)] font-normal text-text-tertiary">
                <th scope="col" className="w-10 px-4 py-2.5" />
                <th scope="col" className="px-4 py-2.5 font-normal">Batch</th>
                <th scope="col" className="px-4 py-2.5 font-normal">Employees</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Total</th>
                <th scope="col" className="px-4 py-2.5 font-normal">ACH date</th>
                <th scope="col" className="px-4 py-2.5 font-normal">Status</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => {
                const items = expenses.filter((e) => b.expenseIds.includes(e.id));
                const people = new Set([...items.map((e) => e.employeeName), ...(b.stipends ?? []).map((st) => st.employeeName)]);
                const isOpen = open === b.id;
                return (
                  <Fragment key={b.id}>
                    <tr className="cursor-pointer border-b border-border hover:bg-surface-2" style={{ height: "2.75rem" }} onClick={() => setOpen(isOpen ? null : b.id)}>
                      <td className="px-4">
                        <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} batch ${b.id}`} onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : b.id); }} className="text-text-tertiary">
                          <ChevronRight size="0.8125rem" className={cn("transition-transform", isOpen && "rotate-90")} />
                        </button>
                      </td>
                      <td className="px-4 tabular-nums">{b.id}</td>
                      <td className="px-4">{people.size}</td>
                      <td className="px-4 text-right tabular-nums">{money(b.total)}</td>
                      <td className="px-4">{formatDateLong(b.achDate)}</td>
                      <td className="px-4"><Pill tone={b.status === "paid" ? "positive" : "neutral"}>{b.status === "paid" ? "Paid by ACH" : "Scheduled"}</Pill></td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-border bg-surface-sunken">
                        <td colSpan={6} className="px-4 py-3">
                          <ul className="flex flex-col gap-1.5 pl-10 text-[max(11px,0.75rem)]">
                            {items.map((e) => (
                              <li key={e.id} className="flex flex-wrap justify-between gap-3">
                                <span className="text-text-primary">{e.employeeName} · {e.merchant} · {e.category}</span>
                                <span className="tabular-nums text-text-secondary">{formatDate(e.date)} · {money(e.amount)}</span>
                              </li>
                            ))}
                            {(b.stipends ?? []).map((st) => (
                              <li key={`${st.stipendId}-${st.employeeId}`} className="flex flex-wrap justify-between gap-3" data-testid="stipend-line">
                                <span className="text-text-primary">
                                  {st.employeeName} · <Link href={`/expenses/recurring?item=${st.stipendId}`} className="underline underline-offset-2">{st.name}</Link> · Stipend
                                </span>
                                <span className="tabular-nums text-text-secondary">{formatDate(b.achDate)} · {money(st.amount)}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </PageBody>
  );
}
