"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { listBranches, listFarmBusinesses } from "@/shared/api/resources";
import type { Branch, FarmBusiness } from "@/shared/types";
import { displayName } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import { ArrowRight, Building, RefreshCw } from "@/shared/ui/icons";
import { AdminBranchesView } from "./admin-branches-view";

type Tab = "businesses" | "branches";

export function AdminBusinessesView() {
  const { user, isStaff } = useAuth();
  const [tab, setTab] = useState<Tab>("businesses");
  const { data: businesses, loading: lb, error: eb, refetch: rb } = useAsync(() => listFarmBusinesses(), []);
  const { data: branches, loading: lbr, error: ebr, refetch: rbr } = useAsync(() => listBranches(), []);

  if (!user) return null;
  if (!isStaff) return <div className="space-y-4"><PageHeader eyebrow="Administration" title="Businesses" /><Alert tone="warning" title="Staff access required">Only administrators and assistants can view businesses.</Alert></div>;
  const loading = lb || lbr;
  if (loading && !businesses && !branches) return <PageLoading label="Loading businesses..." />;
  const refetchAll = () => { void rb(); void rbr(); };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Administration" title="Businesses" description="View registered businesses and their branches."
        actions={<Button variant="outline" size="sm" onClick={refetchAll}><RefreshCw size={14} /> Refresh</Button>} />
      {eb || ebr ? <Alert tone="error" title="Could not load data">{eb || ebr}</Alert> : null}
      <Tabs value={tab} onChange={(v) => setTab(v as Tab)} items={[
        { value: "businesses", label: "Businesses", count: (businesses ?? []).length },
        { value: "branches", label: "Branches", count: (branches ?? []).length },
      ]} />
      {tab === "businesses" ? <BusinessesTab items={businesses ?? []} /> : <AdminBranchesView embedded />}
    </div>
  );
}

function BusinessesTab({ items }: { items: FarmBusiness[] }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter((b) =>
      [b.business_name, b.municipality, b.province, b.owner?.email, b.owner ? displayName(b.owner) : ""]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s)),
    );
  }, [items, q]);

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Business list</CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            Registered farm businesses. Click any business to view its full profile.
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <Field label="Search">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search business, owner, location..."
          />
        </Field>
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Building size={22} />}
            title="No businesses found"
            description="Adjust your search."
          />
        ) : (
          filtered.map((b) => (
            <Link
              key={b.id}
              href={`/admin/businesses/${b.id}`}
              className="group flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5 transition hover:border-brand-300 hover:bg-brand-50/20"
            >
              <div className="min-w-0">
                <p className="font-semibold text-stone-900 group-hover:text-brand-700">
                  {b.business_name}
                </p>
                <p className="text-xs text-stone-500">
                  {[b.municipality, b.province].filter(Boolean).join(", ") || "No location"}
                  {b.owner ? ` · Owner: ${displayName(b.owner)}` : ""}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone="stone">{b.branches_count ?? b.branches?.length ?? 0} branches</Badge>
                  <Badge tone="stone">{b.workers_count ?? b.workers?.length ?? 0} workers</Badge>
                  <Badge tone="stone">{b.managers_count ?? b.managers?.length ?? 0} managers</Badge>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 group-hover:underline">
                View <ArrowRight size={13} />
              </span>
            </Link>
          ))
        )}
      </CardContent>
    </Card>
  );
}
