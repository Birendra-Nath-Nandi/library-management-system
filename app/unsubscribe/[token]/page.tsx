import type { Metadata } from "next";
import { UnsubscribeCard } from "@/components/auth/unsubscribe-card";

export const metadata: Metadata = { title: "Stop e-mails" };

export default function UnsubscribePage({ params }: { params: { token: string } }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <UnsubscribeCard token={params.token} />
    </main>
  );
}
