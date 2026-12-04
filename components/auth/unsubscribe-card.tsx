"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, MailX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Opened from the link in a library e-mail. Confirms that e-mails have stopped; no sign-in needed. */
export function UnsubscribeCard({ token }: { token: string }) {
  const [state, setState] = useState<{ status: "working" } | { status: "done"; name: string } | { status: "bad"; error: string }>({ status: "working" });
  useEffect(() => {
    fetch("/api/unsubscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => {
        const b = await r.json();
        setState(r.ok ? { status: "done", name: b.name } : { status: "bad", error: b.error ?? "Something went wrong." });
      })
      .catch(() => setState({ status: "bad", error: "Could not reach the library. Try the link again." }));
  }, [token]);
  return (
    <Card className="w-full max-w-md text-center">
      <CardHeader>
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          {state.status === "working" ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" /> : <MailX className="h-6 w-6" aria-hidden="true" />}
        </div>
        <CardTitle>{state.status === "done" ? "E-mails stopped" : state.status === "bad" ? "Link not valid" : "Stopping e-mails"}</CardTitle>
        <CardDescription>
          {state.status === "done" && `${state.name.split(" ")[0]}, you will no longer get e-mails from the MIT Central Library. Your notifications still appear in the app. You can turn e-mails back on in your profile.`}
          {state.status === "bad" && state.error}
        </CardDescription>
      </CardHeader>
      <CardContent><Button asChild variant="outline"><Link href="/login">Go to the library</Link></Button></CardContent>
    </Card>
  );
}
