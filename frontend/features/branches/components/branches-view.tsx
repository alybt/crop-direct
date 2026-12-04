"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  createBranch,
  createBranchManager,
  deleteBranch,
  listBranches,
  listBranchManagers,
  listUsers,
  updateBranch,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Branch, User } from "@/shared/types";
import { VERIFICATION_LABELS } from "@/shared/constants";
import { dateLabel, displayName } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import {
  ArrowRight,
  Building,
  CheckCircle,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Trash,
  Users,
} from "@/shared/ui/icons";

interface BranchData {
  branches: Branch[];
  managers: User[];
  owners: User[];
}

export function BranchesView() {
  const { user, isApprovedAccount } = useAuth();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Branch | null>(null);
  const [creating, setCreating] = useState(false);
  const [creatingManager, setCreatingManager] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const isAdmin = user?.role === "admin";
  const isOwner = user?.role === "business_owner";
  const isManager = user?.role === "manager" || Boolean(user?.managed_branch_id);
  const canManage = isAdmin || (isOwner && isApprovedAccount);
  const pendingOwner = isOwner && !isApprovedAccount;

  const { data, loading, error, refetch } = useAsync<BranchData>(async () => {
    if (!user) return { branches: [], managers: [], owners: [] };
    const [branches, managers, owners] = await Promise.all([
      listBranches(),
      // Owners only see the managers they created; admins see every manager.
      isAdmin ? listUsers({ role: "manager" }) : canManage ? listBranchManagers() : Promise.resolve([]),
      isAdmin ? listUsers({ role: "business_owner" }) : Promise.resolve([]),
    ]);
    return { branches, managers, owners };
  }, [user?.id, user?.role, user?.verification]);

  const branches = useMemo(() => data?.branches ?? [], [data]);
  const managers = useMemo(() => data?.managers ?? [], [data]);
  const owners = useMemo(() => data?.owners ?? [], [data]);

  const assigned = branches.filter((branch) => branch.manager_id).length;
  const authorizedToSellCount = branches.filter(
    (branch) => branch.manager_id && branch.manager_can_sell,
  ).length;

  function managerName(branch: Branch): string {
    if (branch.manager) return displayName(branch.manager);
    const manager = managers.find((item) => item.id === branch.manager_id);
    return manager ? displayName(manager) : "Unassigned";
  }

  async function remove(branch: Branch) {
    if (!window.confirm(`Delete ${branch.name}? This cannot be undone.`)) return;
    setBusyId(branch.id);
    try {
      await deleteBranch(branch.id);
      toast({ title: "Branch deleted", variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not delete branch",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setBusyId(null);
    }
  }

  if (!user) return null;

  if (!isOwner && !isManager && !isAdmin) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Workspace" title="Branches" />
        <Alert tone="warning" title="Business access required">
          Only business owners, their branch managers, and administrators can view branches.
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isManager ? "Assigned to you" : "Branch network"}
        title={isManager ? "Your branches" : "Branches"}
        description={
          isManager
            ? "The branches where you are the assigned manager."
            : "Create branches, open any branch to invite or approve a manager, and manage selling permissions."
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {isOwner && canManage ? (
              <Button variant="outline" size="sm" onClick={() => setCreatingManager(true)}>
                <Users size={14} /> Add manager
              </Button>
            ) : null}
            {canManage ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} /> Add branch
              </Button>
            ) : null}
          </>
        }
      />

      {pendingOwner ? (
        <Alert tone="warning" title="Business approval pending">
          Your verification is {VERIFICATION_LABELS[user.verification ?? "pending"]?.toLowerCase()}.
          Creating branches and inviting managers unlocks once an admin approves your business
          documents. Check your{" "}
          <Link href="/profile" className="font-semibold underline">
            profile
          </Link>{" "}
          for details.
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="error" title="Could not load branches">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total branches"
          value={String(branches.length)}
          icon={<Building size={17} />}
        />
        <StatCard
          label="With a manager"
          value={String(assigned)}
          hint="Branches actively led"
          icon={<CheckCircle size={17} />}
          tone="emerald"
        />
        <StatCard
          label="Unassigned"
          value={String(branches.length - assigned)}
          hint="Open for invitation"
          icon={<Users size={17} />}
          tone="amber"
        />
        <StatCard
          label="Selling enabled"
          value={String(authorizedToSellCount)}
          hint="Managers authorized to sell"
          icon={<CheckCircle size={17} />}
          tone="blue"
        />
      </div>

      {loading && !data ? (
        <PageLoading label="Loading branches…" />
      ) : branches.length === 0 ? (
        <EmptyState
          icon={<Building size={22} />}
          title="No branches yet"
          description={
            canManage
              ? "Add your first branch — then open it to invite a manager or manage farm operations directly."
              : "No branch has been assigned to you yet."
          }
          action={
            canManage ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} /> Add branch
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {branches.map((branch) => {
            const owner = branch.owner ?? owners.find((item) => item.id === branch.owner_id);

            return (
              <Card key={branch.id}>
                <Link
                  href={`/branches/${branch.id}`}
                  className="block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
                  aria-label={`View ${branch.name} branch details`}
                >
                  <CardHeader>
                    <div className="min-w-0">
                      <CardTitle className="flex items-center gap-2">
                        <Building size={16} className="text-brand-700" />
                        {branch.name}
                      </CardTitle>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-stone-500">
                        <MapPin size={13} className="shrink-0" />
                        {branch.address || "No address recorded"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Badge tone={branch.manager_id ? "emerald" : "amber"} dot>
                        {branch.manager_id ? "Managed" : "Unassigned"}
                      </Badge>
                      {branch.manager_id ? (
                        <Badge tone={branch.manager_can_sell ? "blue" : "stone"}>
                          {branch.manager_can_sell ? "Can sell" : "Inventory only"}
                        </Badge>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 pb-3">
                    <div className="grid gap-3 text-sm sm:grid-cols-2">
                      <div className="rounded-xl bg-stone-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                          Branch manager
                        </p>
                        <p className="mt-1 font-medium text-stone-800">{managerName(branch)}</p>
                      </div>
                      <div className="rounded-xl bg-stone-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                          Owner
                        </p>
                        <p className="mt-1 font-medium text-stone-800">
                          {owner ? displayName(owner) : `#${branch.owner_id}`}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                      {canManage && !branch.manager_id
                        ? "Open branch to invite or assign manager"
                        : "View branch workspace"}{" "}
                      <ArrowRight size={13} />
                    </span>
                  </CardContent>
                </Link>

                <CardContent className="space-y-3 pt-0">
                  <p className="text-[11px] text-stone-400">
                    Branch #{branch.id}
                    {branch.created_at ? ` · Added ${dateLabel(branch.created_at)}` : ""}
                  </p>
                  {canManage ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditing(branch)}>
                        <Pencil size={14} /> Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busyId === branch.id}
                        onClick={() => remove(branch)}
                        className="text-red-600 hover:bg-red-50"
                      >
                        <Trash size={14} /> Delete
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ManagerFormModal
        open={creatingManager}
        onClose={() => setCreatingManager(false)}
        onSaved={() => {
          setCreatingManager(false);
          refetch();
        }}
      />

      <BranchFormModal
        open={creating || Boolean(editing)}
        branch={editing}
        managers={managers}
        owners={owners}
        isAdmin={isAdmin}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={() => {
          setCreating(false);
          setEditing(null);
          refetch();
        }}
      />
    </div>
  );
}

function ManagerFormModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    first_name: "",
    middle_name: "",
    last_name: "",
    email: "",
    phone: "",
    password: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm({ first_name: "", middle_name: "", last_name: "", email: "", phone: "", password: "" });
    setError(null);
  }, [open]);

  function set(field: keyof typeof form) {
    return (event: React.ChangeEvent<HTMLInputElement>) =>
      setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  async function handleSave() {
    if (!form.first_name.trim() || !form.last_name.trim() || !form.email.trim()) {
      setError("First name, last name, and email are required.");
      return;
    }
    if (form.password.length < 6) {
      setError("Set a temporary password of at least 6 characters.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createBranchManager({
        first_name: form.first_name.trim(),
        middle_name: form.middle_name.trim() || null,
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        password: form.password,
      });
      toast({
        title: "Manager account created",
        description: "You can now assign this manager to a branch.",
        variant: "success",
      });
      onSaved();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a manager account"
      description="Create a Manager login, then assign the Manager to a branch. Selling requires separate platform approval."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            <Plus size={15} /> Create account
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" required>
            <Input value={form.first_name} onChange={set("first_name")} />
          </Field>
          <Field label="Last name" required>
            <Input value={form.last_name} onChange={set("last_name")} />
          </Field>
        </div>
        <Field label="Middle name" hint="Optional">
          <Input value={form.middle_name} onChange={set("middle_name")} />
        </Field>
        <Field label="Email" required>
          <Input type="email" value={form.email} onChange={set("email")} placeholder="manager@example.com" />
        </Field>
        <Field label="Mobile number" hint="Optional. The manager can add it when they first sign in.">
          <Input value={form.phone} onChange={set("phone")} placeholder="09XXXXXXXXX" />
        </Field>
        <Field label="Temporary password" required hint="Share it with the manager so they can sign in.">
          <Input type="text" value={form.password} onChange={set("password")} autoComplete="off" />
        </Field>
      </div>
    </Modal>
  );
}

function BranchFormModal({
  open,
  branch,
  managers,
  owners,
  isAdmin,
  onClose,
  onSaved,
}: {
  open: boolean;
  branch: Branch | null;
  managers: User[];
  owners: User[];
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [managerId, setManagerId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(branch?.name ?? "");
    setAddress(branch?.address ?? "");
    setManagerId(branch?.manager_id ? String(branch.manager_id) : "");
    setOwnerId(branch ? String(branch.owner_id) : owners[0] ? String(owners[0].id) : "");
    setError(null);
  }, [open, branch, owners]);

  async function handleSave() {
    if (!name.trim()) {
      setError("Branch name is required.");
      return;
    }
    if (isAdmin && !ownerId) {
      setError("Choose the business owner who owns this branch.");
      return;
    }

    setSaving(true);
    setError(null);
    const payload = {
      name: name.trim(),
      address: address.trim() || null,
      manager_id: managerId ? Number(managerId) : null,
      ...(isAdmin ? { owner_id: Number(ownerId) } : {}),
    };

    try {
      if (branch) {
        await updateBranch(branch.id, payload);
        toast({ title: "Branch updated", variant: "success" });
      } else {
        await createBranch(payload);
        toast({
          title: "Branch created",
          description: "Open the branch to invite a manager or start a cycle.",
          variant: "success",
        });
      }
      onSaved();
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={branch ? `Edit ${branch.name}` : "Add a branch"}
      description={branch ? "Update the branch name and address." : "Add a site to your branch network."}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {branch ? <Pencil size={15} /> : <Plus size={15} />}
            {branch ? "Save changes" : "Create branch"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field label="Branch name" required>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g., La Paz Crop Branch"
          />
        </Field>
        <Field label="Address" hint="Optional">
          <Input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="Municipality, Province"
          />
        </Field>
        {isAdmin ? (
          <Field label="Business owner" required>
            <Select value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
              <option value="">Choose an owner</option>
              {owners.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {displayName(owner)} · {owner.email}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Branch manager" hint="One manager per branch; leave unassigned if needed.">
          <Select value={managerId} onChange={(event) => setManagerId(event.target.value)}>
            <option value="">Unassigned</option>
            {managers.length === 0 && !isAdmin ? (
              <option value="" disabled>
                No managers yet — use “Add manager” first
              </option>
            ) : null}
            {managers.map((manager) => (
              <option key={manager.id} value={manager.id}>
                {displayName(manager)} · {manager.email}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}