import type { Metadata } from "next";
import { DigitalCardView } from "@/components/member/digital-card-view";

export const metadata: Metadata = { title: "Digital Card" };

export default function CardPage() {
  return <DigitalCardView />;
}
