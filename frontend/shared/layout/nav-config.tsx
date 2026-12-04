import type { ComponentType } from "react";
import {
  BarChart,
  Building,
  Calculator,
  Handshake,
  LayoutDashboard,
  Leaf,
  MessageCircle,
  Package,
  ShieldCheck,
  Bell,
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

const ALL: Role[] = ["manager", "buyer", "business_owner", "admin", "assistant"];
const SELLER: Role[] = ["manager"];
const BRANCH_ROLES: Role[] = ["manager", "admin"];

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
        href: "/business",
        label: "Business",
        icon: Building,
        roles: ["business_owner"],
        hint: "Branches, managers & workers",
      },
      {
        href: "/branches",
        label: "Branches",
        icon: Building,
        roles: ["manager"],
        hint: "Your assigned sites",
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
        hint: "Browse crop lots",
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
        roles: ["admin", "assistant"],
        hint: "Review documents",
      },
      {
        href: "/admin/users",
        label: "User management",
        icon: Users,
        roles: ["admin", "assistant"],
        hint: "Accounts & roles",
      },
      {
        href: "/admin/businesses",
        label: "Businesses",
        icon: Building,
        roles: ["admin", "assistant"],
        hint: "Business list & branches",
      },
      {
        href: "/admin/crops",
        label: "Crops & varieties",
        icon: Leaf,
        roles: ["admin", "assistant"],
        hint: "Crop catalog & varieties",
      },
      {
        href: "/admin/production-templates",
        label: "Production templates",
        icon: Leaf,
        roles: ["admin", "assistant"],
        hint: "Crop production templates",
      },
      {
        href: "/admin/yield-references",
        label: "Yield references",
        icon: BarChart,
        roles: ["admin", "assistant"],
        hint: "Validated harvest yields",
      },
      {
        href: "/admin/discount-verifications",
        label: "Discount verification",
        icon: ShieldCheck,
        roles: ["admin", "assistant"],
        hint: "Review discount requests",
      },
      {
        href: "/admin/notifications",
        label: "Notifications",
        icon: Bell,
        roles: ["admin", "assistant"],
        hint: "Shared announcements",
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

export function navForRole(role: Role | undefined, sellerStatus?: SellerStatus, canSell?: boolean): NavSection[] {
  if (!role) return [];
  const sellerRestricted = role === "manager" && !canSell && sellerStatus !== "approved";
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.roles.includes(role) &&
      (!sellerRestricted || !["/puhunan", "/break-even", "/harvest", "/offers", "/analytics", "/branches"].includes(item.href))),
  })).filter((section) => section.items.length > 0);
}

export function activeNavItem(pathname: string, role: Role | undefined, sellerStatus?: SellerStatus, canSell?: boolean): NavItem | undefined {
  const items = navForRole(role, sellerStatus, canSell).flatMap((section) => section.items);
  return items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
