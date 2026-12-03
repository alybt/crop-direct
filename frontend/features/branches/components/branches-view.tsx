"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  createBranch,
  deleteBranch,
  listBranches,
  listUsers,
  updateBranch,
} from "@/shared/api/resources";
import {
  regenerateBranchInvite,
  reviewBranchManager,
  type BranchWithPending,
} from "@/shared/api/auth";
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
  X,
} from "@/shared/ui/icons";

interface BranchData {
  branches: BranchWithPending[];
  managers: User[];
  owners: User[];
}

export function BranchesView() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [editing, setEditing] = useState<Branch | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [regenId, setRegenId] = useState<number | null>(null);
  const [reviewingManagerId, setReviewingManagerId] = useState<number | null>(null);
  const [rejectingManager, setRejectingManager] = useState<{
    branch: BranchWithPending;
    manager: User;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  const isAdmin = user?.role === "admin";
  const isOwner = user?.role === "business_owner";
  const isManager = user?.role === "manager";
  const isApprovedOwner =
    isOwner && (user?.verification === "approved" || user?.verification === "verified");
  const canManage = isAdmin || isApprovedOwner;
  const pendingOwner = isOwner && !isApprovedOwner;

  const { data, loading, error, refetch } = useAsync<BranchData>(async () => {
    if (!user || pendingOwner) return { branches: [], managers: [], owners: [] };
    const [branches, managers, owners] = await Promise.all([
      listBranches() as Promise<BranchWithPending[]>,
      canManage ? listUsers({ role: "manager" }) : Promise.resolve([]),
      isAdmin ? listUsers({ role: "business_owner" }) : Promise.resolve([]),
    ]);
    return { branches, managers, owners };
  }, [user?.id, user?.role, user?.verification, pendingOwner, canManage, isAdmin]);

  const branches = useMemo(() => data?.branches ?? [], [data]);
  const managers = useMemo(
    () =>
      (data?.managers ?? []).filter(
        (m) => m.verification === "approved" || m.verification === "verified",
      ),
    [data],
  );
  const owners = useMemo(() => data?.owners ?? [], [data]);

  const assigned = branches.filter((branch) => branch.manager_id).length;
  const pendingManagerCount = branches.reduce(
    (sum, branch) => sum + (branch.pending_managers?.length ?? 0),
    0,
  );

  function managerName(branch: Branch): string {
    if (branch.manager) return displayName(branch.manager);
    const manager = managers.find((item) => item.id === branch.manager_id);
    return manager ? displayName(manager) : "Unassigned";
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast({
        title: "Invitation code copied",
        description: `Share ${code} with your branch manager so they can sign up.`,
        variant: "success",
      });
    } catch {
      toast({ title: "Invitation code", description: code, variant: "info" });
    }
  }

  async function handleRegenerateInvite(branch: BranchWithPending) {
    setRegenId(branch.id);
    try {
      const updated = await regenerateBranchInvite(branch.id);
      toast({
        title: "New invitation code ready",
        description: updated.invitation_code ?? "Code refreshed.",
        variant: "success",
      });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not refresh invitation code",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setRegenId(null);
    }
  }

  async function handleApproveManager(branch: BranchWithPending, manager: User) {
    setReviewingManagerId(manager.id);
    try {
      await reviewBranchManager(branch.id, manager.id, { status: "approved" });
      toast({
        title: "Manager approved",
        description: `${displayName(manager)} is now assigned to ${branch.name}.`,
        variant: "success",
      });
      refetch();
    } catch (reason: unknown) {
      toast({
        title: "Could not approve manager",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setReviewingManagerId(null);
    }
  }

  async function handleConfirmRejectManager() {
    if (!rejectingManager) return;
    const reason = rejectReason.trim();
    if (!reason) {
      setRejectError("Enter a brief reason for rejecting this manager request.");
      return;
    }

    setReviewingManagerId(rejectingManager.manager.id);
    setRejectError(null);
    try {
      await reviewBranchManager(rejectingManager.branch.id, rejectingManager.manager.id, {
        status: "rejected",
        reason,
      });
      toast({ title: "Manager request rejected", variant: "info" });
      setRejectingManager(null);
      setRejectReason("");
      refetch();
    } catch (err: unknown) {
      setRejectError(getErrorMessage(err));
    } finally {
      setReviewingManagerId(null);
    }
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
            : "Create branches, share invitation codes with managers, and approve incoming manager requests."
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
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
          label="Pending managers"
          value={String(pendingManagerCount)}
          hint="Waiting for your approval"
          icon={<Users size={17} />}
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
              ? "Add your first branch — CropDirect will automatically create an invitation code for its manager."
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
            const pendingManagers = branch.pending_managers ?? [];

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
                    <Badge tone={branch.manager_id ? "emerald" : "amber"} dot>
                      {branch.manager_id ? "Managed" : "Unassigned"}
                    </Badge>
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
                      View branch details <ArrowRight size={13} />
                    </span>
                  </CardContent>
                </Link>

                <CardContent className="space-y-4">
                  {/* Manager Invitation Code (only when branch has no manager yet) */}
                  {canManage && !branch.manager_id ? (
                    <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-brand-800">
                            Manager invitation code
                          </p>
                          <p className="mt-1 font-mono text-base font-bold tracking-wider text-stone-900">
                            {branch.invitation_code || "No active code"}
                          </p>
                          {branch.invitation_expires_at ? (
                            <p className="text-[11px] text-stone-500">
                              Valid until {dateLabel(branch.invitation_expires_at)}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {branch.invitation_code ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => copyCode(branch.invitation_code as string)}
                            >
                              Copy code
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={regenId === branch.id}
                            onClick={() => handleRegenerateInvite(branch)}
                          >
                            <RefreshCw size={13} /> New code
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Pending Manager Requests */}
                  {canManage && pendingManagers.length > 0 ? (
                    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                      <p className="text-xs font-semibold text-amber-950">
                        Pending manager requests ({pendingManagers.length})
                      </p>
                      <ul className="space-y-2">
                        {pendingManagers.map((candidate) => (
                          <li
                            key={candidate.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2.5 text-xs shadow-sm"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-stone-900">
                                {displayName(candidate)}
                              </p>
                              <p className="truncate text-[11px] text-stone-500">
                                {candidate.email}
                                {candidate.phone ? ` · ${candidate.phone}` : ""}
                              </p>
                            </div>
                            <div className="flex gap-1.5">
                              <Button
                                size="sm"
                                loading={reviewingManagerId === candidate.id}
                                disabled={Boolean(branch.manager_id)}
                                onClick={() => handleApproveManager(branch, candidate)}
                              >
                                <CheckCircle size={13} /> Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={reviewingManagerId === candidate.id}
                                onClick={() => {
                                  setRejectingManager({ branch, manager: candidate });
                                  setRejectReason("");
                                  setRejectError(null);
                                }}
                                className="text-red-600 hover:bg-red-50"
                              >
                                <X size={13} /> Reject
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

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

      <Modal
        open={Boolean(rejectingManager)}
        onClose={() => {
          setRejectingManager(null);
          setRejectReason("");
          setRejectError(null);
        }}
        title={`Reject ${rejectingManager ? displayName(rejectingManager.manager) : "manager"}`}
        description="Provide a short reason for declining this manager request."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setRejectingManager(null);
                setRejectReason("");
                setRejectError(null);
              }}
              disabled={reviewingManagerId !== null}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmRejectManager}
              loading={reviewingManagerId !== null}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              Confirm rejection
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {rejectError ? <Alert tone="error">{rejectError}</Alert> : null}
          <Field label="Reason" required>
            <Input
              required
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="e.g., Incorrect branch or unverified details."
            />
          </Field>
        </div>
      </Modal>
    </div>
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
          description: managerId
            ? "Manager assigned to the new branch."
            : "An invitation code was generated for your branch manager.",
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
      description={
        branch
          ? "Update the branch details or its assigned manager."
          : "Add a site to your branch network. Leave manager unassigned to generate an invitation code."
      }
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
        <Field
          label="Branch manager"
          hint="One manager per branch. Leave unassigned to invite a new manager with a code."
        >
          <Select value={managerId} onChange={(event) => setManagerId(event.target.value)}>
            <option value="">Unassigned (generate invitation code)</option>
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
