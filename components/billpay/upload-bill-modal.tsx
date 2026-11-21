"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, UploadCloud } from "lucide-react";
import { Modal } from "@/components/primitives/modal";
import { Button } from "@/components/primitives/button";
import { cn } from "@/lib/utils";
import { BILL_INBOX_ADDRESS } from "@/lib/config/company";
import { createDraftFromUpload } from "@/lib/stores/billpay-store";
import { toast } from "@/lib/stores/toast-store";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  return (
    <Button
      size="sm"
      onClick={() => {
        try {
          void navigator.clipboard?.writeText(text);
        } catch {
          // Clipboard blocked; the address is still visible to copy by hand.
        }
        toast("Copied to clipboard.");
      }}
      aria-label={`${label} ${text}`}
    >
      <Copy size="0.8125rem" />
      {label}
    </Button>
  );
}

export function InboxAddress() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2.5">
      <div>
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">Forward invoices to</p>
        <p className="text-[0.8125rem] text-text-primary">{BILL_INBOX_ADDRESS}</p>
      </div>
      <CopyButton text={BILL_INBOX_ADDRESS} />
    </div>
  );
}

export function UploadBillModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    const draft = createDraftFromUpload(file.name);
    toast(`Draft created from ${file.name}.`);
    onClose();
    router.push(`/billpay/bills/${draft.id}`);
  }

  return (
    <Modal open={open} onClose={onClose} title="Upload invoice" footer={<Button onClick={onClose}>Close</Button>}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn("flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center transition-colors", dragging ? "border-text-primary bg-surface-2" : "border-border-strong bg-surface-1")}
      >
        <UploadCloud size="1.25rem" className="text-text-tertiary" />
        <p className="text-[0.8125rem] text-text-primary">Drop a PDF or image here</p>
        <p className="text-[max(11px,0.75rem)] text-text-tertiary">ΛTMOS reads the vendor, amounts and dates into a draft.</p>
        <Button size="sm" className="mt-2" onClick={() => inputRef.current?.click()} data-autofocus>
          Choose file
        </Button>
        <input ref={inputRef} type="file" accept=".pdf,image/*" className="sr-only" aria-label="Choose invoice file" onChange={(e) => handleFiles(e.target.files)} />
      </div>
      <div className="mt-4">
        <InboxAddress />
      </div>
    </Modal>
  );
}
