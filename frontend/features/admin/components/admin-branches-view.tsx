"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import {
  listBranches,
  listCycles,
  listStatusChangeLogs,
  updateBranchStatus,
  updateCycleStatus,
} from "@/shared/api/resources";
import type { Branch, Cycle, StatusChangeLog } from "@/shared/types";
import { cycleCropNamesLabel, cycleStatusLabel, cycleStatusTone } from "@/shared/lib/cycles";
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
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import { Building, RefreshCw } from "@/shared/ui/icons";

const BRANCH_STATUSES = ["active", "inactive", "suspended"] as const;
const CYCLE_STATUSES = ["planning", "ongoing", "harvest", "completed", "ended", "archived", "cancelled"] as const;

function branchStatusTone(status?: string | null) {
  switch ((status ?? "active").toLowerCase()) {
    case "active": return "emerald" as const;
    case "inactive": return "stone" as const;
    case "suspended": return "red" as const;
    default: return "amber" as const;
  }
}

export function AdminBranchesView({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, isAdmin } = useAuth();
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [noteTarget, setNoteTarget] = useState<{ type: "branch" | "cycle"; id: number; status: string; label: string } | null>(null);
  const [note, setNote] = useState("");

  const { data: branches, loading: lb, error: eb, refetch: rb, setData: setBranches } = useAsync(() => listBranches(), []);
  const { data: cycles, loading: lc, error: ec, refetch: rc, setData: setCycles } = useAsync(() => listCycles(), []);
  const { data: logs, loading: ll, refetch: rl } = useAsync(() => listStatusChangeLogs({ per_page: 50 }), []);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const items = branches ?? [];
    if (!s) return items;
    return items.filter((b) =>
      [b.name, b.address, b.status, b.farm_business?.business_name, b.manager ? displayName(b.manager) : ""]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s)),
    );
  }, [branches, q]);

  const cyclesByBranch = useMemo(() => {
    const map = new Map<number, Cycle[]>();
    for (const cycle of cycles ?? []) {
      const branchId = cycle.farm_planting?.branch_id;
      if (branchId == null) continue;
      const arr = map.get(branchId) ?? [];
      arr.push(cycle);
      map.set(branchId, arr);
    }
    // fallback: assign cycles by manager to branches with that manager (if not already assigned by planting)
    for (const branch of branches ?? []) {
      if (!branch.manager_id) continue;
      for (const cycle of cycles ?? []) {
        if (cycle.farmer_id !== branch.manager_id) continue;
        const arr = map.get(branch.id) ?? [];
        if (!arr.some((c) => c.id === cycle.id)) arr.push(cycle);
        map.set(branch.id, arr);
      }
    }
    return map;
  }, [cycles, branches]);

  if (!user) return null;
  if (!isAdmin) return embedded ? <Alert tone="warning" title="Admin access required">Only administrators can manage branch and cycle statuses.</Alert> : <div className="space-y-4"><PageHeader eyebrow="Administration" title="Branches" /><Alert tone="warning" title="Admin access required">Only administrators can manage branch and cycle statuses.</Alert></div>;

  const loading = lb || lc;
  if (loading && !branches && !cycles) return <PageLoading label="Loading branches..." />;

  function refreshAll() { void rb(); void rc(); void rl(); }

  async function confirmStatusChange() {
    if (!noteTarget) return;
    const { type, id, status, label } = noteTarget;
    const key = `${type}-${id}`;
    setSavingKey(key);
    try {
      if (type === "branch") {
        const updated = await updateBranchStatus(id, { status, note: note.trim() || null });
        setBranches((prev) => (prev ?? []).map((b) => (b.id === id ? { ...b, ...updated } : b)));
      } else {
        const updated = await updateCycleStatus(id, { status, note: note.trim() || null });
        setCycles((prev) => (prev ?? []).map((c) => (c.id === id ? { ...c, ...updated } : c)));
      }
      toast({ title: `${label} status updated`, description: `Status changed to ${titleCase(status)}.`, variant: "success" });
      setNoteTarget(null);
      setNote("");
      void rl();
    } catch (reason) {
      toast({ title: "Could not update status", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {!embedded ? (
        <PageHeader eyebrow="Administration" title="Branches" description="Manage branch and cycle statuses. All status changes are logged."
          actions={<Button variant="outline" size="sm" onClick={refreshAll}><RefreshCw size={14} /> Refresh</Button>} />
      ) : (
        <div className="flex justify-end"><Button variant="outline" size="sm" onClick={refreshAll}><RefreshCw size={14} /> Refresh</Button></div>
      )}
      {eb || ec ? <Alert tone="error" title="Could not load data">{eb || ec}</Alert> : null}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Branch status management</CardTitle>
            <p className="mt-1 text-sm text-stone-500">Change branch/cycle status as admin. Changes are recorded in status logs.</p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Search"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search branch, business, manager, status..." /></Field>
          {filtered.length === 0 ? (
            <EmptyState icon={<Building size={22} />} title="No branches found" description="Adjust your search." />
          ) : filtered.map((branch) => {
            const branchCycles = cyclesByBranch.get(branch.id) ?? [];
            const bKey = `branch-${branch.id}`;
            return (
              <div key={branch.id} className="rounded-xl border border-stone-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/branches/${branch.id}`} className="font-semibold text-stone-900 hover:text-brand-700 hover:underline">{branch.name}</Link>
                      <Badge tone={branchStatusTone(branch.status)} dot>{titleCase(branch.status ?? "active")}</Badge>
                    </div>
                    <p className="text-xs text-stone-500">
                      {branch.farm_business ? <Link href={`/admin/businesses/${branch.farm_business.id}`} className="font-medium text-brand-700 hover:underline">{branch.farm_business.business_name}</Link> : "No business"}
                      {" · Manager: "}{branch.manager ? displayName(branch.manager) : "Unassigned"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select value={branch.status ?? "active"} disabled={savingKey === bKey} onChange={(e) => setNoteTarget({ type: "branch", id: branch.id, status: e.target.value, label: branch.name })}>
                      {BRANCH_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
                    </Select>
                  </div>
                </div>

                <div className="mt-3 rounded-lg bg-stone-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">Cycles ({branchCycles.length})</p>
                  {branchCycles.length === 0 ? <p className="mt-1 text-xs text-stone-400">No cycles in this branch.</p> : (
                    <div className="mt-2 space-y-2">
                      {branchCycles.map((cycle) => {
                        const cKey = `cycle-${cycle.id}`;
                        return (
                          <div key={cycle.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                            <div className="min-w-0">
                              <Link href={`/cycles/${cycle.id}`} className="text-sm font-medium text-stone-900 hover:text-brand-700 hover:underline">
                                {cycleCropNamesLabel(cycle)} · Cycle #{cycle.id}
                              </Link>
                              <p className="text-[11px] text-stone-500">
                                {dateLabel(cycle.starting_date ?? cycle.date_from)} – {dateLabel(cycle.end_date ?? cycle.date_to)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge tone={cycleStatusTone(cycle.status)} dot>{cycleStatusLabel(cycle.status)}</Badge>
                              <Select value={cycle.status ?? "ongoing"} disabled={savingKey === cKey} onChange={(e) => setNoteTarget({ type: "cycle", id: cycle.id, status: e.target.value, label: `${cycleCropNamesLabel(cycle)} #${cycle.id}` })}>
                                {CYCLE_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
                              </Select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Status change logs</CardTitle>
            <p className="mt-1 text-sm text-stone-500">Recent branch and cycle status changes by admins.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void rl()} disabled={ll}><RefreshCw size={14} /> Refresh</Button>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {(logs ?? []).length === 0 ? (
            <div className="px-5 pb-5 sm:px-6"><EmptyState icon={<Building size={22} />} title="No status changes yet" description="Status changes will appear here." /></div>
          ) : (
            <TableWrap>
              <THead><TR><TH>When</TH><TH>Entity</TH><TH>Change</TH><TH>Changed by</TH><TH>Note</TH></TR></THead>
              <TBody>
                {(logs ?? []).map((log) => (
                  <TR key={log.id}>
                    <TD className="text-xs text-stone-500">{log.created_at ? dateLabel(log.created_at) : "—"}</TD>
                    <TD><Badge tone={log.entity_type === "branch" ? "blue" : "emerald"}>{titleCase(log.entity_type)}</Badge> <span className="text-xs text-stone-600">#{log.entity_id}</span></TD>
                    <TD className="text-xs"><span className="text-stone-400">{log.old_status ?? "—"}</span> → <span className="font-semibold text-stone-800">{log.new_status}</span></TD>
                    <TD className="text-xs text-stone-600">{log.changedBy ? displayName(log.changedBy) : log.changed_by_user ? displayName(log.changed_by_user) : `User #${log.changed_by}`}</TD>
                    <TD className="text-xs text-stone-500">{log.note || "—"}</TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      <Modal open={Boolean(noteTarget)} onClose={() => { if (!savingKey) { setNoteTarget(null); setNote(""); } }} title="Confirm status change"
        description={noteTarget ? `Change ${noteTarget.type} "${noteTarget.label}" status to ${titleCase(noteTarget.status)}.` : undefined}
        footer={<><Button variant="outline" onClick={() => { setNoteTarget(null); setNote(""); }} disabled={Boolean(savingKey)}>Cancel</Button><Button onClick={confirmStatusChange} loading={Boolean(savingKey)}>Confirm</Button></>}>
        <Field label="Note (optional)" hint="Recorded in status change log."><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for status change..." /></Field>
      </Modal>
    </div>
  );
}
