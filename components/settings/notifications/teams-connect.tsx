"use client";

import { useCurrentUser } from "@/components/data/viewer-context";
import { Button } from "@/components/primitives/button";
import { Modal } from "@/components/primitives/modal";
import { companyStore } from "@/lib/notifications-store";

import { actionTimestamp } from "@/lib/seed/clock";
import { toast } from "@/lib/stores/toast-store";

/** Connecting Microsoft Teams: an admin signs in to Microsoft. In this demo, confirming marks it connected. */
export function TeamsConnectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useCurrentUser();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect Microsoft Teams"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              companyStore.setState((c) => ({ ...c, teams: { connected: true, workspace: "Hotelify Group", tenant: "hotelify.onmicrosoft.com", connectedBy: me.id, connectedAt: actionTimestamp() } }));
              toast("Microsoft Teams connected.");
              onClose();
            }}
          >
            Connect
          </Button>
        </>
      }
    >
      <p className="text-[0.8125rem] text-text-secondary">An admin signs in to Microsoft with an account that can add apps to the Hotelify Group tenant. ΛTMOS then sends notifications and approval requests in Teams, and receives replies with receipts and memos.</p>
    </Modal>
  );
}
