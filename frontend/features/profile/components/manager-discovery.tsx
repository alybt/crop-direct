"use client";

import { useState } from "react";
import { api, getErrorMessage } from "@/shared/api/client";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { LinkButton } from "@/shared/ui/link-button";
import { Field, Input } from "@/shared/ui/input";

type OpenBranch = {
  id: number;
  name: string;
  farm_business: { business_name: string; municipality?: string; province?: string };
};

export function ManagerDiscovery({ onChange }: { onChange: () => void }) {
  const [search, setSearch] = useState("");
  const [referral, setReferral] = useState("");
  const [invitation, setInvitation] = useState("");
  const [branches, setBranches] = useState<OpenBranch[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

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
      <CardHeader><CardTitle>Manager onboarding</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {message && <Alert tone="info">{message}</Alert>}
        <LinkButton href="/branches" size="sm" variant="outline">Open assigned branch</LinkButton>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const { data } = await api.get<{ data: OpenBranch[] }>("/api/manager-discovery", {
              params: referral.trim() ? { code: referral.trim() } : { search: search.trim() },
            });
            setBranches(data.data);
            setSearched(true);
          });
        }}>
          <Field label="Business name"><Input value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
          <Field label="Business referral code"><Input value={referral} onChange={(event) => setReferral(event.target.value)} /></Field>
          <Button type="submit" disabled={busy || (!referral.trim() && search.trim().length < 2)}>Find open branches</Button>
        </form>
        {searched && branches.length === 0 && <p className="text-sm text-stone-600">No open branches found.</p>}
        {branches.map((branch) => (
          <div key={branch.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
            <div>
              <p className="font-medium">{branch.name} · {branch.farm_business.business_name}</p>
              <p className="text-sm text-stone-600">{[branch.farm_business.municipality, branch.farm_business.province].filter(Boolean).join(", ")}</p>
            </div>
            <Button size="sm" disabled={busy} onClick={() => void run(async () => {
              await api.post("/api/role-applications/manager", { branch_id: branch.id });
              setMessage("Application sent to the Business Owner.");
              onChange();
            })}>Apply</Button>
          </div>
        ))}
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await api.post("/api/manager-invitations/accept", { code: invitation.trim() });
            setInvitation("");
            setMessage("Invitation accepted. Your branch is listed under Branches.");
            onChange();
          });
        }}>
          <Field label="Private invitation code"><Input type="password" autoComplete="off" value={invitation} onChange={(event) => setInvitation(event.target.value)} /></Field>
          <Button type="submit" variant="outline" disabled={busy || invitation.trim().length !== 64}>Accept invitation</Button>
        </form>
      </CardContent>
    </Card>
  );
}
