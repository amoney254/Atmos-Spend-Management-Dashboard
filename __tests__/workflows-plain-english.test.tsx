import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { WorkflowsView } from "@/components/billpay/workflows-view";
import { parseWorkflowText, rulesToText } from "@/lib/policy/workflow-text";
import { WORKFLOW_POLICY_TEXT } from "@/lib/seed/policies";
import { WORKFLOW_RULES } from "@/lib/seed/workflow-rules";
import { billsStore, chainForBill, rulesStore, usersStore } from "@/lib/stores/billpay-store";
import { actorName } from "@/lib/data/users";
import type { WorkflowRule } from "@/lib/types";

const names = (id: string, rules: WorkflowRule[]) => {
  const bill = billsStore.getState().find((b) => b.id === id)!;
  return chainForBill(bill, billsStore.getState(), rules, usersStore.getState()).map((s) => actorName(s.userId));
};

describe("Plain-English approval workflows", () => {
  beforeEach(() => {
    cleanup();
    rulesStore.reset();
    billsStore.reset();
    navState.pathname = "/billpay/workflows";
    navState.search = "view=plain";
  });

  it("the five seeded sentences read as the seeded rules and round-trip", () => {
    const parsed = parseWorkflowText(WORKFLOW_POLICY_TEXT, WORKFLOW_RULES).map((s) => s.rule);
    expect(parsed).toEqual(WORKFLOW_RULES);
    expect(rulesToText(WORKFLOW_RULES)).toBe(WORKFLOW_POLICY_TEXT);
  });

  it("produces the same approval chains for B-1001, B-1004 and B-1009", () => {
    const parsed = parseWorkflowText(WORKFLOW_POLICY_TEXT).map((s) => s.rule!);
    for (const id of ["B-1001", "B-1004", "B-1009"]) expect(names(id, parsed)).toEqual(names(id, WORKFLOW_RULES));
    expect(names("B-1004", parsed)).toEqual(["Dana Whitfield", "Amanda Yeung", "Marcus Bell"]);
  });

  it("saving asks for confirmation and writes the rules the Rules view shows", () => {
    render(<WorkflowsView />);
    const box = screen.getByLabelText("Approval rules") as HTMLTextAreaElement;
    expect(box.value).toBe(WORKFLOW_POLICY_TEXT);
    expect(screen.getAllByTestId("workflow-reading")).toHaveLength(5);
    fireEvent.change(box, { target: { value: box.value.replace("$10,000", "$20,000") } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = screen.getByRole("dialog", { name: "Save these 5 rules?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save rules" }));
    const rule2 = rulesStore.getState()[1];
    expect(rule2).toMatchObject({ id: "rule-2", conditionGroups: [[{ kind: "amount-over", amount: 20_000 }]] });
    expect(screen.getAllByTestId("step-sentence")[0].textContent).toContain("Every invoice needs approval from the property's general manager.");
  });

  it("flags a sentence with no approver and blocks saving", () => {
    render(<WorkflowsView />);
    const box = screen.getByLabelText("Approval rules") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: `${box.value}\n6. Invoices over $5,000 need a second look.` } });
    expect(screen.getByText(/can't tell who approves/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
