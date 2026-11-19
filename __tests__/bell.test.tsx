import "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { TopBar } from "@/components/layout/topbar";
import { resetNotificationStores, setMyChannel, saveMyPrefs } from "@/lib/notifications-store";

function openBell() {
  fireEvent.click(screen.getByRole("button", { name: /notifications/i }));
  return screen.getAllByTestId("bell-row");
}

describe("Bell", () => {
  beforeEach(() => {
    cleanup();
    resetNotificationStores();
  });

  it("lists in-app notifications with facts, and mark all as read clears the unread dots", () => {
    render(<TopBar onOpenPalette={() => {}} />);
    const rows = openBell();
    expect(rows.length).toBeGreaterThan(15);
    expect(screen.getByText("Sysco INV-88213 · $16,780.40 · Hotelify Midtown")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Unread").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(screen.queryAllByLabelText("Unread")).toHaveLength(0);
  });

  it("turning off in-app for Card transaction posted removes those rows; security alerts stay", () => {
    render(<TopBar onOpenPalette={() => {}} />);
    expect(openBell().some((r) => r.dataset.event === "card-posted")).toBe(true);
    cleanup();
    setMyChannel("u-amanda", "card-posted", "inApp", false);
    saveMyPrefs("u-amanda");
    render(<TopBar onOpenPalette={() => {}} />);
    const rows = openBell();
    expect(rows.some((r) => r.dataset.event === "card-posted")).toBe(false);
    expect(rows.some((r) => r.dataset.event === "security")).toBe(true);
  });
});
