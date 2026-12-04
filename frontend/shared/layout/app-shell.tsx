"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { switchRoleRequest } from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import { activeNavItem, navForRole } from "@/shared/layout/nav-config";
import { Logo } from "@/shared/ui/logo";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { PageLoading } from "@/shared/ui/spinner";
import { ROLE_LABELS, VERIFICATION_LABELS, VERIFICATION_TONES } from "@/shared/constants";
import { buttonClasses } from "@/shared/ui/button-styles";
import { displayName } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import type { Role } from "@/shared/types";
import { ChevronDown, LogOut, Menu, X } from "@/shared/ui/icons";

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout, setUser, refresh } = useAuth();
  const { toast } = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [switching, setSwitching] = useState(false);
  const sections = navForRole(user?.role, user?.seller_status, user?.can_sell);
  const verification = user?.role === "manager"
    ? user.can_sell ? "verified" : user.seller_status === "approved" ? "verified" : user.seller_status === "revoked" ? "rejected" : user.seller_status ?? "unverified"
    : user?.verification ?? "unverified";
  const availableRoles = (user?.available_roles ?? (user ? [user.role] : [])).filter(
    (role): role is Extract<Role, "business_owner" | "buyer" | "manager"> =>
      role === "business_owner" || role === "buyer" || role === "manager",
  );

  async function handleSwitch(role: Extract<Role, "business_owner" | "buyer" | "manager">) {
    if (role === user?.role) return;
    setSwitching(true);
    try {
      setUser(await switchRoleRequest(role));
      onNavigate?.();
      router.replace("/dashboard");
      toast({ title: `Switched to ${ROLE_LABELS[role]}`, variant: "success" });
    } catch (error) {
      toast({ title: "Could not switch roles", description: getErrorMessage(error), variant: "error" });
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
          {availableRoles.length > 1 ? (
            <details className="group relative mt-2">
              <summary
                className={buttonClasses({
                  variant: "outline",
                  size: "sm",
                  className: "w-full cursor-pointer list-none justify-between",
                })}
                aria-label={`Choose role. Current role: ${user ? ROLE_LABELS[user.role] : "unknown"}`}
                aria-disabled={switching || signingOut}
              >
                <span>Switch role</span>
                <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
              </summary>
              <div className="absolute bottom-full z-50 mb-1 w-full rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
                {availableRoles.map((role) => (
                  <button
                    key={role}
                    type="button"
                    className={cn(
                      "w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition",
                      role === user?.role
                        ? "bg-brand-50 text-brand-800"
                        : "text-stone-600 hover:bg-stone-50 hover:text-stone-900",
                    )}
                    aria-current={role === user?.role ? "true" : undefined}
                    disabled={switching || signingOut || role === user?.role}
                    onClick={(event) => {
                      event.currentTarget.closest("details")?.removeAttribute("open");
                      void handleSwitch(role);
                    }}
                  >
                    {ROLE_LABELS[role]}
                    {role === user?.role ? " · Current" : ""}
                  </button>
                ))}
              </div>
            </details>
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

function isAllowedRoute(pathname: string, role: string | undefined) {
  if (!role) return false;
  if (role === "admin" || role === "assistant") {
    return pathname === "/branches" || pathname.startsWith("/branches/");
  }
  if (role === "business_owner") {
    return pathname === "/branches" || pathname.startsWith("/branches/");
  }
  return false;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = user ? activeNavItem(pathname, user.role, user.seller_status, user.can_sell) : undefined;
  const routeAllowed = Boolean(current) || isAllowedRoute(pathname, user?.role);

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
                  {current?.label ?? "CropDirect"}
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

        <main key={`${user.id}-${user.role}`} className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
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
