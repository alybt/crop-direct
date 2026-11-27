"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { useToday } from "@/shared/hooks/use-today";
import {
  createUser,
  deleteUser,
  listDocuments,
  listUsers,
  updateUser,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import {
  businessProfileFromUser,
  businessProfilePayload,
  hasBusinessProfile,
  isBusinessProfileComplete,
} from "@/shared/lib/business-profile";
import type { BusinessProfileFields, DocumentRecord, Role, User } from "@/shared/types";
import { ROLE_LABELS, ROLE_TONES, SELLER_STATUS_LABELS, VERIFICATION_LABELS, VERIFICATION_TONES } from "@/shared/constants";
import { dateLabel, displayName, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { BusinessFields, type BusinessFieldKey } from "@/shared/ui/business-fields";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  Building,
  CheckCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash,
  Users,
} from "@/shared/ui/icons";

type RoleTab = "all" | Role;

interface UsersData {
  users: User[];
  documents: DocumentRecord[];
}

export function UsersView() {
  const { user, isAdmin, isStaff } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<RoleTab>("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<User | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, loading, error, refetch } = useAsync<UsersData>(async () => {
    if (!user || !isStaff) return { users: [], documents: [] };
    const [users, documents] = await Promise.all([listUsers(), listDocuments()]);
    return { users, documents };
  }, [user?.id, user?.role, isStaff]);

  const users = useMemo(() => data?.users ?? [], [data]);
  const documents = useMemo(() => data?.documents ?? [], [data]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...users]
      .filter((item) => tab === "all" || (item.assigned_roles ?? [item.role]).includes(tab))
      .filter((item) => {
        if (!query) return true;
        return (
          displayName(item).toLowerCase().includes(query) ||
          (item.company_name ?? "").toLowerCase().includes(query) ||
          item.email.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => a.id - b.id);
  }, [users, tab, search]);

  const counts = {
    manager: users.filter((item) => (item.assigned_roles ?? [item.role]).includes("manager")).length,
    buyer: users.filter((item) => (item.assigned_roles ?? [item.role]).includes("buyer")).length,
    business_owner: users.filter((item) => item.role === "business_owner").length,
    admin: users.filter((item) => item.role === "admin").length,
    assistant: users.filter((item) => item.role === "assistant").length,
  };

  const isProtected = (item: User) => item.role === "admin" || item.role === "assistant";
  const canEditUser = (item: User) => isAdmin || !isProtected(item);
  const canVerifyUser = (item: User) => isStaff && !isProtected(item);

  async function quickVerify(item: User) {
    setBusyId(item.id);
    try {
      await updateUser(item.id, { verification: "verified" });
      toast({ title: `${displayName(item)} verified`, variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({ title: "Could not verify user", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: User) {
    if (item.id === user?.id) {
      toast({ title: "You cannot delete your own account", variant: "error" });
      return;
    }
    if (!window.confirm(`Delete ${displayName(item)}? Related records may block this action.`)) return;
    setBusyId(item.id);
    try {
      await deleteUser(item.id);
      toast({ title: "User deleted", variant: "success" });
      refetch();
    } catch (reason: unknown) {
      toast({ title: "Could not delete user", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  if (!user) return null;

  if (!isStaff) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Administration" title="User management" />
        <Alert tone="warning" title="Staff access required">
          Only administrators and assistants can work with accounts.
        </Alert>
      </div>
    );
  }

  if (loading && !data) {
    return <PageLoading label="Loading accounts…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Accounts & roles"
        title="User management"
        description={
          isAdmin
            ? "Search accounts, update roles, verify trusted users, and remove duplicates."
            : "View accounts and care for ordinary users. Staff accounts and roles are admin-only."
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            {isAdmin ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} /> Add user
              </Button>
            ) : null}
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load users">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatCard label="Total accounts" value={String(users.length)} icon={<Users size={17} />} />
        <StatCard
          label="Managers / sellers"
          value={String(counts.manager)}
          hint="Production and listing accounts"
          icon={<ShieldCheck size={17} />}
          tone="mango"
        />
        <StatCard
          label="Buyers / bidders"
          value={String(counts.buyer)}
          hint="Marketplace demand"
          icon={<Users size={17} />}
          tone="blue"
        />
        <StatCard
          label="Business owners"
          value={String(counts.business_owner)}
          hint="Branch networks"
          icon={<Building size={17} />}
          tone="emerald"
        />
        <StatCard
          label="Administrators"
          value={String(counts.admin)}
          hint="Full access"
          icon={<CheckCircle size={17} />}
          tone="violet"
        />
        <StatCard
          label="Assistants"
          value={String(counts.assistant)}
          hint="Delegated staff"
          icon={<ShieldCheck size={17} />}
          tone="blue"
        />
      </div>

      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              value={tab}
              onChange={(value) => setTab(value as RoleTab)}
              items={[
                { value: "all", label: "All", count: users.length },
                { value: "manager", label: "Managers", count: counts.manager },
                { value: "buyer", label: "Buyers", count: counts.buyer },
                { value: "business_owner", label: "Owners", count: counts.business_owner },
                { value: "admin", label: "Admins", count: counts.admin },
                { value: "assistant", label: "Assistants", count: counts.assistant },
              ]}
            />
            <div className="relative w-full sm:max-w-xs">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, company, or email"
                className="pl-9"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title="No matching accounts"
              description="Try a different search term or role filter."
            />
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>User</TH>
                  <TH>Role</TH>
                  <TH>Verification</TH>
                  <TH>Documents</TH>
                  <TH>Last verified</TH>
                  <TH className="text-right">Actions</TH>
                </TR>
              </THead>
              <TBody>
                {filtered.map((item) => {
                  const userDocuments = documents.filter((document) => document.user_id === item.id);
                  return (
                    <TR key={item.id}>
                      <TD>
                        <p className="font-semibold text-stone-900">{displayName(item)}</p>
                        <p className="text-[11px] text-stone-400">
                          {item.company_name ? `${item.company_name} · ` : ""}
                          {item.email}
                        </p>
                      </TD>
                      <TD>
                        <div className="flex flex-wrap gap-1">
                          {(item.assigned_roles ?? [item.role]).map((role) => (
                            <Badge key={role} tone={ROLE_TONES[role]}>
                              {ROLE_LABELS[role]}
                            </Badge>
                          ))}
                        </div>
                        {item.seller_status && item.role !== "admin" ? (
                          <p className="mt-1 text-xs text-stone-500">Seller · {SELLER_STATUS_LABELS[item.seller_status]}</p>
                        ) : null}
                      </TD>
                      <TD>
                        <Badge tone={VERIFICATION_TONES[item.verification ?? "unverified"] ?? "stone"} dot>
                          {VERIFICATION_LABELS[item.verification ?? "unverified"] ?? "Not submitted"}
                        </Badge>
                      </TD>
                      <TD>{userDocuments.length}</TD>
                      <TD>{dateLabel(userDocuments.find((document) => document.verified_at)?.verified_at)}</TD>
                      <TD>
                        <div className="flex items-center justify-end gap-1">
                          {item.verification !== "verified" && canVerifyUser(item) ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={busyId === item.id}
                              onClick={() => quickVerify(item)}
                              className="text-emerald-700 hover:bg-emerald-50"
                              aria-label="Verify user"
                            >
                              <CheckCircle size={14} />
                            </Button>
                          ) : null}
                          {canEditUser(item) ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditing(item)}
                              aria-label="Edit user"
                            >
                              <Pencil size={14} />
                            </Button>
                          ) : null}
                          {isAdmin ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={busyId === item.id}
                              onClick={() => remove(item)}
                              className="text-red-600 hover:bg-red-50"
                              aria-label="Delete user"
                            >
                              <Trash size={14} />
                            </Button>
                          ) : null}
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      <UserFormModal
        open={creating || Boolean(editing)}
        user={editing}
        canEditRole={isAdmin}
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

function UserFormModal({
  open,
  user,
  canEditRole,
  onClose,
  onSaved,
}: {
  open: boolean;
  user: User | null;
  canEditRole: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const today = useToday();
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("buyer");
  const [verification, setVerification] = useState("unverified");
  const [password, setPassword] = useState("");
  const [business, setBusiness] = useState<BusinessProfileFields>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsBusinessDetails = role === "manager" || role === "business_owner";

  function updateBusiness(key: BusinessFieldKey, value: string) {
    setBusiness((current) => ({ ...current, [key]: value }));
  }

  // Reset the form whenever a different user is opened.
  useEffect(() => {
    if (!open) return;
    setFirstName(user?.first_name ?? "");
    setMiddleName(user?.middle_name ?? "");
    setLastName(user?.last_name ?? "");
    setBirthdate(user?.birthdate?.slice(0, 10) ?? "");
    setEmail(user?.email ?? "");
    setRole(user?.primary_role ?? user?.role ?? "buyer");
    setVerification(user?.verification ?? "unverified");
    setBusiness(businessProfileFromUser(user ?? {}));
    setPassword("");
    setError(null);
  }, [open, user]);

  async function handleSave() {
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setError("First name, last name, and email are required.");
      return;
    }
    if (!user && password.length < 6) {
      setError("Set a password with at least 6 characters.");
      return;
    }
    if (needsBusinessDetails && !isBusinessProfileComplete(business)) {
      setError("Complete all company/farm group and address fields for this role.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (user) {
        await updateUser(user.id, {
          first_name: firstName.trim(),
          middle_name: middleName.trim() || null,
          last_name: lastName.trim(),
          birthdate: birthdate || null,
          email: email.trim(),
          ...(canEditRole ? { role } : {}),
          verification,
          ...(hasBusinessProfile(business) || !needsBusinessDetails
            ? businessProfilePayload(business)
            : {}),
          ...(password ? { password } : {}),
        });
        toast({ title: "User updated", variant: "success" });
      } else {
        await createUser({
          first_name: firstName.trim(),
          middle_name: middleName.trim() || null,
          last_name: lastName.trim(),
          birthdate: birthdate || null,
          email: email.trim(),
          password,
          role,
          verification,
          ...businessProfilePayload(business),
        });
        toast({ title: "User created", variant: "success" });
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
      title={user ? `Edit ${displayName(user)}` : "Add a user"}
      description={
        user
          ? canEditRole
            ? "Update account details, role, or verification."
            : "Update ordinary account details and verification. Roles are admin-only."
          : "Create a new marketplace account."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving}>
            {user ? <Pencil size={15} /> : <Plus size={15} />}
            {user ? "Save changes" : "Create user"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="First name" required>
            <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
          </Field>
          <Field label="Middle name">
            <Input value={middleName} onChange={(event) => setMiddleName(event.target.value)} />
          </Field>
          <Field label="Last name" required>
            <Input value={lastName} onChange={(event) => setLastName(event.target.value)} />
          </Field>
        </div>
        <Field label="Birthdate">
          <Input
            type="date"
            value={birthdate}
            max={today || undefined}
            onChange={(event) => setBirthdate(event.target.value)}
          />
        </Field>
        <Field label="Email" required>
          <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role" required>
            {canEditRole ? (
              <Select value={role} onChange={(event) => setRole(event.target.value as Role)}>
                {!user || (user.primary_role ?? user.role) === "manager" ? <option value="manager">{ROLE_LABELS.manager}</option> : null}
                <option value="buyer">{ROLE_LABELS.buyer}</option>
                <option value="business_owner">{ROLE_LABELS.business_owner}</option>
                <option value="assistant">{ROLE_LABELS.assistant}</option>
                <option value="admin">{ROLE_LABELS.admin}</option>
              </Select>
            ) : (
              <Input value={ROLE_LABELS[role]} disabled />
            )}
          </Field>
          <Field label="Verification">
            <Select value={verification} onChange={(event) => setVerification(event.target.value)}>
              {Object.entries(VERIFICATION_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="border-t border-stone-200 pt-4">
          <BusinessFields
            values={business}
            onChange={updateBusiness}
            required={needsBusinessDetails}
          />
        </div>
        {canEditRole || !user ? (
          <Field
            label={user ? "New password (optional)" : "Password"}
            required={!user}
            hint={user ? "Leave blank to keep the current password." : "At least 6 characters."}
          >
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
            />
          </Field>
        ) : null}
        {user ? (
          <Alert tone="info" title={`Account #${user.id}`}>
            {titleCase(user.role)} · {user.email}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
