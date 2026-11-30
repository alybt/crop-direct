"use client";

import { useState } from "react";
import { downloadSellerDocument, listSellerApplications, reviewSellerApplication } from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import { SELLER_STATUS_LABELS } from "@/shared/constants";
import { useAsync } from "@/shared/hooks/use-async";
import { displayName } from "@/shared/lib/format";
import { useToast } from "@/shared/providers/toast-provider";
import type { SellerApplication } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";

type ReviewStatus = "approved" | "rejected" | "revoked";

export function SellerApplicationsView() {
  const { data, loading, error, refetch } = useAsync(listSellerApplications);
  const { toast } = useToast();
  const [target, setTarget] = useState<{ application: SellerApplication; status: ReviewStatus } | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState<number | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  async function download(userId: number) {
    setDownloading(userId);
    try {
      const file = await downloadSellerDocument(userId);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `seller-verification-${userId}.${file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : "jpg"}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      toast({ title: "Could not download document", description: getErrorMessage(failure), variant: "error" });
    } finally {
      setDownloading(null);
    }
  }

  function openReview(application: SellerApplication, status: ReviewStatus) {
    setReason("");
    setReviewError(null);
    setTarget({ application, status });
  }

  async function review(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || saving) return;
    setSaving(true);
    setReviewError(null);
    try {
      await reviewSellerApplication(target.application.user_id, target.status, reason.trim() || undefined);
      toast({ title: `Seller application ${target.status}`, variant: "success" });
      setTarget(null);
      refetch();
    } catch (failure) {
      setReviewError(getErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Seller applications</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {error ? <Alert tone="error">{error} <Button size="sm" variant="outline" onClick={refetch}>Retry</Button></Alert> : null}
        {loading && !data ? <p className="text-sm text-stone-500">Loading Seller applications…</p> : null}
        {data?.length === 0 ? <p className="text-sm text-stone-500">No Seller applications.</p> : null}
        {data?.map((application) => (
          <div key={application.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3">
            <div>
              <p className="text-sm font-semibold">{displayName(application.user)}</p>
              <p className="break-all text-xs text-stone-500">{application.user.email}</p>
              {application.document_type ? <p className="text-xs text-stone-500">{application.document_type}</p> : null}
              {application.reason ? <p className="text-xs text-stone-600">{application.reason}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={application.status === "approved" ? "emerald" : application.status === "pending" ? "amber" : "red"}>
                {SELLER_STATUS_LABELS[application.status]}
              </Badge>
              {application.has_document ? <Button size="sm" variant="outline" loading={downloading === application.user_id} onClick={() => void download(application.user_id)}>Review document</Button> : null}
              {application.status === "pending" ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => openReview(application, "rejected")}>Reject</Button>
                  <Button size="sm" onClick={() => openReview(application, "approved")}>Approve</Button>
                </>
              ) : null}
              {application.status === "approved" ? <Button size="sm" variant="danger" onClick={() => openReview(application, "revoked")}>Revoke Seller access</Button> : null}
            </div>
          </div>
        ))}
      </CardContent>
      <Modal
        open={Boolean(target)}
        title={target?.status === "revoked" ? "Revoke Seller access" : target?.status === "rejected" ? "Reject Seller application" : "Approve Seller application"}
        onClose={() => { if (!saving) setTarget(null); }}
        dismissible={!saving}
        footer={<Button type="submit" form="seller-review-form" variant={target?.status === "approved" ? "primary" : "danger"} loading={saving}>Confirm</Button>}
      >
        <form id="seller-review-form" className="space-y-3" onSubmit={review}>
          {reviewError ? <Alert tone="error">{reviewError}</Alert> : null}
          {target ? <p className="text-sm text-stone-600">{displayName(target.application.user)}</p> : null}
          {target?.status !== "approved" ? (
            <Field label="Reason" required>
              <Input required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} disabled={saving} />
            </Field>
          ) : null}
        </form>
      </Modal>
    </Card>
  );
}
