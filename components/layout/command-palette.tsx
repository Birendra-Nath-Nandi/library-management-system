"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ArrowLeftRight,
  BookPlus,
  BarChart3,
  BookUp,
  LogOut,
  Moon,
  RotateCcw,
  Settings2,
  Sun,
  UserRound,
  type LucideIcon,
  ScanLine,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { NAV } from "@/components/layout/nav-config";
import { openQuickScan } from "@/components/admin/quick-scan";
import { useAuth, useBooksWithMeta, useMembers } from "@/hooks/useLibrary";

interface PaletteContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const PaletteContext = React.createContext<PaletteContextValue | null>(null);

export function useCommandPalette(): PaletteContextValue {
  const ctx = React.useContext(PaletteContext);
  if (!ctx) throw new Error("useCommandPalette must be used inside <CommandPaletteProvider>");
  return ctx;
}

interface ActionDef {
  id: string;
  label: string;
  keywords: string[];
  icon: LucideIcon;
  run: () => void;
}

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const value = React.useMemo(() => ({ open, setOpen }), [open]);
  return (
    <PaletteContext.Provider value={value}>
      {children}
      <CommandPalette />
    </PaletteContext.Provider>
  );
}

/** Every word typed must appear somewhere in the item's text or keywords (no fuzzy letter-skipping). */
function matchAllWords(value: string, search: string, keywords: string[] = []): number {
  const hay = `${value} ${keywords.join(" ")}`.toLowerCase();
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((w) => hay.includes(w)) ? 1 : 0;
}

function CommandPalette() {
  const { open, setOpen } = useCommandPalette();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { role, logout, demoMode } = useAuth();
  const books = useBooksWithMeta();
  const members = useMembers();
  const [query, setQuery] = React.useState("");

  React.useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  if (!role) return null;

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const actions: ActionDef[] =
    role === "admin"
      ? [
          { id: "scan", label: "Scan a library card", keywords: ["member", "fine", "issue", "return", "qr", "camera", "balance"], icon: ScanLine, run: () => openQuickScan() },
          { id: "issue", label: "Issue a book", keywords: ["lend", "checkout", "loan", "circulation"], icon: BookUp, run: () => go("/admin/circulation") },
          { id: "return", label: "Process a return", keywords: ["check in", "fine", "circulation"], icon: ArrowLeftRight, run: () => go("/admin/circulation?tab=return") },
          { id: "add-book", label: "Add a new book", keywords: ["create", "inventory", "isbn"], icon: BookPlus, run: () => go("/admin/books?new=1") },
          { id: "analytics", label: "Open analytics", keywords: ["reports", "statistics", "charts", "export", "footfall"], icon: BarChart3, run: () => go("/admin/analytics") },
          { id: "rules", label: "Edit library rules", keywords: ["settings", "loan duration", "late fee", "limit"], icon: Settings2, run: () => go("/admin/settings") },
        ]
      : [
          { id: "renew", label: "Renew a book", keywords: ["extend", "due date", "loan"], icon: ArrowLeftRight, run: () => go("/shelf") },
          { id: "profile", label: "Open my profile", keywords: ["account", "settings"], icon: UserRound, run: () => go("/profile") },
        ];

  const common: ActionDef[] = [
    {
      id: "theme",
      label: resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode",
      keywords: ["theme", "appearance", "dark", "light"],
      icon: resolvedTheme === "dark" ? Sun : Moon,
      run: () => {
        setTheme(resolvedTheme === "dark" ? "light" : "dark");
        setOpen(false);
      },
    },
    ...(demoMode && role === "admin"
      ? [
          {
            id: "reset",
            label: "Reset demo data",
            keywords: ["restore", "seed", "reload"],
            icon: RotateCcw,
            run: () => go("/profile#demo-tools"),
          },
        ]
      : []),
    {
      id: "logout",
      label: "Sign out",
      keywords: ["log out", "exit"],
      icon: LogOut,
      run: () => {
        setOpen(false);
        logout();
        router.replace("/login");
      },
    },
  ];

  // Without a query, cap the lists so the palette stays quick on large catalogs
  const showAll = query.trim().length > 0;
  const bookList = showAll ? books : books.slice(0, 8);
  const memberList = showAll ? members : members.slice(0, 5);

  return (
    <CommandDialog open={open} onOpenChange={setOpen} filter={matchAllWords}>
      <CommandInput
        placeholder={role === "admin" ? "Search books, members or actions" : "Search books or actions"}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>
          <p className="font-medium">Nothing matches &ldquo;{query}&rdquo;</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Try a title, author, ISBN{role === "admin" ? ", member name" : ""} or action.
          </p>
        </CommandEmpty>

        <CommandGroup heading="Go to">
          {NAV[role].all.map((item) => (
            <CommandItem
              key={item.href}
              value={`go ${item.label}`}
              keywords={["page", "navigate", item.href]}
              onSelect={() => go(item.href)}
            >
              <item.icon />
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="Actions">
          {[...actions, ...common].map((a) => (
            <CommandItem key={a.id} value={`action ${a.label}`} keywords={a.keywords} onSelect={a.run}>
              <a.icon />
              {a.label}
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="Books">
          {bookList.map((b) => (
            <CommandItem
              key={b.id}
              value={`book ${b.title} ${b.author} ${b.isbn}`}
              onSelect={() => go(`/catalog?book=${b.id}`)}
            >
              <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{b.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{b.author}</span>
                </span>
                <Badge variant={b.freeCopies > 0 ? "success" : "warning"} className="shrink-0">
                  {b.freeCopies > 0 ? `${b.freeCopies} available` : "Waitlist"}
                </Badge>
              </div>
            </CommandItem>
          ))}
        </CommandGroup>

        {role === "admin" && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Members">
              {memberList.map((m) => (
                <CommandItem
                  key={m.id}
                  value={`member ${m.name} ${m.email} ${m.memberCode}`}
                  onSelect={() => go(`/admin/members?member=${m.id}`)}
                >
                  <UserRound />
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{m.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{m.memberCode}</span>
                    </span>
                    {m.status === "suspended" && <Badge variant="destructive">Suspended</Badge>}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
      <div className="hidden items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground sm:flex">
        <span>↑↓ to move, Enter to open</span>
        <span>Esc to close</span>
      </div>
    </CommandDialog>
  );
}
