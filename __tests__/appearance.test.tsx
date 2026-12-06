import "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { APPEARANCE_KEY, HEAD_SCRIPT, applyAppearance } from "@/lib/appearance";
import { AppearancePanel } from "@/components/settings/appearance-panel";
import { resetAppearance } from "@/lib/stores/appearance-store";

describe("launch appearance", () => {
  beforeEach(() => { cleanup(); localStorage.clear(); resetAppearance(); });
  it("old saved decorations cannot reactivate glass or wallpaper at first paint", () => {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ theme: "dark", wallpaper: "black", box: "black", boxStyle: "glass" }));
    new Function(HEAD_SCRIPT)();
    expect(document.documentElement.dataset).toMatchObject({ theme: "dark", wallpaper: "white", box: "grey", boxStyle: "solid" });
    applyAppearance({ theme: "light", wallpaper: "black", box: "black", boxStyle: "glass" });
    expect(document.documentElement.dataset).toMatchObject({ theme: "light", wallpaper: "white", box: "grey", boxStyle: "solid" });
  });
  it("keeps light, dark and system mode controls", () => {
    render(<AppearancePanel />);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(JSON.parse(localStorage.getItem(APPEARANCE_KEY)!).theme).toBe("dark");
    expect(screen.queryByText("Wallpaper")).toBeNull();
    expect(screen.queryByText("Liquid glass")).toBeNull();
  });
});
