import { redirect } from "next/navigation";
import { HOME_HREF } from "@/components/layout/nav-config";

export default function Home() {
  redirect(HOME_HREF);
}
