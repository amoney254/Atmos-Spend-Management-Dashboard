import type { VendorRequest } from "@/lib/types";
import { VENDORS } from "./bills";
import { NEW_VENDOR_PENDING } from "./vendors";

const lather = VENDORS.find((v) => v.name === "Lather and Co. Amenities")!;
const pinnacle = VENDORS.find((v) => v.name === NEW_VENDOR_PENDING)!;

export const VENDOR_REQUESTS: VendorRequest[] = [
  {
    id: "VR-201",
    type: "bank-details-changed",
    vendorId: lather.id,
    requestedBy: "Vendor portal · Lather and Co. Amenities",
    requestedAt: "2026-10-12T14:08:00-04:00",
    changes: [
      { field: "Bank name", current: lather.bank.bankName, requested: "First Republic Trust" },
      { field: "Routing number", current: `•••••${lather.bank.routingLast4}`, requested: "•••••0417" },
      { field: "Account number", current: `••••${lather.bank.accountLast4}`, requested: "••••6620" },
      { field: "Remittance email", current: lather.contact.email, requested: "ar@lather-co-payments.com" },
    ],
    microDepositVerified: false,
    callbackRecorded: false,
    status: "pending",
    requestedBank: { bankName: "First Republic Trust", routingLast4: "0417", accountLast4: "6620" },
  },
  {
    id: "VR-202",
    type: "new-vendor",
    vendorId: pinnacle.id,
    requestedBy: "u-jordan",
    requestedAt: "2026-10-16T11:30:00-04:00",
    changes: [
      { field: "Name", current: "—", requested: pinnacle.name },
      { field: "Category", current: "—", requested: "Property Operations and Maintenance" },
      { field: "Net terms", current: "—", requested: pinnacle.netTerms },
      { field: "Bank name", current: "—", requested: pinnacle.bank.bankName },
      { field: "Account number", current: "—", requested: `••••${pinnacle.bank.accountLast4}` },
      { field: "W-9", current: "—", requested: "On file" },
    ],
    microDepositVerified: true,
    callbackRecorded: false,
    status: "pending",
  },
];
