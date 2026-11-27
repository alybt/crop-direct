import type { ComponentType } from "react";
import {
  BarChart,
  Calculator,
  Handshake,
  LayoutDashboard,
  MessageCircle,
  Package,
  ShieldCheck,
  Store,
  UserCircle,
  Users,
  Wallet,
  type IconProps,
} from "@/shared/ui/icons";
import type { Role, SellerStatus } from "@/shared/types";

export interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<IconProps>;
  roles: Role[];
  hint?: string;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

const ALL: Role[] = ["manager", "buyer", "admin"];
const SELLER: Role[] = ["manager"];

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Workspace",
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: ALL,
        hint: "Overview",
      },
      {
        href: "/puhunan",
        label: "Puhunan tracker",
        icon: Wallet,
        roles: SELLER,
        hint: "Costs & workers",
      },
      {
        href: "/break-even",
        label: "Break-even",
        icon: Calculator,
        roles: SELLER,
        hint: "Price target",
      },
      {
        href: "/harvest",
        label: "Harvest & stock",
        icon: Package,
        roles: SELLER,
        hint: "Grades & listings",
      },
    ],
  },
  {
    title: "Marketplace",
    items: [
      {
        href: "/marketplace",
        label: "Marketplace",
        icon: Store,
        roles: ALL,
        hint: "Browse mango lots",
      },
      {
        href: "/offers",
        label: "Offers",
        icon: Handshake,
        roles: ["manager", "buyer"],
        hint: "Bids & rankings",
      },
      {
        href: "/deals",
        label: "Deals",
        icon: ShieldCheck,
        roles: ALL,
        hint: "Lock-in & payments",
      },
      {
        href: "/analytics",
        label: "Financial analytics",
        icon: BarChart,
        roles: ["manager", "admin"],
        hint: "Profit trends",
      },
    ],
  },
  {
    title: "Administration",
    items: [
      {
        href: "/admin/verifications",
        label: "Account verification",
        icon: ShieldCheck,
        roles: ["admin"],
        hint: "Review documents",
      },
      {
        href: "/admin/users",
        label: "User management",
        icon: Users,
        roles: ["admin"],
        hint: "Accounts & roles",
      },
    ],
  },
  {
    title: "Account",
    items: [
      {
        href: "/messages",
        label: "Messages",
        icon: MessageCircle,
        roles: ALL,
        hint: "Talk to counterparties",
      },
      {
        href: "/profile",
        label: "Profile",
        icon: UserCircle,
        roles: ALL,
        hint: "Documents & details",
      },
    ],
  },
];

export function navForRole(role: Role | undefined, sellerStatus?: SellerStatus): NavSection[] {
  if (!role) return [];
  const sellerRestricted = role === "manager" && sellerStatus !== "approved";
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.roles.includes(role) &&
      (!sellerRestricted || !["/puhunan", "/break-even", "/harvest", "/offers", "/analytics"].includes(item.href))),
  })).filter((section) => section.items.length > 0);
}

export function activeNavItem(pathname: string, role: Role | undefined, sellerStatus?: SellerStatus): NavItem | undefined {
  const items = navForRole(role, sellerStatus).flatMap((section) => section.items);
  return items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
