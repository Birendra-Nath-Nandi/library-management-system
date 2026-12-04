import type { Metadata } from "next";
import { LibraryInfoView } from "@/components/library/info-view";

export const metadata: Metadata = { title: "Library info" };

export default function LibraryInfoPage() {
  return <LibraryInfoView />;
}
