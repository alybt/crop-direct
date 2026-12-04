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
  listFarmBusinesses,
  listUsers,
  updateDocument,
  updateUser,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import {
  businessProfileFromFarmBusiness,
  businessProfilePayload,
  hasBusinessProfile,
  isBusinessProfileComplete,
} from "@/shared/lib/business-profile";
import {
  personalAddressFromUser,
  personalAddressPayload,
} from "@/shared/lib/personal-address";
import type {
  BusinessProfileFields,
  DocumentRecord,
  FarmBusiness,
  PersonalAddressFields,
  Role,
  User,
} from "@/shared/types";
import {
  DOCUMENT_TYPES,
  ROLE_LABELS,
  ROLE_TONES,
  SELLER_STATUS_LABELS,
  VERIFICATION_LABELS,
} from "@/shared/constants";
import { dateLabel, displayName, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { BusinessFields, type BusinessFieldKey } from "@/shared/ui/business-fields";
import { PersonalAddressInputs, type PersonalAddressKey } from "@/shared/ui/personal-address-fields";
import { Field, Input, Select } from "@/shared/ui/input";
import { PersonalNameFields } from "@/shared/ui/personal-name-fields";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { DocumentPhoto } from "@/shared/ui/document-photo";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  Building,
  CheckCircle,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash,
  Users,
  X,
} from "@/shared/ui/icons";

type StatusTab = "all" | "pending" | "rejected" | "approved";
type ReviewStatus = Exclude<StatusTab, "all">;
const ROLE_FILTERS: Role[] = ["manager", "buyer", "business_owner", "admin", "assistant"];

function getReviewStatus(item: User, userDocuments: DocumentRecord[]): ReviewStatus {
  if (userDocuments.some((document) => !document.status || document.status === "pending")) {
    return "pending";
  }
  if (item.verification === "rejected") return "rejected";
  if (item.verification === "verified") return "approved";
  if (userDocuments.some((document) => document.status === "rejected")) return "rejected";
  if (userDocuments.length > 0 && userDocuments.every((document) => document.status === "approved")) {
    return "approved";
  }
  return "pending";
}

interface UsersData {
  users: User[];
  documents: DocumentRecord[];
  businesses: FarmBusiness[];
}

export function UsersView() {
  const { user, isAdmin, isStaff } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<StatusTab>("all");
  const [roleFilter, setRoleFilter] = useState<Role | "all">("all");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<User | null>(null);
  const [reviewing, setReviewing] = useState<User | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, loading, error, refetch } = useAsync<UsersData>(async () => {
    if (!user || !isStaff) return { users: [], documents: [], businesses: [] };
    const [users, documents, businesses] = await Promise.all([
      listUsers(),
      listDocuments(),
      listFarmBusinesses(),
    ]);
    return { users, documents, businesses };
  }, [user?.id, user?.role, isStaff]);

  const users = useMemo(() => data?.users ?? [], [data]);
  const documents = useMemo(() => data?.documents ?? [], [data]);
  const businesses = useMemo(() => data?.businesses ?? [], [data]);

  const visibleDocuments = useMemo(
    () =>
      user?.role === "assistant"
        ? documents.filter((document) => {
            const ownerRole =
              document.user?.role ?? users.find((item) => item.id === document.user_id)?.role;
            return ownerRole !== "admin" && ownerRole !== "assistant";
          })
        : documents,
    [documents, users, user?.role],
  );

  const documentsByUser = useMemo(() => {
    const result = new Map<number, DocumentRecord[]>();
    for (const document of visibleDocuments) {
      const current = result.get(document.user_id) ?? [];
      current.push(document);
      result.set(document.user_id, current);
    }
    return result;
  }, [visibleDocuments]);

  const reviewStatuses = useMemo(
    () => {
      const result = new Map<number, ReviewStatus>();
      for (const item of users) {
        result.set(item.id, getReviewStatus(item, documentsByUser.get(item.id) ?? []));
      }
      return result;
    },
    [users, documentsByUser],
  );

  const statusCounts = {
    pending: users.filter((item) => reviewStatuses.get(item.id) === "pending").length,
    rejected: users.filter((item) => reviewStatuses.get(item.id) === "rejected").length,
    approved: users.filter((item) => reviewStatuses.get(item.id) === "approved").length,
  };
  const companies = useMemo(
    () =>
      [...new Set(users.map((item) => item.company?.business_name?.trim()).filter((name): name is string => Boolean(name)))]
        .sort((a, b) => a.localeCompare(b)),
    [users],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...users]
      .filter((item) => tab === "all" || reviewStatuses.get(item.id) === tab)
      .filter((item) => roleFilter === "all" || (item.assigned_roles ?? [item.role]).includes(roleFilter))
      .filter((item) => companyFilter === "all" || item.company?.business_name?.trim() === companyFilter)
      .filter((item) => {
        if (!query) return true;
        return (
          displayName(item).toLowerCase().includes(query) ||
          (item.company?.business_name ?? "").toLowerCase().includes(query) ||
          item.email.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => a.id - b.id);
  }, [users, reviewStatuses, tab, roleFilter, companyFilter, search]);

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

  async function setDocumentStatus(
    document: DocumentRecord,
    status: "approved" | "rejected" | "pending",
  ) {
    setBusyId(document.id);
    try {
      await updateDocument(document.id, {
        status,
        verified_at: status === "approved" ? new Date().toISOString() : null,
      });
      await updateUser(document.user_id, {
        verification:
          status === "approved" ? "verified" : status === "rejected" ? "rejected" : "pending",
      });
      toast({
        title:
          status === "approved"
            ? "Document approved"
            : status === "rejected"
              ? "Document rejected"
              : "Document reset to pending",
        variant: status === "rejected" ? "error" : "success",
      });
      refetch();
    } catch (reason: unknown) {
      toast({ title: "Could not update document", description: getErrorMessage(reason), variant: "error" });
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
        title="User Management"
        description={
          isAdmin
            ? "Manage user accounts and review submitted verification documents."
            : "View accounts and review ordinary users. Staff accounts and roles are admin-only."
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
        <Alert tone="error" title="Could not load users and verification documents">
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
          <Tabs
            value={tab}
            onChange={(value) => setTab(value as StatusTab)}
            items={[
              { value: "all", label: "All", count: users.length },
              { value: "pending", label: "Pending", count: statusCounts.pending },
              { value: "rejected", label: "Rejected", count: statusCounts.rejected },
              { value: "approved", label: "Approved", count: statusCounts.approved },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Role">
              <Select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as Role | "all")}>
                <option value="all">All roles</option>
                {ROLE_FILTERS.map((role) => (
                  <option key={role} value={role}>{ROLE_LABELS[role]}</option>
                ))}
              </Select>
            </Field>
            <Field label="Company">
              <Select value={companyFilter} onChange={(event) => setCompanyFilter(event.target.value)}>
                <option value="all">All companies</option>
                {companies.map((company) => (
                  <option key={company} value={company}>{company}</option>
                ))}
              </Select>
            </Field>
            <div className="relative sm:col-span-2 sm:self-end">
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
              description="Try another status, role, company, or search term."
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
                  const userDocuments = documentsByUser.get(item.id) ?? [];
                  const reviewStatus = reviewStatuses.get(item.id) ?? "pending";
                  return (
                    <TR key={item.id}>
                      <TD>
                        <p className="font-semibold text-stone-900">{displayName(item)}</p>
                        <p className="text-[11px] text-stone-400">
                          {item.company?.business_name ? `${item.company.business_name} · ` : ""}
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
                        <Badge
                          tone={
                            reviewStatus === "approved"
                              ? "emerald"
                              : reviewStatus === "rejected"
                                ? "red"
                                : "amber"
                          }
                          dot
                        >
                          {titleCase(reviewStatus)}
                        </Badge>
                      </TD>
                      <TD>
                        <div className="flex items-center gap-2">
                          <span>{userDocuments.length}</span>
                          {userDocuments.length > 0 ? (
                            <Button variant="outline" size="sm" onClick={() => setReviewing(item)}>
                              Review
                            </Button>
                          ) : null}
                        </div>
                      </TD>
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

      <DocumentReviewModal
        user={reviewing}
        documents={reviewing ? documentsByUser.get(reviewing.id) ?? [] : []}
        busyId={busyId}
        onClose={() => setReviewing(null)}
        onStatus={setDocumentStatus}
      />

      <Alert tone="info" title="Document types">
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <Users size={13} /> Accepted types: {DOCUMENT_TYPES.join(" · ")}.
        </span>
      </Alert>

      <UserFormModal
        open={creating || Boolean(editing)}
        user={editing}
        businesses={businesses}
        documents={editing ? documentsByUser.get(editing.id) ?? [] : []}
        canEditRole={isAdmin}
        canManageCompany={isAdmin}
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

function DocumentReviewModal({
  user,
  documents,
  busyId,
  onClose,
  onStatus,
}: {
  user: User | null;
  documents: DocumentRecord[];
  busyId: number | null;
  onClose: () => void;
  onStatus: (document: DocumentRecord, status: "approved" | "rejected" | "pending") => void;
}) {
  return (
    <Modal
      open={Boolean(user)}
      onClose={onClose}
      title={user ? `Verification documents for ${displayName(user)}` : "Verification documents"}
      description="Review each submitted document and update its status."
      size="lg"
    >
      {documents.length === 0 ? (
        <EmptyState
          icon={<FileText size={22} />}
          title="No documents submitted"
          description="This account has no documents available for review."
        />
      ) : (
        <div className="space-y-3">
          {documents.map((document) => {
            const status = document.status ?? "pending";
            return (
              <Card key={document.id}>
                <CardHeader>
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2">
                      <FileText size={16} className="text-brand-700" />
                      {document.document_type}
                    </CardTitle>
                    <p className="mt-1 text-xs text-stone-500">
                      Document #{document.id}
                      {document.verified_at ? ` · Verified ${dateLabel(document.verified_at)}` : ""}
                    </p>
                  </div>
                  <Badge
                    tone={status === "approved" ? "emerald" : status === "rejected" ? "red" : "amber"}
                    dot
                  >
                    {titleCase(status)}
                  </Badge>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  <DocumentPhoto document={document} className="h-36 w-full sm:w-56" />
                  <Button
                    size="sm"
                    loading={busyId === document.id}
                    onClick={() => onStatus(document, "approved")}
                    disabled={status === "approved"}
                  >
                    <CheckCircle size={14} /> Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyId === document.id}
                    onClick={() => onStatus(document, "rejected")}
                    disabled={status === "rejected"}
                    className="text-red-600 hover:bg-red-50"
                  >
                    <X size={14} /> Reject
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busyId === document.id}
                    onClick={() => onStatus(document, "pending")}
                    disabled={status === "pending"}
                  >
                    Reset to pending
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

function UserFormModal({
  open,
  user,
  businesses,
  documents,
  canEditRole,
  canManageCompany,
  onClose,
  onSaved,
}: {
  open: boolean;
  user: User | null;
  businesses: FarmBusiness[];
  documents: DocumentRecord[];
  canEditRole: boolean;
  canManageCompany: boolean;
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
  const [companySelection, setCompanySelection] = useState("create");
  const [personalAddress, setPersonalAddress] = useState<PersonalAddressFields>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsBusinessDetails = role === "manager" || role === "business_owner";
  const businessesWithOwners = businesses.filter((business) => business.owner_user_id !== null);
  const selectedBusiness = businessesWithOwners.find(
    (business) => String(business.id) === companySelection,
  );

  function updateBusiness(key: BusinessFieldKey, value: string) {
    setBusiness((current) => ({ ...current, [key]: value }));
  }

  function updatePersonalAddress(key: PersonalAddressKey, value: string) {
    setPersonalAddress((current) => ({ ...current, [key]: value }));
  }

  function copyPersonalAddressToBusiness() {
    setBusiness((current) => ({
      ...current,
      street: personalAddress.personal_street ?? "",
      barangay: personalAddress.personal_barangay ?? "",
      city_municipality: personalAddress.personal_city_municipality ?? "",
      province: personalAddress.personal_province ?? "",
      region: personalAddress.personal_region ?? "",
      postal_code: personalAddress.personal_postal_code ?? "",
    }));
  }

  function selectCompany(value: string) {
    setCompanySelection(value);
    const selected = businesses.find((item) => String(item.id) === value);
    setBusiness(value === "create" ? {} : businessProfileFromFarmBusiness(selected));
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
    setCompanySelection(
      user?.company_id
        ? String(user.company_id)
        : user
          ? canManageCompany
            ? "none"
            : "create"
          : "create",
    );
    setBusiness(businessProfileFromFarmBusiness(user?.company));
    setPersonalAddress(personalAddressFromUser(user ?? {}));
    setPassword("");
    setError(null);
  }, [open, user, canManageCompany]);

  async function handleSave() {
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setError("First name, last name, and email are required.");
      return;
    }
    if (!user && password.length < 6) {
      setError("Set a password with at least 6 characters.");
      return;
    }
    const shouldSubmitBusinessProfile = user
      ? companySelection !== "none"
      : role === "business_owner" || (role === "buyer" && hasBusinessProfile(business));
    if (!user && role === "manager" && !selectedBusiness) {
      setError("Select an existing business with a business owner for this manager.");
      return;
    }
    if (
      (user && needsBusinessDetails && !shouldSubmitBusinessProfile) ||
      ((!user && role === "business_owner") && !isBusinessProfileComplete(business)) ||
      (user && needsBusinessDetails && !isBusinessProfileComplete(business))
    ) {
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
          ...personalAddressPayload(personalAddress),
          ...(canEditRole ? { role } : {}),
          verification,
          ...(canManageCompany
            ? {
                company_id:
                  companySelection === "none" || companySelection === "create"
                    ? null
                    : Number(companySelection),
              }
            : {}),
          ...(shouldSubmitBusinessProfile && (hasBusinessProfile(business) || needsBusinessDetails)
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
          ...(role === "manager" && selectedBusiness
            ? { company_id: selectedBusiness.id }
            : {}),
          ...personalAddressPayload(personalAddress),
          ...(shouldSubmitBusinessProfile ? businessProfilePayload(business) : {}),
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
        <PersonalNameFields
          firstName={firstName}
          middleName={middleName}
          lastName={lastName}
          setFirstName={setFirstName}
          setMiddleName={setMiddleName}
          setLastName={setLastName}
        />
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
              <Select
                value={role}
                onChange={(event) => {
                  const nextRole = event.target.value as Role;
                  setRole(nextRole);
                  if (!user) {
                    setCompanySelection(
                      nextRole === "manager" ? "" : nextRole === "business_owner" ? "create" : "none",
                    );
                    setBusiness({});
                  }
                }}
              >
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
          <PersonalAddressInputs values={personalAddress} onChange={updatePersonalAddress} />
        </div>
        {user ? (
          <div className="border-t border-stone-200 pt-4">
            {canManageCompany ? (
              <Field label="Company">
                <Select value={companySelection} onChange={(event) => selectCompany(event.target.value)}>
                  <option value="none">No company assigned</option>
                  <option value="create">Create a new company</option>
                  {businesses.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.business_name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            {companySelection !== "none" ? (
              <div className={canManageCompany ? "mt-4" : ""}>
                {role !== "manager" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mb-4"
                    onClick={copyPersonalAddressToBusiness}
                  >
                    Copy personal address
                  </Button>
                ) : null}
                <BusinessFields
                  values={business}
                  onChange={updateBusiness}
                  required={needsBusinessDetails}
                />
              </div>
            ) : needsBusinessDetails ? (
              <p className="mt-3 text-xs text-stone-500">
                This role requires an assigned company or a new company profile.
              </p>
            ) : null}
          </div>
        ) : role === "manager" ? (
          <div className="space-y-4 border-t border-stone-200 pt-4">
            <Field label="Business with an owner" required>
              <Select
                value={companySelection}
                onChange={(event) => selectCompany(event.target.value)}
                required
              >
                <option value="">Select a business</option>
                {businessesWithOwners.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.business_name}
                  </option>
                ))}
              </Select>
            </Field>
            {selectedBusiness ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm">
                <p className="font-semibold text-stone-900">{selectedBusiness.business_name}</p>
                <p className="mt-1 text-stone-600">
                  {[selectedBusiness.business_type, selectedBusiness.street, selectedBusiness.barangay,
                    selectedBusiness.municipality, selectedBusiness.province]
                    .filter(Boolean)
                    .join(" · ") || "Company details have not been added yet."}
                </p>
                <p className="mt-2 text-xs text-stone-500">
                  The manager will be assigned to this business. Company details are managed by its owner.
                </p>
              </div>
            ) : businessesWithOwners.length === 0 ? (
              <p className="text-xs text-stone-500">
                No businesses with an assigned owner are available for manager assignment.
              </p>
            ) : null}
          </div>
        ) : role === "business_owner" ? (
          <div className="border-t border-stone-200 pt-4">
            <div className="space-y-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={copyPersonalAddressToBusiness}
              >
                Copy personal address
              </Button>
              <BusinessFields
                values={business}
                onChange={updateBusiness}
                required
              />
            </div>
          </div>
        ) : role === "buyer" ? (
          <div className="border-t border-stone-200 pt-4">
            <div className="space-y-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={copyPersonalAddressToBusiness}
              >
                Copy personal address
              </Button>
              <BusinessFields
                values={business}
                onChange={updateBusiness}
              />
            </div>
          </div>
        ) : null}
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
        {user ? (
          <div className="space-y-3 border-t border-stone-200 pt-4">
            <div>
              <p className="text-sm font-semibold text-stone-900">Verification documents</p>
              <p className="mt-1 text-xs text-stone-500">Submitted documents and their photos.</p>
            </div>
            {documents.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-300 px-4 py-5 text-center text-sm text-stone-500">
                No documents submitted.
              </p>
            ) : (
              <div className="space-y-3">
                {documents.map((document) => (
                  <div
                    key={document.id}
                    className="grid gap-3 rounded-xl border border-stone-200 p-3 sm:grid-cols-[9rem_1fr]"
                  >
                    <DocumentPhoto document={document} className="h-28 w-full" />
                    <div className="min-w-0">
                      <p className="font-semibold text-stone-900">{document.document_type}</p>
                      <Badge
                        className="mt-2"
                        tone={
                          document.status === "approved"
                            ? "emerald"
                            : document.status === "rejected"
                              ? "red"
                              : "amber"
                        }
                      >
                        {titleCase(document.status ?? "pending")}
                      </Badge>
                      <p className="mt-2 text-xs text-stone-500">
                        {document.verified_at
                          ? `Verified ${dateLabel(document.verified_at)}`
                          : `Document #${document.id}`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
