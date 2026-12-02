"use client";

import { useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import { applyBusinessOwner, applyManagerRole, myRoleAssignments } from "@/shared/api/auth";
import type { RoleAssignment } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Briefcase, Building, KeyRound, Plus, RefreshCw } from "@/shared/ui/icons";

function statusTone(status: string) {
  if (status === "approved") return "emerald" as const;
  if (status === "rejected") return "red" as const;
  return "amber" as const;
}

export function RoleApplicationCard() {
  const { user, refresh } = useAuth();
  const { toast } = useToast();
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [province, setProvince] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: assignments, loading, error, refetch } = useAsync<RoleAssignment[]>(
    () => (user ? myRoleAssignments() : Promise.resolve([])),
    [user?.id],
  );

  if (!user || user.role === "admin") return null;

  const list = assignments ?? [];
  const hasPendingOrApproved = (roleName: string, businessId?: number | null) =>
    list.some((a) => a.role?.name === roleName && ["pending", "approved"].includes(a.status) && (businessId == null ? true : a.business_id === businessId));
  const canApplyOwner = !hasPendingOrApproved("business_owner");
  const canApplyManager = true; // can apply to different businesses; backend validates duplicates

  async function submitOwner() {
    if (!businessName.trim()) { setFormError("Business name is required."); return; }
    setSaving(true); setFormError(null);
    try {
      await applyBusinessOwner({ business_name: businessName.trim(), municipality: municipality.trim() || null, province: province.trim() || null });
      toast({ title: "Business owner application submitted", description: "An admin will review your application.", variant: "success" });
      setOwnerOpen(false); setBusinessName(""); setMunicipality(""); setProvince("");
      await refetch(); await refresh();
    } catch (reason) { setFormError(getErrorMessage(reason)); }
    finally { setSaving(false); }
  }

  async function submitManager() {
    if (!referralCode.trim()) { setFormError("Referral code is required."); return; }
    setSaving(true); setFormError(null);
    try {
      await applyManagerRole({ referral_code: referralCode.trim() });
      toast({ title: "Manager application submitted", description: "An admin will review your application.", variant: "success" });
      setManagerOpen(false); setReferralCode("");
      await refetch(); await refresh();
    } catch (reason) { setFormError(getErrorMessage(reason)); }
    finally { setSaving(false); }
  }

  const roleApps = list.filter((a) => ["business_owner", "manager"].includes(a.role?.name ?? ""));

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Business roles</CardTitle>
          <p className="mt-1 text-sm text-stone-500">Apply to become a business owner or a manager using a business referral code.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => refetch()}><RefreshCw size={13} /> Refresh</Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => { setFormError(null); setBusinessName(user.company_name ?? ""); setMunicipality(user.city_municipality ?? ""); setProvince(user.province ?? ""); setOwnerOpen(true); }} disabled={!canApplyOwner}>
            <Building size={14} /> Apply as business owner
          </Button>
          <Button size="sm" variant="outline" onClick={() => { setFormError(null); setManagerOpen(true); }} disabled={!canApplyManager}>
            <KeyRound size={14} /> Apply as manager
          </Button>
        </div>
        {!canApplyOwner ? <p className="text-xs text-stone-500">You already have a pending or approved business owner application.</p> : null}

        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">Your role applications</p>
          {loading && !assignments ? <p className="text-sm text-stone-500">Loading...</p> : null}
          {!loading && roleApps.length === 0 ? <p className="text-sm text-stone-500">No business role applications yet.</p> : null}
          {roleApps.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3">
              <div className="min-w-0">
                <p className="font-medium text-stone-900">{a.role?.name === "business_owner" ? "Business Owner" : "Manager"}{a.business?.business_name ? ` · ${a.business.business_name}` : ""}</p>
                <p className="text-xs text-stone-500">
                  {a.referral_code_used ? `Referral: ${a.referral_code_used}` : "Business owner application"}
                  {a.rejection_reason ? ` · Reason: ${a.rejection_reason}` : ""}
                </p>
              </div>
              <Badge tone={statusTone(a.status)} dot>{a.status}</Badge>
            </div>
          ))}
        </div>
      </CardContent>

      <Modal open={ownerOpen} onClose={() => setOwnerOpen(false)} title="Apply as business owner" description="Create your business. An admin will review and approve the application."
        footer={<><Button variant="outline" onClick={() => setOwnerOpen(false)} disabled={saving}>Cancel</Button><Button onClick={submitOwner} loading={saving}><Building size={14} /> Submit</Button></>}>
        <div className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <Field label="Business name" required><Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="My Farm Business" /></Field>
          <Field label="Municipality"><Input value={municipality} onChange={(e) => setMunicipality(e.target.value)} /></Field>
          <Field label="Province"><Input value={province} onChange={(e) => setProvince(e.target.value)} /></Field>
        </div>
      </Modal>

      <Modal open={managerOpen} onClose={() => setManagerOpen(false)} title="Apply as manager" description="Enter the referral code shared by the business owner."
        footer={<><Button variant="outline" onClick={() => setManagerOpen(false)} disabled={saving}>Cancel</Button><Button onClick={submitManager} loading={saving}><KeyRound size={14} /> Submit</Button></>}>
        <div className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <Field label="Referral code" required hint="Ask the business owner for their business referral code."><Input value={referralCode} onChange={(e) => setReferralCode(e.target.value)} placeholder="SANTOS2026" /></Field>
        </div>
      </Modal>
    </Card>
  );
}
