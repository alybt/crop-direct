"use client";

import { useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import { listDiscountVerifications, reviewDiscountVerification } from "@/shared/api/resources";
import type { DiscountVerification } from "@/shared/types";
import { dateLabel, displayName, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Modal } from "@/shared/ui/modal";
import { RefreshCw, ShieldCheck } from "@/shared/ui/icons";

const tone = (s?: string) => s === "approved" ? "emerald" as const : s === "rejected" ? "red" as const : "amber" as const;

export function DiscountVerificationsView() {
  const { user, isStaff } = useAuth();
  const { toast } = useToast();
  const [status, setStatus] = useState("");
  const [reviewing, setReviewing] = useState<DiscountVerification | null>(null);
  const [decision, setDecision] = useState<"approved" | "rejected">("approved");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const { data, loading, error, refetch, setData } = useAsync(() => listDiscountVerifications(status ? { status } : undefined), [status]);

  if (!user) return null;
  if (!isStaff) return <div className="space-y-4"><PageHeader eyebrow="Administration" title="Discount verification" /><Alert tone="warning" title="Staff access required">Only administrators and assistants can review discount verifications.</Alert></div>;
  if (loading && !data) return <PageLoading label="Loading discount verifications..." />;

  async function submitReview() {
    if (!reviewing) return;
    setSaving(true);
    try {
      const updated = await reviewDiscountVerification(reviewing.id, { status: decision, rejection_reason: decision === "rejected" ? reason || null : null });
      setData((prev) => (prev ?? []).map((r) => r.id === updated.id ? updated : r));
      toast({ title: "Discount verification updated", variant: "success" });
      setReviewing(null); setReason(""); setDecision("approved");
    } catch (e) { toast({ title: "Could not update", description: getErrorMessage(e), variant: "error" }); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Administration" title="Discount verification" description="Review and verify user discount applications."
        actions={<Button variant="outline" size="sm" onClick={refetch}><RefreshCw size={14} /> Refresh</Button>} />
      {error ? <Alert tone="error" title="Could not load">{error}</Alert> : null}
      <Card>
        <CardHeader><CardTitle>Requests</CardTitle><div className="w-44"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></Select></div></CardHeader>
        <CardContent className="space-y-3">
          {(data ?? []).length === 0 ? <EmptyState icon={<ShieldCheck size={22} />} title="No discount verifications" description="No requests found." /> : (data ?? []).map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
              <div>
                <p className="font-semibold text-stone-900">{item.user ? displayName(item.user) : `User #${item.user_id}`}</p>
                <p className="text-xs text-stone-500">{titleCase(item.discount_type.replace(/_/g, " "))} · Ref: {item.reference_number || "—"} · {dateLabel(item.created_at)}</p>
                {item.rejection_reason ? <p className="text-xs text-red-600">Reason: {item.rejection_reason}</p> : null}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={tone(item.status)} dot>{titleCase(item.status)}</Badge>
                <Button size="sm" variant="outline" onClick={() => { setReviewing(item); setDecision(item.status === "rejected" ? "rejected" : "approved"); setReason(item.rejection_reason ?? ""); }}>Review</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Modal open={Boolean(reviewing)} onClose={() => !saving && setReviewing(null)} title="Review discount verification"
        footer={<><Button variant="outline" onClick={() => setReviewing(null)} disabled={saving}>Cancel</Button><Button onClick={submitReview} loading={saving}>Save</Button></>}>
        <div className="space-y-4">
          <Field label="Decision"><Select value={decision} onChange={(e) => setDecision(e.target.value as "approved" | "rejected")}><option value="approved">Approved</option><option value="rejected">Rejected</option></Select></Field>
          {decision === "rejected" ? <Field label="Rejection reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason..." /></Field> : null}
        </div>
      </Modal>
    </div>
  );
}
