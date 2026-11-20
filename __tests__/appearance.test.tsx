import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { APPEARANCE_KEY, HEAD_SCRIPT, WALLPAPERS } from "@/lib/appearance";
import { BACKDROPS } from "@/lib/photos";
import { SettingsView } from "@/components/settings/settings-view";

const runHead = () => new Function(HEAD_SCRIPT)();

describe("appearance", () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.removeAttribute("data-wallpaper");
    document.documentElement.removeAttribute("data-window");
  });

  it("offers Dynamic, the four backdrops as photos, six colors and two gradients, and no page photos", () => {
    expect(WALLPAPERS.map((w) => w.label)).toEqual(["Dynamic", "Morning", "Day", "Dusk", "Night", "Stone", "Sand", "Sage", "Mist", "Lilac", "Graphite", "Dawn", "Tide"]);
    const photos = WALLPAPERS.filter((w) => w.kind === "photo").map((w) => w.id);
    expect(photos.sort()).toEqual(Object.keys(BACKDROPS).sort());
    expect(WALLPAPERS.find((w) => w.id === "graphite")?.css).toBe("#2C2C2E");
    expect(WALLPAPERS.find((w) => w.id === "dawn")?.css).toContain("#F3D9C4");
  });

  it("the head script applies the saved choice before paint, and defaults safely", () => {
    runHead();
    expect(document.documentElement.dataset.wallpaper).toBe("dynamic");
    expect(document.documentElement.dataset.window).toBe("solid");
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ wallpaper: "graphite", window: "frosted" }));
    runHead();
    expect(document.documentElement.dataset.wallpaper).toBe("graphite");
    expect(document.documentElement.dataset.window).toBe("frosted");
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ wallpaper: "olive-light", window: "glass" }));
    runHead();
    expect(document.documentElement.dataset.wallpaper).toBe("dynamic");
    localStorage.setItem(APPEARANCE_KEY, "{not json");
    expect(() => runHead()).not.toThrow();
  });

  it("Settings › Appearance changes the wallpaper and window live and saves them", () => {
    navState.pathname = "/settings";
    navState.search = "tab=appearance";
    render(<SettingsView />);
    const sage = screen.getByRole("radio", { name: "Sage" });
    fireEvent.click(sage);
    expect(sage).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.dataset.wallpaper).toBe("sage");
    fireEvent.click(screen.getByRole("tab", { name: "Frosted" }));
    expect(document.documentElement.dataset.window).toBe("frosted");
    expect(JSON.parse(localStorage.getItem(APPEARANCE_KEY)!)).toEqual({ wallpaper: "sage", window: "frosted" });
  });
});
