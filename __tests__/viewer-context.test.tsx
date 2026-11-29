import "./test-utils";
// The UI's "me": the demo's Amanda in seed mode, the signed-in member in
// supabase mode (role, scope and approval limit drive greetings, "waiting on
// you", approve buttons, the avatar menu and the property picker).

import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { resolveViewer, SEED_VIEWER, viewerAsUser, viewerPropertyCodes } from "@/lib/auth/viewer-context";
import type { Membership } from "@/lib/auth/types";
import { ViewerProvider, useCurrentUser, useVisibleProperties } from "@/components/data/viewer-context";
import { PropertyScopePill } from "@/components/shared/property-scope-pill";
import { TopBar } from "@/components/layout/topbar";
import { billsNeedingApprovalBy } from "@/lib/data/bills";
import { BILLS } from "@/lib/seed/bills";

const DANA: Membership = {
  memberId: "m-dana",
  companyId: "c-1",
  companyName: "Hotelify Group",
  uiUserId: "u-dana",
  name: "Dana Whitfield",
  email: "dana.whitfield@hotelify.com",
  role: "General Manager",
  title: "General Manager",
  scope: ["NYC-MID"],
  approvalLimit: 25_000,
  requiresMfa: true,
};

afterEach(() => cleanup());

describe("resolveViewer", () => {
  it("is the demo's Amanda in seed mode, whoever is signed in", () => {
    expect(resolveViewer("seed", null)).toEqual(SEED_VIEWER);
    expect(resolveViewer("seed", DANA)).toEqual(SEED_VIEWER);
    expect(SEED_VIEWER).toMatchObject({ uiUserId: "u-amanda", name: "Amanda Yeung", role: "Regional Controller", scope: "all", companyName: "Hotelify Group", requiresMfa: true });
  });

  it("is the signed-in member in supabase mode, with their role and scope", () => {
    expect(resolveViewer("supabase", DANA)).toMatchObject({ uiUserId: "u-dana", role: "General Manager", scope: ["NYC-MID"], approvalLimit: 25_000 });
    expect(resolveViewer("supabase", null)).toBeNull();
  });

  it("turns into a User for approval helpers, and reports property scope", () => {
    expect(viewerAsUser(resolveViewer("supabase", DANA)!)).toMatchObject({ id: "u-dana", role: "General Manager", scope: ["NYC-MID"], status: "active" });
    expect(viewerPropertyCodes(SEED_VIEWER)).toBeNull();
    expect(viewerPropertyCodes(resolveViewer("supabase", DANA))).toEqual(["NYC-MID"]);
  });
});

function Probe() {
  const me = useCurrentUser();
  const visible = useVisibleProperties();
  return (
    <p>
      {me.id}|{me.name}|{visible.map((p) => p.code).join(",")}|{billsNeedingApprovalBy(BILLS, me.id).length}
    </p>
  );
}

describe("viewer in components", () => {
  it("defaults to the demo viewer without a provider (seed)", () => {
    render(<Probe />);
    expect(screen.getByText(/^u-amanda\|Amanda Yeung\|/)).toBeInTheDocument();
    expect(screen.getByText(/^u-amanda/).textContent?.split("|")[2].split(",")).toHaveLength(12);
  });

  it("follows the signed-in member: their id, waiting-on-you count and properties", () => {
    render(
      <ViewerProvider viewer={resolveViewer("supabase", DANA)}>
        <Probe />
      </ViewerProvider>
    );
    const [id, name, codes, waiting] = screen.getByText(/^u-dana/).textContent!.split("|");
    expect([id, name, codes]).toEqual(["u-dana", "Dana Whitfield", "NYC-MID"]);
    expect(Number(waiting)).toBe(billsNeedingApprovalBy(BILLS, "u-dana").length);
    expect(Number(waiting)).not.toBe(billsNeedingApprovalBy(BILLS, "u-amanda").length);
  });

  it("the property picker lists only the member's properties", () => {
    render(
      <ViewerProvider viewer={resolveViewer("supabase", DANA)}>
        <PropertyScopePill />
      </ViewerProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: /Property scope: All properties \(1\)/ }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["All properties (1)", expect.stringMatching(/^Hotelify .*Midtown/)]);
  });

  it("the avatar menu names the signed-in member", () => {
    render(
      <ViewerProvider viewer={resolveViewer("supabase", DANA)}>
        <TopBar onOpenPalette={() => {}} />
      </ViewerProvider>
    );
    expect(screen.getByRole("button", { name: "Account menu for Dana Whitfield" })).toBeInTheDocument();
  });
});
