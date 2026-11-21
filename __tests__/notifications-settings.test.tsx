import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { MyNotifications } from "@/components/settings/notifications/my-notifications";
import { CompanyDefaults } from "@/components/settings/notifications/company-defaults";
import { ToastStack } from "@/components/shared/toast-stack";
import { useToasts } from "@/lib/stores/toast-store";

function Toasts() {
  return <ToastStack toasts={useToasts()} />;
}
import { CURRENT_USER } from "@/lib/data/users";
import { eventsForUser, resetNotificationStores, userPrefsStore } from "@/lib/notifications-store";
import { billsStore } from "@/lib/stores/billpay-store";

function rowCheckbox(eventId: string, column: number) {
  const row = screen.getByTestId(`event-${eventId}`);
  return within(row).getAllByRole("checkbox")[column] as HTMLInputElement;
}
const COL = { email: 0, sms: 1, push: 2, slack: 3, teams: 4, inApp: 5 };

describe("Notification settings", { timeout: 30_000 }, () => {
  beforeEach(() => {
    cleanup();
    resetNotificationStores();
    billsStore.reset();
    navState.pathname = "/settings";
    navState.search = "tab=notifications";
  });

  it("enables the Teams column, with Amanda's seeded Teams preferences", () => {
    render(<MyNotifications user={CURRENT_USER} />);
    expect(within(screen.getByTestId("channel-Microsoft Teams")).getByText("Hotelify Group · connected by Priya Raman")).toBeInTheDocument();
    expect(within(screen.getByTestId("channel-Microsoft Teams")).getByText("Messages you directly in Teams")).toBeInTheDocument();
    expect(screen.queryByText("Ask an admin to connect Microsoft Teams")).not.toBeInTheDocument();
    const on = ["bill-approval", "bill-reminder", "payment-failed", "vendor-bank-change", "policy-info-needed", "connection-degraded"];
    for (const id of eventsForUser("u-amanda").map((e) => e.id)) {
      const box = rowCheckbox(id, COL.teams);
      expect(box).not.toBeDisabled();
      expect(box.checked).toBe(on.includes(id));
    }
  });

  it("Teams routing rules render, and adding a rule shows it in the list", () => {
    render(<CompanyDefaults />);
    const card = screen.getByTestId("teams-routing");
    expect(within(card).getAllByTestId("teams-rule")).toHaveLength(4);
    expect(within(card).getByText("Northeast properties")).toBeInTheDocument();
    expect(within(card).getByText("Hotel Finance > Northeast")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Add rule" }));
    fireEvent.change(screen.getByLabelText("Teams channel"), { target: { value: "Hotel Finance > West" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Add rule" }).at(-1)!);
    expect(within(screen.getByTestId("teams-routing")).getAllByTestId("teams-rule")).toHaveLength(5);
    expect(within(screen.getByTestId("teams-routing")).getByText("Hotel Finance > West")).toBeInTheDocument();
  });

  it("approving B-1001 from the Teams preview records it in the invoice history", () => {
    render(<MyNotifications user={CURRENT_USER} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview digest" }));
    const msg = screen.getByTestId("teams-approval-message");
    expect(within(msg).getByText("INV-88213")).toBeInTheDocument();
    expect(within(msg).getByText("Operating · NYC-MID")).toBeInTheDocument();
    fireEvent.click(within(msg).getByRole("button", { name: "Approve" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Approve this invoice" })).getByRole("button", { name: "Approve" }));
    const bill = billsStore.getState().find((b) => b.id === "B-1001")!;
    expect(bill.history.some((h) => h.action === "Approved from Microsoft Teams" && h.actor === "u-amanda")).toBe(true);
  });

  it("turning SMS off in Company defaults disables SMS for Amanda", () => {
    render(<CompanyDefaults />);
    fireEvent.click(screen.getByRole("switch", { name: "Allow SMS" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    cleanup();
    render(<MyNotifications user={CURRENT_USER} />);
    expect(rowCheckbox("payment-failed", COL.sms)).toBeDisabled();
    expect(rowCheckbox("payment-failed", COL.sms)).not.toBeChecked();
  });

  it("a change shows the save bar; Discard restores; Save shows the toast", () => {
    render(
      <>
        <MyNotifications user={CURRENT_USER} />
        <Toasts />
      </>
    );
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    const box = rowCheckbox("statement-ready", COL.push);
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(rowCheckbox("statement-ready", COL.push)).not.toBeChecked();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    fireEvent.click(rowCheckbox("statement-ready", COL.push));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Notification preferences saved.")).toBeInTheDocument();
    expect(userPrefsStore.getState()["u-amanda"].channels["statement-ready"].push).toBe(true);
  });

  it("a required row can't be unchecked", () => {
    render(<MyNotifications user={CURRENT_USER} />);
    const email = rowCheckbox("security", COL.email);
    expect(email).toBeChecked();
    expect(email).toBeDisabled();
    fireEvent.click(email);
    expect(rowCheckbox("security", COL.email)).toBeChecked();
    expect(within(screen.getByTestId("event-security")).getAllByLabelText("Locked").length).toBe(2);
  });

  it("the header checkbox toggles a column within its Card only", () => {
    render(<MyNotifications user={CURRENT_USER} />);
    const header = screen.getByRole("checkbox", { name: "All Push in Payments and credit" });
    fireEvent.click(header);
    const card = screen.getByTestId("category-payments");
    const rows = within(card).getAllByRole("row").slice(1);
    for (const r of rows) expect(within(r).getAllByRole("checkbox")[COL.push]).toBeChecked();
    expect(rowCheckbox("balance-low", COL.push)).not.toBeChecked();
  });
});
