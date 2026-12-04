"use client";

import { useState } from "react";
import { submitSellerApplication } from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import { SELLER_STATUS_LABELS } from "@/shared/constants";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";

export function SellingPermissionCard() {
  const { user, setUser } = useAuth();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user || !["buyer", "manager", "business_owner"].includes(user.role) || user.verification === "unverified") return null;

  const status = user.seller_status ?? "not_applied";
  const canApply = ["not_applied", "rejected", "revoked"].includes(status)
    && (user.role !== "business_owner" || user.verification === "verified");

  async function submit() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      setUser(await submitSellerApplication());
      toast({ title: "Seller application submitted", variant: "success" });
    } catch (reason) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Seller application</CardTitle>
        <Badge tone={status === "approved" ? "emerald" : status === "pending" ? "amber" : status === "not_applied" ? "stone" : "red"}>
          {SELLER_STATUS_LABELS[status]}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        {user.seller_rejection_reason ? <Alert tone="warning">{user.seller_rejection_reason}</Alert> : null}
        {status === "pending" ? <p className="text-sm text-stone-600">An administrator will review your request.</p> : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        {canApply ? (
          <Button size="sm" onClick={submit} loading={saving}>
            {status === "not_applied" ? "Become a Seller" : "Resubmit application"}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
