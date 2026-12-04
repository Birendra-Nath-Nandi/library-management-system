"use client";

import { useState } from "react";
import { Loader2, Mail, Megaphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useExtra } from "@/lib/extras-client";
import type { BookRequestRow, NoticeRow, OutboxRow } from "@/server/extras";
import { callAction } from "@/store/useLibraryStore";

const date = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function RequestRow({ r, done }: { r: BookRequestRow; done: () => void }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  async function answer(status: "ordered" | "added" | "declined") {
    setBusy(status);
    const res = await callAction("resolveBookRequest", [r.id, status, reply]);
    setBusy(null);
    if (res.ok) { toast.success(res.message ?? "Reply sent"); done(); } else toast.error(res.error);
  }
  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{r.title}{r.author && <span className="font-normal text-muted-foreground"> by {r.author}</span>}</p>
          <p className="text-sm text-muted-foreground">{r.name} ({r.roll || "staff"}) · {date(r.createdAt)}</p>
          {r.note && <p className="mt-1 text-sm">{r.note}</p>}
        </div>
        {r.status !== "open" && <Badge variant="secondary">{r.status === "declined" ? "Declined" : r.status === "ordered" ? "Ordered" : "Added"}</Badge>}
      </div>
      {r.status === "open" ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input aria-label={`Reply to ${r.name}`} placeholder="Short reply (optional)" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={300} />
          <div className="flex gap-2">
            <Button size="sm" disabled={!!busy} onClick={() => answer("ordered")}>{busy === "ordered" && <Loader2 className="animate-spin" />} Ordered</Button>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => answer("added")}>On the shelf</Button>
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => answer("declined")}>Decline</Button>
          </div>
        </div>
      ) : r.response ? <p className="text-sm text-muted-foreground">Reply: {r.response}</p> : null}
    </li>
  );
}

function Notices() {
  const { data, reload } = useExtra<NoticeRow[]>("notices", "all=1");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [days, setDays] = useState("14");
  const [busy, setBusy] = useState(false);
  async function post(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await callAction("addNotice", [{ title, body, days: days === "never" ? null : Number(days) }]);
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(r.message ?? "Posted");
    setTitle(""); setBody("");
    void reload();
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card>
        <CardHeader><CardTitle className="text-lg">Post a notice</CardTitle><CardDescription>Members see it on their dashboard and on the Library info page.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={post} className="space-y-3" noValidate>
            <div className="space-y-1.5"><Label htmlFor="nt-title">Title</Label><Input id="nt-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></div>
            <div className="space-y-1.5"><Label htmlFor="nt-body">Details</Label><Textarea id="nt-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={600} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="nt-days">Show for</Label>
              <Select value={days} onValueChange={setDays}>
                <SelectTrigger id="nt-days"><SelectValue /></SelectTrigger>
                <SelectContent>{[["3", "3 days"], ["7", "1 week"], ["14", "2 weeks"], ["30", "1 month"], ["never", "Until I remove it"]].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={busy || title.trim().length < 2}>{busy ? <Loader2 className="animate-spin" /> : <Megaphone />} Post notice</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-lg">Notices</CardTitle></CardHeader>
        <CardContent>
          {!data?.length ? <p className="text-sm text-muted-foreground">No notices yet.</p> : (
            <ul className="divide-y">
              {data.map((n) => {
                const expired = n.expiresAt && new Date(n.expiresAt).getTime() < Date.now();
                return (
                  <li key={n.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-medium">{n.title} {expired && <Badge variant="outline">Expired</Badge>}</p>
                      {n.body && <p className="text-sm text-muted-foreground">{n.body}</p>}
                      <p className="mt-0.5 text-xs text-muted-foreground">{date(n.createdAt)}{n.expiresAt ? `, until ${date(n.expiresAt)}` : ""}</p>
                    </div>
                    <Button size="icon" variant="ghost" aria-label={`Remove ${n.title}`} onClick={async () => { const r = await callAction("deleteNotice", [n.id]); if (r.ok) void reload(); else toast.error(r.error); }}><Trash2 /></Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Outbox() {
  const { data } = useExtra<OutboxRow[]>("outbox");
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg"><Mail className="h-5 w-5" aria-hidden="true" /> E-mails sent</CardTitle>
        <CardDescription>Students who chose e-mail get a copy of each notification. In demo mode nothing is actually sent; the message is kept here so you can read it.</CardDescription>
      </CardHeader>
      <CardContent>
        {!data?.length ? <p className="text-sm text-muted-foreground">No e-mails yet. They appear when a student who turned e-mails on gets a notification.</p> : (
          <ul className="divide-y rounded-md border">
            {data.map((m) => (
              <li key={m.id}>
                <button type="button" className="flex w-full items-start justify-between gap-3 p-3 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                  <span className="min-w-0"><span className="block truncate font-medium">{m.subject}</span><span className="block truncate text-sm text-muted-foreground">To {m.name} &lt;{m.to}&gt;</span></span>
                  <span className="shrink-0 text-xs text-muted-foreground">{date(m.createdAt)}</span>
                </button>
                {open === m.id && <pre className="whitespace-pre-wrap border-t bg-muted/40 p-3 font-sans text-sm">{m.body}</pre>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function RequestsView() {
  const { data, loading, reload } = useExtra<BookRequestRow[]>("requests");
  const openCount = data?.filter((r) => r.status === "open").length ?? 0;
  return (
    <>
      <PageHeader title="Requests and notices" description="Books members ask for, notices for the notice board, and the e-mails the library has sent." />
      <Tabs defaultValue="requests">
        <TabsList>
          <TabsTrigger value="requests">Book requests{openCount > 0 && <Badge className="ml-2">{openCount}</Badge>}</TabsTrigger>
          <TabsTrigger value="notices">Notices</TabsTrigger>
          <TabsTrigger value="outbox">E-mails</TabsTrigger>
        </TabsList>
        <TabsContent value="requests">
          <Card>
            <CardContent className="p-0">
              {loading ? <p className="p-4 text-sm text-muted-foreground">Loading…</p> : !data?.length ? <p className="p-6 text-center text-sm text-muted-foreground">No requests yet. Members can ask for a book from the Library info page.</p> : (
                <ul className="divide-y">{data.map((r) => <RequestRow key={r.id + r.status} r={r} done={reload} />)}</ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="notices"><Notices /></TabsContent>
        <TabsContent value="outbox"><Outbox /></TabsContent>
      </Tabs>
    </>
  );
}
