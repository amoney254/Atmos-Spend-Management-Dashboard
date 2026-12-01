import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ApprovalsCard } from "@/components/billpay/detail/approvals-card";

describe("approval routing timeline", () => {
  it("labels skipped steps and keeps the sufficient approver waiting", () => {
    render(<ApprovalsCard steps={[
      { userId: "u-dana", role: "General Manager", status: "skipped", reason: "over_limit" },
      { userId: "u-amanda", role: "Regional Controller", status: "pending" },
    ]} />);
    expect(screen.getByText("Skipped, over limit")).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.queryByText("Approved")).not.toBeInTheDocument();
  });
  it("explains blocked empty chains", () => {
    render(<ApprovalsCard steps={[]} needsRuleChange />);
    expect(screen.getByText(/Needs approval rule change/)).toBeInTheDocument();
  });
});
