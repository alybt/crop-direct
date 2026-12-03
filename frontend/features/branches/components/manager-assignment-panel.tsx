"use client";

import { useState } from "react";
import { api, getErrorMessage } from "@/shared/api/client";
import { useAsync } from "@/shared/hooks/use-async";
import type { RoleAssignment } from "@/shared/types";
import { displayName } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, Input } from "@/shared/ui/input";

export function ManagerAssignmentPanel({ branchId, managerId, canSell, onChange }: {
  branchId: number;
  managerId?: number | null;
  canSell: boolean;
  onChange: () => void;
}) {
  const base = "/api/branches/" + branchId;
  const { data, error: loadError, refetch } = useAsync(async () => {
    const response = await api.get<{ data: RoleAssignment[] }>(base + "/manager-applications");
    return response.data.data;
  }, [base]);
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState<{ id: number; code: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await action();
      await refetch();
      onChange();
    } catch (failure) {
      setError(getErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Manager assignment</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {(error || loadError) && <Alert tone="error">{error || loadError}</Alert>}
        {managerId ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
              await api.patch(base + "/manager-assignment", { can_sell: !canSell });
            })}>{canSell ? "Revoke selling permission" : "Grant selling permission"}</Button>
            <Button variant="danger" disabled={busy} onClick={() => {
              if (window.confirm("Remove this Manager from the branch?")) {
                void run(async () => { await api.delete(base + "/manager-assignment"); });
              }
            }}>Remove Manager</Button>
          </div>
        ) : (
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const { data } = await api.post<{ id: number; code: string }>(base + "/manager-invitations", { email });
              setInvite(data);
              setEmail("");
            });
          }}>
            <Field label="Recipient email"><Input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
            <Button type="submit" disabled={busy}>Create invitation</Button>
          </form>
        )}
        {invite && <div className="space-y-2">
          <Field label="Private code · expires in seven days"><Input readOnly value={invite.code} /></Field>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(async () => {
            await api.delete(base + "/manager-invitations/" + invite.id);
            setInvite(null);
          })}>Revoke invitation</Button>
        </div>}
        {(data ?? []).map((application) => (
          <div key={application.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
            <p>{application.user ? displayName(application.user) : "Applicant"} · {application.status}</p>
            {application.status === "pending" && <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => {
                await api.patch(base + "/manager-applications/" + application.id, { status: "rejected" });
              })}>Reject</Button>
              <Button size="sm" disabled={busy || Boolean(managerId)} onClick={() => void run(async () => {
                await api.patch(base + "/manager-applications/" + application.id, { status: "approved" });
              })}>Approve and assign</Button>
            </div>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
