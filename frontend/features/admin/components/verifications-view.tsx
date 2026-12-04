"use client";

import { SellerApplicationsView } from "./seller-applications-view";
import { RoleAssignmentsView } from "./role-assignments-view";

import { useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  downloadDocumentFile,
  listAccountVerifications,
  reviewAccountVerification,
  type AccountReviewItem,
} from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import type { DocumentRecord, Role } from "@/shared/types";
import {
  ROLE_LABELS,
  ROLE_TONES,
  TRUST_BADGE_LABELS,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import { dateLabel, displayName, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import {
  Building,
  CheckCircle,
  Clock,
  FileText,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "@/shared/ui/icons";

type QueueTab = "pending" | "upgrades" | "approved" | "rejected" | "all";
type RoleFilter = "all" | Extract<Role, "buyer" | "farmer" | "business_owner" | "manager">;

export function VerificationsView() {
  const { user, isStaff } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<QueueTab>("pending");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [viewingDocId, setViewingDocId] = useState<number | null>(null);

  // Reject modal state
  const [rejectTarget, setRejectTarget] = useState<AccountReviewItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  const { data, loading, error, refetch } = useAsync<AccountReviewItem[]>(async () => {
    if (!user || !isStaff) return [];
    return listAccountVerifications();
  }, [user?.id, user?.role, isStaff]);

  const items = useMemo(() => data ?? [], [data]);
  const isAssistant = user?.role === "assistant";

  const roleFiltered = useMemo(() => {
    if (roleFilter === "all") return items;
    return items.filter((item) => item.role === roleFilter);
  }, [items, roleFilter]);

  const counts = useMemo(() => {
    const pending = roleFiltered.filter(
      (item) => item.status === "pending" || item.upgrade_requested,
    ).length;
    const upgrades = roleFiltered.filter((item) => Boolean(item.upgrade_requested)).length;
    const approved = roleFiltered.filter(
      (item) =>
        !item.upgrade_requested &&
        (item.verification === "approved" || item.verification === "verified"),
    ).length;
    const rejected = roleFiltered.filter(
      (item) => !item.upgrade_requested && item.verification === "rejected",
    ).length;

    return { pending, upgrades, approved, rejected, all: roleFiltered.length };
  }, [roleFiltered]);

  const visibleItems = useMemo(() => {
    if (tab === "all") return roleFiltered;
    if (tab === "upgrades") return roleFiltered.filter((item) => Boolean(item.upgrade_requested));
    if (tab === "pending") {
      return roleFiltered.filter((item) => item.status === "pending" || item.upgrade_requested);
    }
    if (tab === "approved") {
      return roleFiltered.filter(
        (item) =>
          !item.upgrade_requested &&
          (item.verification === "approved" || item.verification === "verified"),
      );
    }
    return roleFiltered.filter(
      (item) => !item.upgrade_requested && item.verification === "rejected",
    );
  }, [roleFiltered, tab]);

  async function handleApprove(item: AccountReviewItem) {
    setBusyUserId(item.user_id);
    try {
      await reviewAccountVerification(item.user_id, "approved", undefined, {
        review_type: item.upgrade_requested ? "business_upgrade" : "account",
      });
      toast({
        title: item.upgrade_requested ? "Upgrade approved" : "Account approved",
        description: item.upgrade_requested
          ? `${displayName(item.user)} is now a Business Owner with Branch 1 created.`
          : `${displayName(item.user)} is now approved.`,
        variant: "success",
      });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not approve account",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;
    const reason = rejectReason.trim();
    if (!reason) {
      setRejectError("Enter a clear reason so the user knows what to fix or re-upload.");
      return;
    }

    setBusyUserId(rejectTarget.user_id);
    setRejectError(null);
    try {
      await reviewAccountVerification(rejectTarget.user_id, "rejected", reason, {
        review_type: rejectTarget.upgrade_requested ? "business_upgrade" : "account",
      });
      toast({
        title: rejectTarget.upgrade_requested ? "Upgrade request rejected" : "Account rejected",
        description: "The user will see your reason and can upload updated documents.",
        variant: "info",
      });
      setRejectTarget(null);
      setRejectReason("");
      refetch();
    } catch (err: unknown) {
      setRejectError(getErrorMessage(err));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleViewDocument(doc: DocumentRecord) {
    setViewingDocId(doc.id);
    try {
      const blob = await downloadDocumentFile(doc.id);
      const url = window.URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
    } catch (reason: unknown) {
      toast({
        title: "Could not open document",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setViewingDocId(null);
    }
  }

  if (!user) return null;

  if (!isStaff) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Administration" title="Account verification" />
        <Alert tone="warning" title="Staff access required">
          Only administrators and admin assistants can review account documents.
        </Alert>
      </div>
    );
  }

  if (loading && !data) {
    return <PageLoading label="Loading verification queue…" />;
  }

  const verifiedFarmers = items.filter(
    (item) =>
      item.role === "farmer" &&
      (item.verification === "approved" || item.verification === "verified"),
  ).length;
  const verifiedOwners = items.filter(
    (item) =>
      item.role === "business_owner" &&
      (item.verification === "approved" || item.verification === "verified"),
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Trust & safety"
        title="Account verification"
        description={
          isAssistant
            ? "Review account documents and Farmer-to-Business Owner upgrades. Uploaded IDs stay private to staff."
            : "Approve or reject new accounts, inspect private IDs and business papers, and review Farmer-to-Business Owner upgrades."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value as RoleFilter)}
              className="w-44"
            >
              <option value="all">All roles</option>
              <option value="buyer">Buyers / Bidders</option>
              <option value="farmer">Farmers / Sellers</option>
              <option value="business_owner">Business Owners</option>
              <option value="manager">Branch Managers</option>
            </Select>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
          </div>
        }
      />

      {!isAssistant ? <SellerApplicationsView /> : null}
      {!isAssistant ? <RoleAssignmentsView /> : null}

      {error ? (
        <Alert tone="error" title="Could not load verification queue">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Pending review"
          value={String(counts.pending)}
          hint="Accounts & upgrades waiting"
          icon={<Clock size={17} />}
          tone="mango"
        />
        <StatCard
          label="Upgrade requests"
          value={String(counts.upgrades)}
          hint="Farmers adding branches"
          icon={<Building size={17} />}
          tone="blue"
        />
        <StatCard
          label="Approved farmers"
          value={String(verifiedFarmers)}
          hint="ID Verified sellers"
          icon={<Users size={17} />}
          tone="emerald"
        />
        <StatCard
          label="Approved owners"
          value={String(verifiedOwners)}
          hint="Cleared to manage branches"
          icon={<ShieldCheck size={17} />}
          tone="violet"
        />
      </div>

      <Tabs
        value={tab}
        onChange={(value) => setTab(value as QueueTab)}
        items={[
          { value: "pending", label: "Pending", count: counts.pending },
          { value: "upgrades", label: "Upgrades", count: counts.upgrades },
          { value: "approved", label: "Approved", count: counts.approved },
          { value: "rejected", label: "Rejected", count: counts.rejected },
          { value: "all", label: "All", count: counts.all },
        ]}
      />

      {visibleItems.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="Nothing in this queue"
          description="Submitted IDs, business papers, and Farmer-to-Business Owner upgrade requests will appear here."
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {visibleItems.map((item) => {
            const docs = item.documents ?? [];
            const isApproved =
              !item.upgrade_requested &&
              (item.verification === "approved" || item.verification === "verified");
            const badgeTone = item.upgrade_requested
              ? "blue"
              : VERIFICATION_TONES[item.verification ?? "pending"] ?? "amber";

            return (
              <Card key={item.user_id}>
                <CardHeader>
                  <div className="min-w-0">
                    <CardTitle className="flex flex-wrap items-center gap-2">
                      <span>{displayName(item.user)}</span>
                      <Badge tone={ROLE_TONES[item.role]}>{ROLE_LABELS[item.role]}</Badge>
                    </CardTitle>
                    <p className="mt-1 truncate text-xs text-stone-500">
                      {item.user.email}
                      {item.user.phone ? ` · ${item.user.phone}` : ""}
                    </p>
                  </div>
                  <Badge tone={badgeTone} dot>
                    {item.upgrade_requested
                      ? "Upgrade pending"
                      : (VERIFICATION_LABELS[item.verification ?? "pending"] ??
                        titleCase(item.verification ?? "pending"))}
                  </Badge>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Trust badge / Business / Farm / Invited branch summary */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                    {item.trust_badge ? (
                      <Badge tone="emerald">{TRUST_BADGE_LABELS[item.trust_badge]}</Badge>
                    ) : null}
                    {item.user.company_name ? (
                      <span className="rounded-lg bg-stone-100 px-2 py-1 font-medium">
                        {item.user.company_name}
                        {item.user.business_type ? ` (${item.user.business_type})` : ""}
                      </span>
                    ) : null}
                    {item.user.farm_name ? (
                      <span className="rounded-lg bg-stone-100 px-2 py-1 font-medium">
                        Farm: {item.user.farm_name}
                      </span>
                    ) : null}
                    {item.user.registration_number ? (
                      <span className="rounded-lg bg-stone-100 px-2 py-1">
                        Reg. No: {item.user.registration_number}
                      </span>
                    ) : null}
                    {item.user.tin ? (
                      <span className="rounded-lg bg-stone-100 px-2 py-1">
                        TIN: {item.user.tin}
                      </span>
                    ) : null}
                    {item.invited_branch ? (
                      <span className="rounded-lg bg-amber-50 px-2 py-1 text-amber-900">
                        Invited to: {item.invited_branch.name}
                      </span>
                    ) : null}
                  </div>

                  {item.reason ? (
                    <Alert tone="warning" title="Previous note / rejection reason">
                      {item.reason}
                    </Alert>
                  ) : null}

                  {/* Uploaded private documents */}
                  <div className="space-y-2 rounded-xl bg-stone-50 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Submitted documents ({docs.length})
                    </p>
                    {docs.length === 0 ? (
                      <p className="text-xs text-stone-500">No documents uploaded yet.</p>
                    ) : (
                      <ul className="space-y-2">
                        {docs.map((doc) => (
                          <li
                            key={doc.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs shadow-sm"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1.5 font-semibold text-stone-800">
                                <FileText size={13} className="shrink-0 text-brand-700" />
                                <span className="truncate">{doc.document_type}</span>
                              </p>
                              <p className="truncate text-[11px] text-stone-500">
                                {doc.original_name || "Metadata record"}
                                {doc.notes ? ` · ${doc.notes}` : ""}
                                {doc.verified_at ? ` · Verified ${dateLabel(doc.verified_at)}` : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge
                                tone={
                                  doc.status === "approved"
                                    ? "emerald"
                                    : doc.status === "rejected"
                                      ? "red"
                                      : "amber"
                                }
                              >
                                {titleCase(doc.status ?? "pending")}
                              </Badge>
                              {doc.has_file ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={viewingDocId === doc.id}
                                  onClick={() => handleViewDocument(doc)}
                                >
                                  View file
                                </Button>
                              ) : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      loading={busyUserId === item.user_id}
                      disabled={isApproved}
                      onClick={() => handleApprove(item)}
                    >
                      <CheckCircle size={14} />
                      {item.upgrade_requested ? "Approve upgrade" : "Approve"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyUserId === item.user_id}
                      onClick={() => {
                        setRejectTarget(item);
                        setRejectReason(item.reason ?? "");
                        setRejectError(null);
                      }}
                      className="text-red-600 hover:bg-red-50"
                    >
                      <X size={14} /> Reject
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => {
          setRejectTarget(null);
          setRejectReason("");
          setRejectError(null);
        }}
        title={
          rejectTarget?.upgrade_requested
            ? `Reject upgrade for ${displayName(rejectTarget.user)}`
            : `Reject ${rejectTarget ? displayName(rejectTarget.user) : "account"}`
        }
        description="Tell the user why their documents were not accepted so they can fix and re-upload."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setRejectTarget(null);
                setRejectReason("");
                setRejectError(null);
              }}
              disabled={busyUserId !== null}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmReject}
              loading={busyUserId !== null}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Confirm rejection
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {rejectError ? <Alert tone="error">{rejectError}</Alert> : null}
          <Field label="Reason for rejection" required>
            <Input
              required
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="e.g., ID photo is blurry — please upload a clearer copy."
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}