"use client";

import { useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useExtra } from "@/lib/extras-client";
import type { BookRequestRow } from "@/server/extras";
import { callAction } from "@/store/useLibraryStore";

const STATUS: Record<BookRequestRow["status"], { label: string; variant: "secondary" | "default" | "outline" | "destructive" }> = {
  open: { label: "Waiting for a reply", variant: "secondary" },
  ordered: { label: "Ordered", variant: "default" },
  added: { label: "On the shelf", variant: "default" },
  declined: { label: "Not possible", variant: "outline" },
};

/** Members ask the library to buy a title and follow the answer. */
export function RequestBook() {
  const { data, reload } = useExtra<BookRequestRow[]>("requests");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await callAction("submitBookRequest", [{ title, author, note }]);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setError("");
    toast.success(r.message ?? "Request sent");
    setTitle(""); setAuthor(""); setNote("");
    void reload();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Ask for a book</CardTitle>
        <CardDescription>Can&apos;t find a title you need? Tell the library. You get a reply here and in your notifications.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" noValidate>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rq-title">Title</Label>
            <Input id="rq-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-invalid={!!error} aria-describedby={error ? "rq-err" : undefined} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rq-author">Author (if you know it)</Label>
            <Input id="rq-author" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rq-note">Why you need it</Label>
            <Textarea id="rq-note" rows={1} value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} placeholder="Subject, semester, or syllabus" />
          </div>
          {error && <p id="rq-err" role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Send />} Send request</Button></div>
        </form>
        {data && data.length > 0 && (
          <ul className="divide-y rounded-md border">
            {data.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 p-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium">{r.title}{r.author && <span className="font-normal text-muted-foreground"> by {r.author}</span>}</p>
                  {r.response && <p className="mt-0.5 text-sm text-muted-foreground">Library: {r.response}</p>}
                </div>
                <Badge variant={STATUS[r.status].variant} className="shrink-0 self-start">{STATUS[r.status].label}</Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
