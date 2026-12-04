"use client";

/**
 * store/useLibraryStore.ts
 * The browser's copy of the library.
 *
 * It holds only what the server has decided this person may see (see server/scope.ts) and has no business
 * rules of its own. Every action is a request to /api/actions/<name>; the server replies with the result
 * and a fresh snapshot, and the store swaps that snapshot in. Nothing is kept in localStorage.
 */
import { create } from "zustand";
import { DEFAULT_SETTINGS, ROLE_HOME } from "@/lib/constants";
import { applyPatch, type Patch } from "@/lib/patch";
import { avatarFor } from "@/lib/avatar";
import type { EngineActions } from "@/lib/engine/actions";
import type { ActionResult, DemoPersona, LibraryData, Role, User } from "@/types/library";

export type { LibraryData } from "@/types/library";

/** What /api/state and the auth routes return */
export interface Snapshot {
  authenticated: boolean;
  demoMode: boolean;
  mustChangePassword: boolean;
  data: LibraryData | null;
}

type Async<F> = F extends (...args: infer A) => infer R ? (...args: A) => Promise<R> : never;
type RemoteActions = { [K in Exclude<keyof EngineActions, "syncSystemState" | "notifyMember" | "setOwnEmail">]: Async<EngineActions[K]> };

export interface LibraryActions extends RemoteActions {
  login: (email: string, password: string) => Promise<ActionResult<User>>;
  logout: () => Promise<void>;
  /** Demo mode only: sign in as the sample librarian or student */
  switchRole: (role: DemoPersona) => Promise<ActionResult<{ user: User; redirectTo: string }>>;
  changePassword: (current: string, next: string) => Promise<ActionResult>;
  resetDemoData: () => Promise<ActionResult>;
  /** Demo mode: replays the days since the last activity so the demo is current */
  topUpDemo: () => Promise<ActionResult<{ from: string; to: string; openDays: number; issued: number; returned: number; finesPaid: number; visits: number }>>;
  /** Re-reads the library from the server */
  refresh: () => Promise<void>;
}

export type LibraryState = LibraryData & {
  /** false until the first reply from the server, so pages can show skeletons instead of flashing the login screen */
  hydrated: boolean;
  demoMode: boolean;
  mustChangePassword: boolean;
  applySnapshot: (snap: Snapshot) => void;
} & LibraryActions;

const EMPTY: LibraryData = {
  users: [], books: [], copies: [], loans: [], reservations: [], fines: [], reviews: [], wishlist: [], notifications: [], activity: [],
  settings: DEFAULT_SETTINGS,
  currentUserId: null,
};

const fail = (error: string): ActionResult<never> => ({ ok: false, error });
const OFFLINE = "Can't reach the server. Check your connection and try again.";

/** Replies can arrive out of order (a slow background refresh vs. a fast action); only ever apply the newest. */
let started = 0;
let applied = 0;

/** The server leaves default avatars out of what it sends; put them back. */
const fillAvatars = (users: User[]): User[] => users.map((u) => (u.avatarUrl ? u : { ...u, avatarUrl: avatarFor(u.name, u.gender) }));
const withAvatars = <T extends { users?: User[] }>(d: T): T => (d.users ? { ...d, users: fillAvatars(d.users) } : d);

async function post<T>(url: string, body: unknown): Promise<{ status: number; json: T | null }> {
  const seq = ++started;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as (T & { snapshot?: Snapshot; patch?: Patch }) | null;
  if (json?.snapshot && seq > applied) {
    applied = seq;
    useLibraryStore.getState().applySnapshot(json.snapshot);
  } else if (json?.patch) {
    // Changes are applied in the order they arrive; they only touch the rows that changed
    useLibraryStore.setState((s) => withAvatars(applyPatch(s, json.patch!)));
  }
  return { status: res.status, json };
}

/** Runs any server action by name (for the newer features that do not go through the engine). */
export async function callAction<T = undefined>(name: string, args: unknown[] = []): Promise<ActionResult<T>> {
  return call<T>(name, args);
}
async function call<T>(name: string, args: unknown[]): Promise<ActionResult<T>> {
  try {
    const { json } = await post<{ result?: ActionResult<T> }>(`/api/actions/${name}`, { args });
    return json?.result ?? fail("Something went wrong. Try again.");
  } catch {
    return fail(OFFLINE);
  }
}

export const useLibraryStore = create<LibraryState>()((set, get) => {
  const remote = <K extends keyof RemoteActions>(name: K) =>
    ((...args: unknown[]) => call(name, args)) as unknown as RemoteActions[K];

  return {
    ...EMPTY,
    hydrated: false,
    demoMode: false,
    mustChangePassword: false,

    applySnapshot: (snap) =>
      set({
        ...withAvatars(snap.data ?? EMPTY),
        hydrated: true,
        demoMode: snap.demoMode,
        mustChangePassword: snap.mustChangePassword,
      }),

    refresh: async () => {
      const seq = ++started;
      try {
        const res = await fetch("/api/state", { credentials: "same-origin", cache: "no-store" });
        const snap = (await res.json()) as Snapshot;
        if (seq > applied) {
          applied = seq;
          get().applySnapshot(snap);
        }
      } catch {
        // Offline: keep showing what we have. The first load still needs to finish, so unblock the UI.
        if (!get().hydrated) set({ hydrated: true });
      }
    },

    /* ------------------------------ auth ----------------------------- */

    login: async (email, password) => {
      try {
        const { json } = await post<{ ok: boolean; error?: string; snapshot?: Snapshot }>("/api/auth/login", { email, password });
        const user = json?.snapshot?.data?.users.find((u) => u.id === json.snapshot?.data?.currentUserId);
        if (!json?.ok || !user) return fail(json?.error ?? "Incorrect email or password.");
        return { ok: true, data: user, message: `Welcome back, ${user.name.split(" ")[0]}!` };
      } catch {
        return fail(OFFLINE);
      }
    },

    logout: async () => {
      // Drop local data first, and ignore any reply still in flight, so nothing flashes back on screen
      started += 1;
      applied = started;
      set({ ...EMPTY, hydrated: true, mustChangePassword: false });
      try {
        await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      } catch {
        /* offline: the cookie expires on its own */
      }
    },

    switchRole: async (role) => {
      try {
        const { json } = await post<{ ok: boolean; error?: string; snapshot?: Snapshot }>("/api/auth/demo", { role });
        const user = json?.snapshot?.data?.users.find((u) => u.id === json.snapshot?.data?.currentUserId);
        if (!json?.ok || !user) return fail(json?.error ?? "That account isn't available.");
        return { ok: true, data: { user, redirectTo: ROLE_HOME[role === "admin" ? "admin" : "member"] }, message: `Switched to ${role === "admin" ? "Librarian" : role === "faculty" ? "Faculty" : "Student"} view` };
      } catch {
        return fail(OFFLINE);
      }
    },

    /* --------------------------- server actions ---------------------- */

    changePassword: async (current, next) => {
      const r = await call<undefined>("changePassword", [current, next]);
      if (r.ok) set({ mustChangePassword: false });
      return r;
    },
    resetDemoData: () => call("resetDemoData", []),
    topUpDemo: () => call("topUpDemo", []),

    addMember: remote("addMember"),
    importMembers: remote("importMembers"),
    importBooks: remote("importBooks"),
    setCopyStatus: remote("setCopyStatus"),
    addBook: remote("addBook"),
    updateBook: remote("updateBook"),
    deleteBooks: remote("deleteBooks"),
    bulkUpdateGenre: remote("bulkUpdateGenre"),
    issueLoan: remote("issueLoan"),
    reserveForPickup: remote("reserveForPickup"),
    renewLoan: remote("renewLoan"),
    requestReturn: remote("requestReturn"),
    processReturn: remote("processReturn"),
    joinWaitlist: remote("joinWaitlist"),
    cancelReservation: remote("cancelReservation"),
    collectFine: remote("collectFine"),
    waiveFine: remote("waiveFine"),
    adjustFine: remote("adjustFine"),
    addManualFine: remote("addManualFine"),
    setMemberStatus: remote("setMemberStatus"),
    updateMember: remote("updateMember"),
    submitReview: remote("submitReview"),
    toggleWishlist: remote("toggleWishlist"),
    updateSettings: remote("updateSettings"),

    // Notifications update on screen immediately; the server call confirms it.
    markNotificationRead: (id) => {
      set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
      return call("markNotificationRead", [id]);
    },
    markAllNotificationsRead: (userId) => {
      set((s) => ({ notifications: s.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)) }));
      return call("markAllNotificationsRead", [userId]);
    },
    clearNotifications: (userId) => {
      set((s) => ({ notifications: s.notifications.filter((n) => n.userId !== userId) }));
      return call("clearNotifications", [userId]);
    },
  };
});
