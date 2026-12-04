import type { Metadata } from "next";
import { SettingsView } from "@/components/admin/settings-view";

export const metadata: Metadata = { title: "Rules & settings" };

export default function SettingsPage() {
  return <SettingsView />;
}
