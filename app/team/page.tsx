"use client";

import { PageBody, PageHeader } from "@/components/shared/page-header";
import { UsersPanel } from "@/components/billpay/users-roles";

export default function TeamPage() {
  return (
    <PageBody>
      <PageHeader title="Team" subtitle="Everyone with access to ΛTMOS at Hotelify Group." />
      <UsersPanel allowDeactivate />
    </PageBody>
  );
}
