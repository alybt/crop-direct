"use client";

import { useState } from "react";
import { api, getErrorMessage } from "@/shared/api/client";
import { useAsync } from "@/shared/hooks/use-async";
import { useToast } from "@/shared/providers/toast-provider";
import type { RoleAssignment } from "@/shared/types";
import { dateLabel, displayName } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, Input } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";

interface ActiveInvitation {
  id: number;
  recipient_email: string;
  expires_at: string;
  created_at?: string;
}

interface PanelData {
  applications: RoleAssignment[];
  invitations: ActiveInvitation[];
}

export function ManagerAssignmentPanel({
  branchId,
  managerId,
  canSell,
  onChange,
}: {
  branchId: number;
  managerId?: number | null;
  canSell: boolean;
  onChange: () => void;
}) {
  const { toast } = useToast();
  const base = `/api/branches/${branchId}`;

  const { data, error: loadError, refetch } = useAsync<PanelData>(async () => {
    const [applicationsRes, invitationsRes] = await Promise.all([
      api.get<{ data: RoleAssignment[] }>(`${base}/manager-applications`),
      api.get<{ data: ActiveInvitation[] }>(`${base}/manager-invitations`),
    ]);
    return {
      applications: applicationsRes.data.data,
      invitations: invitationsRes.data.data,
    };
  }, [base]);

  const [email, setEmail] = useState("");
  const [issuedInvite, setIssuedInvite] = useState<{
    id: number;
    recipient_email: string;
    code: string;
    expires_at: string;
  } | null>(null);
  const [rejectingApplication, setRejectingApplication] = useState<RoleAssignment | null>(null);
  const [rejectReason, setRejectReason] = useState("");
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

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast({
        title: "Private invitation code copied",
        description: "Share it directly with the recipient so they can accept it on their profile.",
        variant: "success",
      });
    } catch {
      toast({ title: "Copy failed", description: "Copy the code directly from the field.", variant: "info" });
    }
  }

  const applications = data?.applications ?? [];
  const invitations = data?.invitations ?? [];

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Manager assignment &amp; selling authority</CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            Invite a manager by email, review incoming applications, or control selling permission.
          </p>
        </div>
        {managerId ? (
          <Badge tone={canSell ? "emerald" : "amber"} dot>
            {canSell ? "Authorized to sell" : "Inventory-only mode"}
          </Badge>
        ) : (
          <Badge tone="stone">Unassigned</Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {error || loadError ? <Alert tone="error">{error || loadError}</Alert> : null}

        {managerId ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.patch(`${base}/manager-assignment`, { can_sell: !canSell });
                  toast({
                    title: canSell ? "Selling permission revoked" : "Selling permission granted",
                    description: canSell
                      ? "The manager can now manage inventory and farm operations only."
                      : "The manager can now publish listings, review offers, and close deals.",
                    variant: "success",
                  });
                })
              }
            >
              {canSell ? "Revoke selling permission" : "Grant selling permission"}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Remove this Manager from the branch?")) {
                  void run(async () => {
                    await api.delete(`${base}/manager-assignment`);
                    toast({ title: "Manager removed from branch", variant: "info" });
                  });
                }
              }}
            >
              Remove Manager
            </Button>
          </div>
        ) : (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const { data: created } = await api.post<{
                  id: number;
                  recipient_email: string;
                  code: string;
                  expires_at: string;
                }>(`${base}/manager-invitations`, { email });
                setIssuedInvite(created);
                setEmail("");
                toast({
                  title: "Private invitation created",
                  description: "Copy the code now — it is only displayed once.",
                  variant: "success",
                });
              });
            }}
          >
            <Field label="Recipient email" hint="Must match the manager's verified account email.">
              <Input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="manager@example.com"
              />
            </Field>
            <Button type="submit" disabled={busy}>
              Create private invitation
            </Button>
          </form>
        )}

        {issuedInvite ? (
          <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50/50 p-3.5">
            <Field
              label={`Private code for ${issuedInvite.recipient_email} · expires ${dateLabel(issuedInvite.expires_at)}`}
              hint="Shown once for security. Copy and share it privately."
            >
              <Input readOnly value={issuedInvite.code} className="font-mono text-xs" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => void copyCode(issuedInvite.code)}>
                Copy code
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api.delete(`${base}/manager-invitations/${issuedInvite.id}`);
                    setIssuedInvite(null);
                    toast({ title: "Invitation revoked", variant: "info" });
                  })
                }
              >
                Revoke invitation
              </Button>
            </div>
          </div>
        ) : null}

        {!managerId && invitations.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Active private invitations ({invitations.length})
            </p>
            {invitations.map((invite) => (
              <div
                key={invite.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 p-3 text-sm"
              >
                <div>
                  <p className="font-medium text-stone-900">{invite.recipient_email}</p>
                  <p className="text-xs text-stone-500">
                    Expires {dateLabel(invite.expires_at)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api.delete(`${base}/manager-invitations/${invite.id}`);
                      if (issuedInvite?.id === invite.id) setIssuedInvite(null);
                      toast({ title: "Invitation revoked", variant: "info" });
                    })
                  }
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        ) : null}

        {applications.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Manager applications ({applications.length})
            </p>
            {applications.map((application) => (
              <div
                key={application.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 p-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-stone-900">
                      {application.user ? displayName(application.user) : "Applicant"}
                    </p>
                    <Badge
                      tone={
                        application.status === "approved"
                          ? "emerald"
                          : application.status === "rejected"
                            ? "red"
                            : "amber"
                      }
                      dot
                    >
                      {application.status}
                    </Badge>
                  </div>
                  {application.user?.email ? (
                    <p className="text-xs text-stone-500">{application.user.email}</p>
                  ) : null}
                  {application.rejection_reason ? (
                    <p className="text-xs text-red-600">
                      Rejection reason: {application.rejection_reason}
                    </p>
                  ) : null}
                </div>
                {application.status === "pending" ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setRejectingApplication(application);
                        setRejectReason("");
                      }}
                    >
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy || Boolean(managerId)}
                      onClick={() =>
                        void run(async () => {
                          await api.patch(`${base}/manager-applications/${application.id}`, {
                            status: "approved",
                          });
                          toast({
                            title: "Manager approved and assigned",
                            variant: "success",
                          });
                        })
                      }
                    >
                      Approve and assign
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </CardContent>

      <Modal
        open={Boolean(rejectingApplication)}
        onClose={() => {
          if (!busy) {
            setRejectingApplication(null);
            setRejectReason("");
          }
        }}
        title="Reject manager application"
        description="The applicant will be able to reapply to your business after 7 days."
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setRejectingApplication(null);
                setRejectReason("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                if (!rejectingApplication) return;
                void run(async () => {
                  await api.patch(`${base}/manager-applications/${rejectingApplication.id}`, {
                    status: "rejected",
                    rejection_reason: rejectReason.trim() || null,
                  });
                  setRejectingApplication(null);
                  setRejectReason("");
                  toast({ title: "Application rejected", variant: "info" });
                });
              }}
            >
              Confirm rejection
            </Button>
          </>
        }
      >
        <Field label="Reason (optional)" hint="Shown to the applicant on their profile.">
          <Input
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            placeholder="e.g. Position already filled or missing branch details."
          />
        </Field>
      </Modal>
    </Card>
  );
}