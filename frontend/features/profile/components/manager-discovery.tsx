"use client";

import { useState } from "react";
import { api, getErrorMessage } from "@/shared/api/client";
import { useAsync } from "@/shared/hooks/use-async";
import { useAuth } from "@/shared/providers/auth-provider";
import { dateLabel } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { LinkButton } from "@/shared/ui/link-button";
import { Field, Input } from "@/shared/ui/input";

type OpenBranch = {
  id: number;
  name: string;
  farm_business: { business_name: string; municipality?: string; province?: string };
};

type MyManagerApplication = {
  id: number;
  branch_id: number | null;
  branch_name: string | null;
  business_id: number | null;
  business?: { id: number; business_name: string; municipality?: string; province?: string } | null;
  status: "pending" | "approved" | "rejected";
  rejection_reason?: string | null;
  reviewed_at?: string | null;
  cooldown_until?: string | null;
  created_at?: string | null;
};

export function ManagerDiscovery({ onChange }: { onChange: () => void }) {
  const { user, refresh } = useAuth();
  const [search, setSearch] = useState("");
  const [referral, setReferral] = useState("");
  const [invitation, setInvitation] = useState("");
  const [branches, setBranches] = useState<OpenBranch[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const { data: myApplications, refetch: refetchApplications } = useAsync<MyManagerApplication[]>(
    async () => {
      const { data } = await api.get<{ data: MyManagerApplication[] }>(
        "/api/manager-applications/mine",
      );
      return data.data;
    },
    [user?.id],
  );

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (failure) {
      setError(getErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Manager onboarding</CardTitle>
        {user?.managed_branch_id ? (
          <Badge tone={user.managed_branch_can_sell ? "emerald" : "amber"} dot>
            {user.managed_branch_can_sell ? "Authorized to sell" : "Inventory-only mode"}
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        {message ? <Alert tone="info">{message}</Alert> : null}

        {user?.managed_branch_id ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50/50 p-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">
                Active branch assignment
              </p>
              <p className="text-sm font-medium text-stone-900">
                {user.managed_branch_name ?? `Branch #${user.managed_branch_id}`}
              </p>
            </div>
            <LinkButton href={`/branches/${user.managed_branch_id}`} size="sm">
              Open assigned branch
            </LinkButton>
          </div>
        ) : null}

        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const { data } = await api.get<{ data: OpenBranch[] }>("/api/manager-discovery", {
                params: referral.trim() ? { code: referral.trim() } : { search: search.trim() },
              });
              setBranches(data.data);
              setSearched(true);
            });
          }}
        >
          <Field label="Business name">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="e.g. Mango Group Sibugay"
            />
          </Field>
          <Field label="Business referral code">
            <Input
              value={referral}
              onChange={(event) => setReferral(event.target.value)}
              placeholder="Optional exact code"
            />
          </Field>
          <Button type="submit" disabled={busy || (!referral.trim() && search.trim().length < 2)}>
            Find open branches
          </Button>
        </form>

        {searched && branches.length === 0 ? (
          <p className="text-sm text-stone-600">No open branches found.</p>
        ) : null}

        {branches.map((branch) => (
          <div
            key={branch.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
          >
            <div>
              <p className="font-medium">
                {branch.name} · {branch.farm_business.business_name}
              </p>
              <p className="text-sm text-stone-600">
                {[branch.farm_business.municipality, branch.farm_business.province]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            <Button
              size="sm"
              disabled={busy || Boolean(user?.managed_branch_id)}
              onClick={() =>
                void run(async () => {
                  await api.post("/api/role-applications/manager", { branch_id: branch.id });
                  setMessage("Application sent to the Business Owner.");
                  await refetchApplications();
                  onChange();
                })
              }
            >
              Apply
            </Button>
          </div>
        ))}

        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await api.post("/api/manager-invitations/accept", { code: invitation.trim() });
              setInvitation("");
              await refresh();
              await refetchApplications();
              setMessage("Invitation accepted. Your assigned branch is now active.");
              onChange();
            });
          }}
        >
          <Field
            label="Private invitation code"
            hint="Paste the 64-character code issued by the Business Owner."
          >
            <Input
              type="password"
              autoComplete="off"
              value={invitation}
              onChange={(event) => setInvitation(event.target.value)}
            />
          </Field>
          <Button
            type="submit"
            variant="outline"
            disabled={busy || invitation.trim().length !== 64 || Boolean(user?.managed_branch_id)}
          >
            Accept invitation
          </Button>
        </form>

        {myApplications && myApplications.length > 0 ? (
          <div className="space-y-2 border-t border-stone-100 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Your manager applications
            </p>
            {myApplications.map((application) => (
              <div
                key={application.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-stone-200 p-3 text-sm"
              >
                <div className="space-y-0.5">
                  <p className="font-medium text-stone-900">
                    {application.branch_name ?? `Branch #${application.branch_id ?? "—"}`}
                    {application.business?.business_name
                      ? ` · ${application.business.business_name}`
                      : ""}
                  </p>
                  {application.rejection_reason ? (
                    <p className="text-xs text-red-600">
                      Reason: {application.rejection_reason}
                    </p>
                  ) : null}
                  {application.cooldown_until ? (
                    <p className="text-xs text-amber-700">
                      You can reapply to this business on {dateLabel(application.cooldown_until)}.
                    </p>
                  ) : null}
                </div>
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
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}