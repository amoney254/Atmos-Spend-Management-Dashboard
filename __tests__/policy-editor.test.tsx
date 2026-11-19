import { navState } from "./test-utils";
import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { CardPoliciesView } from "@/components/card/policies-view";
import { cardTxnsStore } from "@/lib/stores/card-store";
import { currentDoc, detailsStore, evaluateTxns, policyInterpreter, policyVersionsStore, resetPolicyStores, tripsStore } from "@/lib/stores/policy-store";

function t5004Status() {
  const doc = currentDoc(policyVersionsStore.getState(), "card");
  return evaluateTxns(cardTxnsStore.getState(), policyInterpreter.interpret(doc.text), detailsStore.getState(), tripsStore.getState()).get("T-5004")?.status;
}

describe("Policy editor", () => {
  beforeEach(() => {
    cleanup();
    resetPolicyStores();
    cardTxnsStore.reset();
    navState.pathname = "/card/policies";
    navState.search = "";
  });

  it("raising the meal limit to $110 moves T-5004 from outside to within", async () => {
    expect(t5004Status()).toBe("outside");
    render(<CardPoliciesView />);
    const box = screen.getByLabelText("Card Policies text") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: box.value.replace("$75 per person", "$110 per person") } });

    await waitFor(() => {
      const tile = screen.getByText("Changed from current policy").closest("div")!.parentElement!;
      expect(Number(within(tile).getByText(/^\d[\d,]*$/, { selector: ".sr-only" }).textContent!.replace(/,/g, ""))).toBeGreaterThanOrEqual(1);
    });
    expect(within(screen.getByRole("table", { name: "Changed results" })).getByText("Marlowe's Steakhouse")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save and apply" }));
    expect(currentDoc(policyVersionsStore.getState(), "card").version).toBe(4);
    expect(t5004Status()).toBe("within");
  });
});
