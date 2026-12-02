"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import { applyBusinessOwner, myRoleAssignments } from "@/shared/api/auth";
import {
  addBusinessWorker,
  createBranch,
  deleteBranch,
  listUsers,
  myBusinesses,
  updateBranch,
} from "@/shared/api/resources";
import type { Branch, FarmBusiness, RoleAssignment, User, Worker } from "@/shared/types";
import { displayName } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import { Building, CheckCircle, Copy, KeyRound, MapPin, Pencil, Plus, RefreshCw, Trash, Users } from "@/shared/ui/icons";

type Tab = "branches" | "employees";

export function BusinessView() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("branches");
  const [creatingBusiness, setCreatingBusiness] = useState(false);
  const [bizName, setBizName] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [province, setProvince] = useState("");
  const [savingBiz, setSavingBiz] = useState(false);
  const [bizError, setBizError] = useState<string | null>(null);

  const { data: businesses, loading, error, refetch } = useAsync<FarmBusiness[]>(
    () => (user ? myBusinesses() : Promise.resolve([])),
    [user?.id],
  );
  const { data: roleAssignments, refetch: refetchRoles } = useAsync<RoleAssignment[]>(
    () => (user ? myRoleAssignments() : Promise.resolve([])),
    [user?.id],
  );

  const business = useMemo(() => (businesses ?? [])[0] ?? null, [businesses]);
  const myBusinessOwnerApp = (roleAssignments ?? []).find((r) => r.role?.name === "business_owner");
  const canManage = user?.role === "business_owner" || user?.role === "admin" || myBusinessOwnerApp?.status === "approved";

  async function submitBusinessOwner() {
    if (!bizName.trim()) { setBizError("Business name is required."); return; }
    setSavingBiz(true); setBizError(null);
    try {
      await applyBusinessOwner({ business_name: bizName.trim(), municipality: municipality.trim() || null, province: province.trim() || null });
      toast({ title: "Business owner application submitted", description: "Waiting for admin approval.", variant: "success" });
      setCreatingBusiness(false);
      setBizName(""); setMunicipality(""); setProvince("");
      await refetch(); await refetchRoles();
    } catch (reason) { setBizError(getErrorMessage(reason)); }
    finally { setSavingBiz(false); }
  }

  if (!user) return null;

  if (loading && !businesses) return <PageLoading label="Loading business..." />;

  const showApply = !canManage && (!myBusinessOwnerApp || myBusinessOwnerApp.status === "rejected");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Business"
        description="Manage your branches, managers, and workers in one place."
        actions={<Button variant="outline" size="sm" onClick={() => { void refetch(); void refetchRoles(); }}><RefreshCw size={14} /> Refresh</Button>}
      />

      {error ? <Alert tone="error" title="Could not load business">{error}</Alert> : null}

      {myBusinessOwnerApp && myBusinessOwnerApp.status === "pending" ? (
        <Alert tone="warning" title="Business owner application pending">Your application for <strong>{myBusinessOwnerApp.business?.business_name ?? "your business"}</strong> is waiting for admin approval.</Alert>
      ) : null}
      {myBusinessOwnerApp && myBusinessOwnerApp.status === "rejected" ? (
        <Alert tone="error" title="Business owner application rejected">{myBusinessOwnerApp.rejection_reason || "An admin rejected your application. You can apply again."}</Alert>
      ) : null}

      {showApply ? (
        <Card>
          <CardHeader>
            <CardTitle>Become a business owner</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-stone-600">Create your business to manage branches, managers, and workers. Your application will be reviewed by an admin.</p>
            <Button size="sm" onClick={() => setCreatingBusiness(true)}><Plus size={14} /> Apply as business owner</Button>
          </CardContent>
        </Card>
      ) : null}

      {business ? (
        <>
          <BusinessSummary business={business} />
          <Tabs
            items={[{ value: "branches", label: "Branches", count: (business.branches ?? []).length }, { value: "employees", label: "Employees", count: (business.workers ?? []).length + (business.managers ?? []).length }]}
            value={tab}
            onChange={(v) => setTab(v as Tab)}
          />
          {tab === "branches" ? <BranchesSection business={business} onChanged={refetch} /> : <EmployeesSection business={business} onChanged={refetch} />}
        </>
      ) : !showApply && !loading ? (
        <EmptyState icon={<Building size={22} />} title="No business found" description="Once your business owner application is approved, your business will appear here." />
      ) : null}

      <Modal open={creatingBusiness} onClose={() => setCreatingBusiness(false)} title="Apply as business owner"
        description="Submit your business for admin review."
        footer={<><Button variant="outline" onClick={() => setCreatingBusiness(false)} disabled={savingBiz}>Cancel</Button><Button onClick={submitBusinessOwner} loading={savingBiz}><CheckCircle size={15} /> Submit application</Button></>}>
        <div className="space-y-4">
          {bizError ? <Alert tone="error">{bizError}</Alert> : null}
          <Field label="Business name" required><Input value={bizName} onChange={(e) => setBizName(e.target.value)} placeholder="Santos Mango Farms" /></Field>
          <Field label="Municipality"><Input value={municipality} onChange={(e) => setMunicipality(e.target.value)} placeholder="Alicia" /></Field>
          <Field label="Province"><Input value={province} onChange={(e) => setProvince(e.target.value)} placeholder="Zamboanga Sibugay" /></Field>
        </div>
      </Modal>
    </div>
  );
}

function BusinessSummary({ business }: { business: FarmBusiness }) {
  const { toast } = useToast();
  const referral = business.referral_code ?? "";
  async function copyCode() {
    if (!referral) return;
    try { await navigator.clipboard.writeText(referral); toast({ title: "Referral code copied", variant: "success" }); }
    catch { toast({ title: "Could not copy", description: referral, variant: "info" }); }
  }
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">Business</p>
          <h2 className="text-xl font-semibold text-stone-900">{business.business_name}</h2>
          <p className="text-sm text-stone-500">{[business.municipality, business.province].filter(Boolean).join(", ") || "No location set"}</p>
        </div>
        <div className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-700"><KeyRound size={13} /> Manager referral code</p>
          <div className="mt-1 flex items-center gap-2">
            <code className="text-lg font-bold tracking-wider text-brand-900">{referral || "—"}</code>
            {referral ? <Button variant="ghost" size="sm" onClick={copyCode} aria-label="Copy referral code"><Copy size={14} /></Button> : null}
          </div>
          <p className="text-[11px] text-brand-700/80">Share this code so a manager can apply to your business.</p>
        </div>
      </CardContent>
    </Card>
  );
}

function BranchesSection({ business, onChanged }: { business: FarmBusiness; onChanged: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [managerId, setManagerId] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data: managers } = useAsync<User[]>(() => listUsers({ role: "manager" }), [business.id]);
  const branches = business.branches ?? [];

  function openCreate() { setEditing(null); setName(""); setAddress(""); setManagerId(""); setErr(null); setOpen(true); }
  function openEdit(b: Branch) { setEditing(b); setName(b.name); setAddress(b.address ?? ""); setManagerId(b.manager_id ? String(b.manager_id) : ""); setErr(null); setOpen(true); }

  async function save() {
    if (!name.trim()) { setErr("Branch name is required."); return; }
    setSaving(true); setErr(null);
    try {
      const payload = { name: name.trim(), address: address.trim() || null, manager_id: managerId ? Number(managerId) : null };
      if (editing) { await updateBranch(editing.id, payload); toast({ title: "Branch updated", variant: "success" }); }
      else { await createBranch(payload); toast({ title: "Branch created", variant: "success" }); }
      setOpen(false); onChanged();
    } catch (reason) { setErr(getErrorMessage(reason)); }
    finally { setSaving(false); }
  }

  async function remove(b: Branch) {
    if (!window.confirm(`Delete ${b.name}?`)) return;
    setBusyId(b.id);
    try { await deleteBranch(b.id); toast({ title: "Branch deleted", variant: "success" }); onChanged(); }
    catch (reason) { toast({ title: "Could not delete branch", description: getErrorMessage(reason), variant: "error" }); }
    finally { setBusyId(null); }
  }

  return (
    <Card>
      <CardHeader>
        <div><CardTitle>Branches</CardTitle><p className="mt-1 text-sm text-stone-500">Business sites under {business.business_name}.</p></div>
        <Button size="sm" onClick={openCreate}><Plus size={14} /> Add branch</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {branches.length === 0 ? <EmptyState icon={<Building size={22} />} title="No branches yet" description="Add a branch for this business." /> : branches.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
            <div className="min-w-0">
              <p className="font-semibold text-stone-900">{b.name}</p>
              <p className="flex items-center gap-1 text-sm text-stone-500"><MapPin size={13} /> {b.address || "No address"}</p>
              <p className="text-xs text-stone-400">Manager: {b.manager ? displayName(b.manager) : b.manager_id ? `#${b.manager_id}` : "Unassigned"}</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => openEdit(b)}><Pencil size={14} /> Edit</Button>
              <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={busyId === b.id} onClick={() => remove(b)}><Trash size={14} /></Button>
            </div>
          </div>
        ))}
      </CardContent>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit ${editing.name}` : "Add branch"} description="Branch details and manager assignment."
        footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{editing ? "Save changes" : "Create branch"}</Button></>}>
        <div className="space-y-4">
          {err ? <Alert tone="error">{err}</Alert> : null}
          <Field label="Branch name" required><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="La Paz Mango Branch" /></Field>
          <Field label="Address"><Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Municipality, Province" /></Field>
          <Field label="Manager" hint="Assign an approved manager."><Select value={managerId} onChange={(e) => setManagerId(e.target.value)}><option value="">Unassigned</option>{(managers ?? []).map((m) => <option key={m.id} value={m.id}>{displayName(m)} · {m.email}</option>)}</Select></Field>
        </div>
      </Modal>
    </Card>
  );
}

function EmployeesSection({ business, onChanged }: { business: FarmBusiness; onChanged: () => void }) {
  return (
    <div className="space-y-6">
      <ManagersSection business={business} />
      <WorkersSection business={business} onChanged={onChanged} />
    </div>
  );
}

function ManagersSection({ business }: { business: FarmBusiness }) {
  const { toast } = useToast();
  const managers = business.managers ?? [];
  const referral = business.referral_code ?? "";
  async function copyCode() {
    if (!referral) return;
    try { await navigator.clipboard.writeText(referral); toast({ title: "Referral code copied", variant: "success" }); }
    catch { toast({ title: "Referral code", description: referral, variant: "info" }); }
  }
  return (
    <Card>
      <CardHeader>
        <div><CardTitle>Managers</CardTitle><p className="mt-1 text-sm text-stone-500">Managers apply using your referral code. Admin approves the application.</p></div>
        <Button size="sm" variant="outline" onClick={copyCode} disabled={!referral}><Copy size={14} /> Copy referral code</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <Alert tone="info" title="Add Manager (Referral code)">Share referral code <code className="rounded bg-stone-100 px-1.5 py-0.5 font-semibold">{referral || "—"}</code> with the person you want as manager. They apply from their profile as Manager using this code.</Alert>
        {managers.length === 0 ? <EmptyState icon={<Users size={22} />} title="No managers yet" description="Share your referral code to invite a manager." /> : managers.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
            <div>
              <p className="font-semibold text-stone-900">{m.user ? displayName(m.user) : `User #${m.user_id}`}</p>
              <p className="text-xs text-stone-500">{m.user?.email ?? "—"}</p>
            </div>
            <Badge tone={m.status === "approved" ? "emerald" : m.status === "pending" ? "amber" : "red"} dot>{m.status}</Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function WorkersSection({ business, onChanged }: { business: FarmBusiness; onChanged: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [salary, setSalary] = useState("");
  const [branchId, setBranchId] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const workers = business.workers ?? [];

  async function save() {
    if (!name.trim()) { setErr("Worker name is required."); return; }
    setSaving(true); setErr(null);
    try {
      await addBusinessWorker(business.id, { name: name.trim(), role_title: roleTitle.trim() || null, salary: salary ? Number(salary) : null, branch_id: branchId ? Number(branchId) : null, status: "active" });
      toast({ title: "Worker added", variant: "success" });
      setOpen(false); setName(""); setRoleTitle(""); setSalary(""); setBranchId(""); onChanged();
    } catch (reason) { setErr(getErrorMessage(reason)); }
    finally { setSaving(false); }
  }

  return (
    <Card>
      <CardHeader>
        <div><CardTitle>Workers</CardTitle><p className="mt-1 text-sm text-stone-500">Employees/workers under this business.</p></div>
        <Button size="sm" onClick={() => setOpen(true)}><Plus size={14} /> Add worker</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {workers.length === 0 ? <EmptyState icon={<Users size={22} />} title="No workers yet" description="Add workers who belong to this business." /> : workers.map((w: Worker) => (
          <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
            <div>
              <p className="font-semibold text-stone-900">{w.name}</p>
              <p className="text-xs text-stone-500">{w.role_title || "Worker"}{w.branch?.name ? ` · ${w.branch.name}` : ""}</p>
            </div>
            <Badge tone={w.status === "active" ? "emerald" : "stone"} dot>{w.status || "active"}</Badge>
          </div>
        ))}
      </CardContent>

      <Modal open={open} onClose={() => setOpen(false)} title="Add worker" description="Add a worker to this business."
        footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}><Plus size={15} /> Add worker</Button></>}>
        <div className="space-y-4">
          {err ? <Alert tone="error">{err}</Alert> : null}
          <Field label="Name" required><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Worker name" /></Field>
          <Field label="Role / title"><Input value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="Field worker" /></Field>
          <Field label="Salary"><Input type="number" min="0" step="0.01" value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="0.00" /></Field>
          <Field label="Branch"><Select value={branchId} onChange={(e) => setBranchId(e.target.value)}><option value="">No branch</option>{(business.branches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        </div>
      </Modal>
    </Card>
  );
}
