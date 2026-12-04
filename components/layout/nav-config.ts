import {
  ArrowLeftRight,
  BookMarked,
  BarChart3,
  BookOpen,
  LayoutDashboard,
  Info,
  Inbox,
  Library,
  QrCode,
  Settings2,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/types/library";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const dashboard: NavItem = { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard };
const catalog: NavItem = { href: "/catalog", label: "Catalog", icon: Library };
const shelf: NavItem = { href: "/shelf", label: "My Shelf", icon: BookMarked };
const card: NavItem = { href: "/card", label: "Digital Card", icon: QrCode };
const profile: NavItem = { href: "/profile", label: "Profile", icon: UserRound };

const adminDashboard: NavItem = { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard };
const circulation: NavItem = { href: "/admin/circulation", label: "Circulation", icon: ArrowLeftRight };
const books: NavItem = { href: "/admin/books", label: "Books", icon: BookOpen };
const members: NavItem = { href: "/admin/members", label: "Members", icon: Users };
const info: NavItem = { href: "/library", label: "Library info", icon: Info };
const requests: NavItem = { href: "/admin/requests", label: "Requests & notices", icon: Inbox };
const analytics: NavItem = { href: "/admin/analytics", label: "Analytics", icon: BarChart3 };
const settings: NavItem = { href: "/admin/settings", label: "Rules & Settings", icon: Settings2 };

export const NAV: Record<Role, { all: NavItem[]; bottom: NavItem[] }> = {
  member: {
    all: [dashboard, catalog, shelf, card, info, profile],
    bottom: [catalog, shelf, card, profile],
  },
  admin: {
    all: [adminDashboard, circulation, books, members, analytics, requests, settings, catalog, info, profile],
    bottom: [adminDashboard, circulation, books, members, analytics],
  },
};

/** Routes only members use; librarians are sent to their own portal instead. */
const MEMBER_ONLY = ["/dashboard", "/shelf", "/card"];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function canAccess(role: Role, pathname: string): boolean {
  if (role === "admin") return !MEMBER_ONLY.some((p) => isActive(pathname, p));
  return !isActive(pathname, "/admin");
}
