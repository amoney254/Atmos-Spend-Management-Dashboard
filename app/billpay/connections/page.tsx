import { redirect } from "next/navigation";

// PMS Connections moved to Settings › Connections.
export default function ConnectionsPage() {
  redirect("/settings?tab=connections");
}
