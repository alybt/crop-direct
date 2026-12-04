"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { switchRoleRequest } from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import { activeNavItem, navForRole } from "@/shared/layout/nav-config";
import { Alert } from "@/shared/ui/alert";
import { Logo } from "@/shared/ui/logo";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { PageLoading } from "@/shared/ui/spinner";
import { ROLE_LABELS, VERIFICATION_LABELS, VERIFICATION_TONES } from "@/shared/constants";
import { displayName } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import { LogOut, Menu, X } from "@/shared/ui/icons";
import type { Role } from "@/shared/types";

function pendingMessageForRole(role: Role): string {
  switch (role) {
    case "buyer":
      return "Your documents are being checked. You can browse the marketplace now — bidding and offers unlock after approval.";
    case "farmer":
      return "Your documents are being checked. You can browse the marketplace and set up your farm and costs now — listing and selling unlock after approval.";
    case "business_owner":
      return "Your documents are being checked. You can browse the marketplace and set up your business profile now — branches and managers unlock after approval.";
    case "manager":
      return "Your account is pending approval from your business owner. You will get access to your assigned branch once approved.";
    default:
      return "Your documents are being checked. We will notify you when your account is approved.";
  }
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout, setUser, refresh } = useAuth();
  const { toast } = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [switching, setSwitching] = useState(false);

  const sections = navForRole(
    user?.role,
    user?.seller_status,
    user?.verification,
    user?.managed_branch_id,
    user?.managed_branch_can_sell,
  );
  const showAssignedBranchLink =
    Boolean(user?.managed_branch_id) &&
    !sections.some((section) => section.items.some((item) => item.href === "/branches"));

  const verification =
    user?.role === "manager"
      ? user.managed_branch_id
        ? user.verification === "rejected"
          ? "rejected"
          : "verified"
        : user.seller_status === "approved"
          ? "verified"
          : user.seller_status === "revoked"
            ? "rejected"
            : (user.seller_status ?? "unverified")
      : (user?.verification ?? "unverified");

  const canSwitch =
    user?.role !== "admin" &&
    (Boolean(user?.managed_branch_id) || user?.seller_status === "approved") &&
    Boolean(user?.assigned_roles?.includes("buyer")) &&
    Boolean(user?.assigned_roles?.includes("manager"));

  const nextRole = user?.role === "buyer" ? "manager" : "buyer";
  const managerRoleLabel = user?.managed_branch_id ? "Manager" : "Seller";

  async function handleSwitch() {
    setSwitching(true);
    try {
      setUser(await switchRoleRequest(nextRole));
      onNavigate?.();
      router.replace("/dashboard");
      toast({
        title: nextRole === "manager" ? `Switched to ${managerRoleLabel}` : "Switched to Buyer",
        variant: "success",
      });
    } catch (error) {
      toast({
        title: "Could not switch roles",
        description: getErrorMessage(error),
        variant: "error",
      });
      void refresh();
    } finally {
      setSwitching(false);
    }
  }

  async function handleLogout() {
    setSigningOut(true);
    try {
      await logout();
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Link href="/dashboard" onClick={onNavigate} aria-label="CropDirect dashboard">
          <Logo />
        </Link>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4 pt-2">
        {showAssignedBranchLink ? (
          <Link
            href={`/branches/${user?.managed_branch_id}`}
            onClick={onNavigate}
            className="block rounded-xl px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
          >
            Assigned branch
          </Link>
        ) : null}
        {sections.map((section) => (
          <div key={section.title}>
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-stone-400">
              {section.title}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
                      active
                        ? "bg-brand-700 text-white shadow-sm"
                        : "text-stone-600 hover:bg-stone-100 hover:text-stone-900",
                    )}
                  >
                    <Icon
                      size={17}
                      className={cn(
                        "shrink-0",
                        active ? "text-brand-100" : "text-stone-400 group-hover:text-brand-700",
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {active ? <span className="h-1.5 w-1.5 rounded-full bg-mango-400" /> : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-stone-200/80 p-3">
        <div className="rounded-xl bg-stone-50 p-3">
          <div className="flex items-center gap-2.5">
            <Avatar
              first={user?.first_name}
              last={user?.last_name}
              size="sm"
              className="ring-stone-50"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-stone-900">{displayName(user)}</p>
              <p className="truncate text-[11px] text-stone-500">
                {user?.role ? ROLE_LABELS[user.role] : ""}
              </p>
            </div>
          </div>
          {canSwitch ? (
            <Button
              className="mt-2 w-full justify-between"
              variant="outline"
              size="sm"
              role="switch"
              aria-label="Manager mode"
              aria-checked={user?.role === "manager"}
              onClick={handleSwitch}
              loading={switching}
              disabled={signingOut}
            >
              <span>Switch to {nextRole === "manager" ? managerRoleLabel : "Buyer"}</span>
              <span
                aria-hidden="true"
                className={cn(
                  "relative h-4 w-7 rounded-full",
                  user?.role === "manager" ? "bg-brand-700" : "bg-stone-300",
                )}
              >
                <span
                  className={cn(
                    "absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white transition-transform",
                    user?.role === "manager" && "translate-x-3",
                  )}
                />
              </span>
            </Button>
          ) : null}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <Badge tone={VERIFICATION_TONES[verification] ?? "stone"} dot>
              {VERIFICATION_LABELS[verification] ?? "Not submitted"}
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              loading={signingOut}
              disabled={switching}
              className="text-stone-500 hover:text-red-700"
            >
              <LogOut size={14} />
              Sign out
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function isAllowedRoute(
  pathname: string,
  role: string | undefined,
  accountApproved: boolean,
) {
  if (!role) return false;
  if (role === "admin" || role === "assistant") {
    return pathname === "/branches" || pathname.startsWith("/branches/");
  }
  if (role === "business_owner" && accountApproved) {
    return pathname === "/branches" || pathname.startsWith("/branches/");
  }
  return false;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, isApprovedAccount } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const current = user
    ? activeNavItem(
        pathname,
        user.role,
        user.seller_status,
        user.verification,
        user.managed_branch_id,
        user.managed_branch_can_sell,
      )
    : undefined;
  const branchId = Number(useSearchParams().get("branch_id"));
  const assigned = Boolean(user?.managed_branch_id);
  const branchWorkspace =
    branchId > 0 &&
    (user?.role === "business_owner" || user?.managed_branch_id === branchId) &&
    ["/puhunan", "/break-even", "/harvest", "/offers", "/analytics"].includes(pathname) &&
    (pathname !== "/offers" || user?.role === "business_owner" || Boolean(user?.managed_branch_can_sell));
  const assignedBranchPage =
    assigned && (pathname === "/branches" || pathname.startsWith("/branches/"));
  const cycleDetailPage =
    Boolean(user) &&
    (user?.role === "admin" ||
      user?.role === "business_owner" ||
      user?.role === "farmer" ||
      user?.role === "manager" ||
      assigned) &&
    pathname.startsWith("/cycles/");
  const routeAllowed =
    Boolean(current) ||
    isAllowedRoute(pathname, user?.role, isApprovedAccount) ||
    branchWorkspace ||
    assignedBranchPage ||
    cycleDetailPage;

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!loading && !user) {
      const next = encodeURIComponent(pathname || "/dashboard");
      router.replace(`/login?next=${next}`);
    } else if (!loading && user && !routeAllowed) {
      router.replace("/dashboard");
    }
  }, [loading, user, routeAllowed, pathname, router]);

  if (loading || !user || !routeAllowed) {
    return (
      <>
        <div className="flex min-h-screen items-center justify-center">
          <PageLoading label="Preparing your farm workspace…" />
        </div>
        <div className="hidden">{children}</div>
      </>
    );
  }

  const isStaff = user.role === "admin" || user.role === "assistant";
  const showPendingBanner = !isStaff && user.verification === "pending";
  const showRejectedBanner = !isStaff && user.verification === "rejected";
  const rejectionReason = user.verification_reason ?? user.seller_rejection_reason;

  return (
    <div className="min-h-screen bg-stone-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-stone-200/80 bg-white lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      <div
        className={cn(
          "fixed inset-0 z-40 lg:hidden",
          mobileOpen ? "pointer-events-auto" : "pointer-events-none",
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          className={cn(
            "absolute inset-0 bg-stone-950/40 backdrop-blur-[2px] transition-opacity",
            mobileOpen ? "opacity-100" : "opacity-0",
          )}
          onClick={() => setMobileOpen(false)}
        />
        <div
          className={cn(
            "absolute inset-y-0 left-0 w-[280px] max-w-[85vw] bg-white shadow-2xl transition-transform duration-200",
            mobileOpen ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
          <SidebarContent onNavigate={() => setMobileOpen(false)} />
        </div>
      </div>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu size={20} />
              </button>
              <Link href="/dashboard" className="lg:hidden">
                <Logo compact />
              </Link>
              <div className="hidden min-w-0 lg:block">
                <p className="truncate text-sm font-semibold text-stone-900">
                  {current?.label ?? "Dashboard"}
                </p>
                <p className="truncate text-xs text-stone-500">
                  {current?.hint ?? "Crop selling, made clear"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="hidden text-right sm:block">
                <p className="max-w-[180px] truncate text-sm font-semibold text-stone-900">
                  {displayName(user)}
                </p>
                <p className="text-[11px] text-stone-500">{ROLE_LABELS[user.role]}</p>
              </div>
              <Link href="/profile" aria-label="Open profile">
                <Avatar first={user.first_name} last={user.last_name} size="sm" />
              </Link>
            </div>
          </div>
        </header>

        <main
          key={`${user.id}-${user.role}`}
          className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
        >
          {showPendingBanner ? (
            <div className="mb-5">
              <Alert tone="warning" title="Pending approval">
                {pendingMessageForRole(user.role)}
              </Alert>
            </div>
          ) : null}

          {showRejectedBanner ? (
            <div className="mb-5">
              <Alert tone="error" title="Documents need attention">
                Your documents were not accepted
                {rejectionReason ? `: ${rejectionReason}` : "."}{" "}
                <Link href="/profile" className="font-semibold underline underline-offset-2">
                  Upload your documents again
                </Link>
                .
              </Alert>
            </div>
          ) : null}

          {children}
        </main>

        <footer className="mx-auto w-full max-w-7xl px-4 pb-8 pt-2 text-center text-[11px] text-stone-400 sm:px-6 lg:px-8">
          CropDirect · Payments are recorded for tracking only. CropDirect does not process money
          transfers.
        </footer>
      </div>
    </div>
  );
}