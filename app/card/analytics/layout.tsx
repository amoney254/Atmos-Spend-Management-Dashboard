import { notFound } from "next/navigation";
import { isLaunchHref } from "@/lib/launch-scope";

/** Keep the future implementation, but block direct and nested app entry at launch. */
export default function LaunchGate({ children }: { children: React.ReactNode }) {
  if (!isLaunchHref("/card/analytics")) notFound();
  return children;
}
