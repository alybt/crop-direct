"use client";

import { useState } from "react";
import { listRoleAssignments, reviewRoleAssignment } from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import { useAsync } from "@/shared/hooks/use-async";
import { displayName } from "@/shared/lib/format";
import { useToast } from "@/shared/providers/toast-provider";
import type { RoleAssignment } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";

type ReviewStatus = "approved" | "rejected";

function roleLabel(name?: string) {
  if (name === "business_owner") return "Business Owner";
  if (name === "manager") return "Manager";
  return name ?? "Role";
}

export function RoleAssignmentsView() {
  const { data, loading, error, refetch } = useAsync(() => listRoleAssignments());
  const { toast } = useToast();
  const [target, setTarget] = useState<{ assignment: RoleAssignment; status: ReviewStatus } | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  function openReview(assignment: RoleAssignment, status: ReviewStatus) {
    setReason("");
    setReviewError(null);
    setTarget({ assignment, status });
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || saving) return;
    setSaving(true);
    setReviewError(null);
    try {
      await reviewRoleAssignment(target.assignment.id, {
        status: target.status,
        rejection_reason: target.status === "rejected" ? reason.trim() || undefined : undefined,
      });
      toast({ title: `Role application ${target.status}`, variant: "success" });
      setTarget(null);
      refetch();
    } catch (failure) {
      setReviewError(getErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  const items = (data ?? []).slice().sort((a, b) => {
    const order = { pending: 0, approved: 1, rejected: 2 } as Record<string, number>;
    return (order[a.status] ?? 9) - (order[b.status] ?? 9) || b.id - a.id;
  });

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Business role applications</CardTitle>
          <p className="mt-1 text-sm text-stone-500">Review business owner and manager applications. Rejecting sets the role assignment status to rejected.</p>
        </div>
        <Button size="sm" variant="outline" onClick={refetch}>Refresh</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Alert tone="error">{error}</Alert> : null}
        {loading && !data ? <p className="text-sm text-stone-500">Loading role applications…</p> : null}
        {!loading && items.length === 0 ? <p className="text-sm text-stone-500">No role applications.</p> : null}
        {items.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{a.user ? displayName(a.user) : `User #${a.user_id}`} <span className="font-normal text-stone-500">· {roleLabel(a.role?.name)}</span></p>
              <p className="break-all text-xs text-stone-500">{a.user?.email ?? ""}{a.business?.business_name ? ` · ${a.business.business_name}` : ""}</p>
              {a.referral_code_used ? <p className="text-xs text-stone-500">Referral code: {a.referral_code_used}</p> : null}
              {a.rejection_reason ? <p className="text-xs text-red-600">Reason: {a.rejection_reason}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={a.status === "approved" ? "emerald" : a.status === "pending" ? "amber" : "red"} dot>{a.status}</Badge>
              {a.status === "pending" ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => openReview(a, "rejected")}>Reject</Button>
                  <Button size="sm" onClick={() => openReview(a, "approved")}>Approve</Button>
                </>
              ) : null}
            </div>
          </div>
        ))}
      </CardContent>

      <Modal open={Boolean(target)} title={target?.status === "rejected" ? "Reject role application" : "Approve role application"} onClose={() => { if (!saving) setTarget(null); }} dismissible={!saving}
        footer={<Button type="submit" form="role-review-form" variant={target?.status === "approved" ? "primary" : "danger"} loading={saving}>Confirm</Button>}>
        <form id="role-review-form" className="space-y-3" onSubmit={submit}>
          {reviewError ? <Alert tone="error">{reviewError}</Alert> : null}
          {target ? <p className="text-sm text-stone-600">{target.assignment.user ? displayName(target.assignment.user) : `User #${target.assignment.user_id}`} — {roleLabel(target.assignment.role?.name)}</p> : null}
          {target?.status === "rejected" ? (
            <Field label="Reason"><Input maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} disabled={saving} placeholder="Optional reason" /></Field>
          ) : null}
        </form>
      </Modal>
    </Card>
  );
}
