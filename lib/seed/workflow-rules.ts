import type { WorkflowRule } from "@/lib/types";

export const WORKFLOW_RULES: WorkflowRule[] = [
  { id: "rule-1", name: "Every invoice", conditionGroups: [], steps: [{ kind: "role", role: "General Manager", mode: "any" }], active: true },
  { id: "rule-2", name: "Over $10,000", conditionGroups: [[{ kind: "amount-over", amount: 10_000 }]], steps: [{ kind: "role", role: "Regional Controller", mode: "any" }], active: true },
  {
    id: "rule-3",
    name: "Over $100,000 or capex",
    conditionGroups: [[{ kind: "amount-over", amount: 100_000 }], [{ kind: "gl-is-capex" }]],
    steps: [{ kind: "role", role: "CFO", mode: "any" }],
    active: true,
  },
  { id: "rule-4", name: "FlexPay", conditionGroups: [[{ kind: "method-is-flexpay" }]], steps: [{ kind: "role", role: "Regional Controller", mode: "any" }], active: true },
  { id: "rule-5", name: "Vendor's first invoice", conditionGroups: [[{ kind: "vendor-is-new" }]], steps: [{ kind: "role", role: "AP Manager", mode: "any" }], active: true },
];
