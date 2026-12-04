import type { Metadata } from "next";
import { RequestsView } from "@/components/admin/requests-view";

export const metadata: Metadata = { title: "Requests and notices" };

export default function RequestsPage() {
  return <RequestsView />;
}
