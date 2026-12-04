import type { Metadata } from "next";
import { AdminDashboardView } from "@/components/admin/dashboard-view";

export const metadata: Metadata = { title: "Librarian dashboard" };

export default function AdminDashboardPage() {
  return <AdminDashboardView />;
}
