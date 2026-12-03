"use client";

import { SellerApplicationsView } from "./seller-applications-view";
import { RoleAssignmentsView } from "./role-assignments-view";

import { useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { listDocuments, listUsers, updateDocument, updateUser } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { DocumentRecord, User } from "@/shared/types";
import {
  DOCUMENT_TYPES,
  ROLE_LABELS,
  ROLE_TONES,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import { dateLabel, displayName, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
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

type DocTab = "pending" | "approved" | "rejected" | "all";

interface VerificationData {
  documents: DocumentRecord[];
  users: User[];
}

export function VerificationsView() {
  const { user, isStaff } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<DocTab>("pending");
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, loading, error, refetch } = useAsync<VerificationData>(async () => {
    if (!user || !isStaff) return { documents: [], users: [] };
    const [documents, users] = await Promise.all([listDocuments(), listUsers()]);
    return { documents, users };
  }, [user?.id, user?.role, isStaff]);

  const documents = useMemo(() => data?.documents ?? [], [data]);
  const users = useMemo(() => data?.users ?? [], [data]);
  const isAssistant = user?.role === "assistant";

  // Assistants help with buyers and business owners; staff accounts stay hidden.
  const visibleDocuments = useMemo(
    () =>
      isAssistant
        ? documents.filter((document) => {
            const role =
              document.user?.role ?? users.find((item) => item.id === document.user_id)?.role;
            return role !== "admin" && role !== "assistant";
          })
        : documents,
    [documents, users, isAssistant],
  );

  const buyers = users.filter((item) => (item.assigned_roles ?? [item.role]).includes("buyer"));
  const owners = users.filter((item) => item.role === "business_owner");

  const counts = {
    pending: visibleDocuments.filter((document) => document.status === "pending" || !document.status).length,
    approved: visibleDocuments.filter((document) => document.status === "approved").length,
    rejected: visibleDocuments.filter((document) => document.status === "rejected").length,
  };

  const filtered = useMemo(() => {
    const list = [...visibleDocuments].sort((a, b) => b.id - a.id);
    if (tab === "all") return list;
    if (tab === "pending") {
      return list.filter((document) => document.status === "pending" || !document.status);
    }
    return list.filter((document) => document.status === tab);
  }, [visibleDocuments, tab]);

  async function setStatus(document: DocumentRecord, status: "approved" | "rejected" | "pending") {
    setBusyId(document.id);
    try {
      await updateDocument(document.id, {
        status,
        verified_at: status === "approved" ? new Date().toISOString() : null,
      });
      await updateUser(document.user_id, {
        verification: status === "approved" ? "verified" : status === "rejected" ? "rejected" : "pending",
      });
      toast({
        title:
          status === "approved"
            ? "Document approved"
            : status === "rejected"
              ? "Document rejected"
              : "Document reset to pending",
        variant: status === "rejected" ? "error" : "success",
      });
      refetch();
    } catch (reason: unknown) {
      toast({ title: "Could not update document", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  if (!user) return null;

  if (!isStaff) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Administration" title="Verification" />
        <Alert tone="warning" title="Staff access required">
          Only administrators and assistants can review buyer and business documents.
        </Alert>
      </div>
    );
  }

  if (loading && !data) {
    return <PageLoading label="Loading verification queue…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Trust & safety"
        title="Verification queue"
        description={
          isAssistant
            ? "Help review buyer and business-owner documents. Staff accounts are handled by administrators."
            : "Review buyer and business-owner documents, approve legitimate accounts, and keep the marketplace trustworthy."
        }
        actions={
          <Button variant="outline" size="sm" onClick={refetch}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      {!isAssistant ? <SellerApplicationsView /> : null}
      {!isAssistant ? <RoleAssignmentsView /> : null}

      {error ? (
        <Alert tone="error" title="Could not load documents">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Pending review"
          value={String(counts.pending)}
          hint="Documents waiting for a decision"
          icon={<Clock size={17} />}
          tone="mango"
        />
        <StatCard
          label="Approved"
          value={String(counts.approved)}
          hint="Accepted supporting documents"
          icon={<CheckCircle size={17} />}
        />
        <StatCard
          label="Rejected"
          value={String(counts.rejected)}
          hint="Needs a new submission"
          icon={<X size={17} />}
          tone="violet"
        />
        <StatCard
          label="Verified buyers"
          value={`${buyers.filter((buyer) => buyer.verification === "verified").length}/${buyers.length}`}
          hint="Buyer accounts cleared to bid"
          icon={<ShieldCheck size={17} />}
          tone="blue"
        />
        <StatCard
          label="Verified owners"
          value={`${owners.filter((owner) => owner.verification === "verified").length}/${owners.length}`}
          hint="Owners cleared to manage branches"
          icon={<Building size={17} />}
          tone="emerald"
        />
      </div>

      <Tabs
        value={tab}
        onChange={(value) => setTab(value as DocTab)}
        items={[
          { value: "pending", label: "Pending", count: counts.pending },
          { value: "approved", label: "Approved", count: counts.approved },
          { value: "rejected", label: "Rejected", count: counts.rejected },
          { value: "all", label: "All", count: visibleDocuments.length },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title={visibleDocuments.length === 0 ? "No documents submitted" : "Nothing in this queue"}
          description="Buyer and business documents submitted at signup or from the profile page will appear here."
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {filtered.map((document) => {
            const owner =
              document.user ?? users.find((item) => item.id === document.user_id);
            const status = document.status ?? "pending";
            return (
              <Card key={document.id}>
                <CardHeader>
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2">
                      <FileText size={16} className="text-brand-700" />
                      {document.document_type}
                    </CardTitle>
                    <p className="mt-1 text-sm text-stone-500">
                      {displayName(owner)} · {owner?.email ?? "Unknown email"}
                    </p>
                  </div>
                  <Badge
                    tone={
                      status === "approved" ? "emerald" : status === "rejected" ? "red" : "amber"
                    }
                    dot
                  >
                    {titleCase(status)}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                    {owner?.role ? (
                      <Badge tone={ROLE_TONES[owner.role]}>{ROLE_LABELS[owner.role]}</Badge>
                    ) : null}
                    <Badge tone={VERIFICATION_TONES[owner?.verification ?? "unverified"] ?? "stone"}>
                      {VERIFICATION_LABELS[owner?.verification ?? "unverified"] ?? "Not submitted"}
                    </Badge>
                    <span>Document #{document.id}</span>
                    <span>·</span>
                    <span>{document.verified_at ? `Verified ${dateLabel(document.verified_at)}` : "Not yet verified"}</span>
                  </div>

                  <div className="rounded-xl bg-stone-50 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Document type
                    </p>
                    <p className="mt-1 text-sm text-stone-700">{document.document_type}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      loading={busyId === document.id}
                      onClick={() => setStatus(document, "approved")}
                      disabled={status === "approved"}
                    >
                      <CheckCircle size={14} /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyId === document.id}
                      onClick={() => setStatus(document, "rejected")}
                      disabled={status === "rejected"}
                      className="text-red-600 hover:bg-red-50"
                    >
                      <X size={14} /> Reject
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busyId === document.id}
                      onClick={() => setStatus(document, "pending")}
                      disabled={status === "pending"}
                    >
                      Reset to pending
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Alert tone="info" title="Document types">
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <Users size={13} /> Accepted types: {DOCUMENT_TYPES.join(" · ")}.
        </span>
      </Alert>
    </div>
  );
}
