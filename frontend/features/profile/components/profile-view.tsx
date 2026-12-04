"use client";

import { SellerApplicationCard } from "./seller-application-card";
import { SellingPermissionCard } from "./selling-permission-card";
import { RoleApplicationCard } from "./role-application-card";

import { useEffect, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { useToday } from "@/shared/hooks/use-today";
import { createDocument, listDocuments, updateUser } from "@/shared/api/resources";
import { submitSellerApplication } from "@/shared/api/auth";
import { getErrorMessage } from "@/shared/api/client";
import {
  businessProfileFromUser,
  businessProfilePayload,
  hasBusinessProfile,
  isBusinessOwnerProfileComplete,
} from "@/shared/lib/business-profile";
import {
  personalAddressFromUser,
  personalAddressPayload,
} from "@/shared/lib/personal-address";
import type {
  BusinessProfileFields,
  DocumentCategory,
  DocumentRecord,
  PersonalAddressFields,
} from "@/shared/types";
import {
  BACKUP_PROOF_TYPES,
  DOCUMENT_TYPES,
  ROLE_LABELS,
  ROLE_TONES,
  TRUST_BADGE_LABELS,
  VALID_ID_TYPES,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import { dateLabel, displayName, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Avatar } from "@/shared/ui/avatar";
import {
  BusinessFields,
  type BusinessFieldKey,
} from "@/shared/ui/business-fields";
import { PersonalAddressInputs, type PersonalAddressKey } from "@/shared/ui/personal-address-fields";
import { Field, Input, Select } from "@/shared/ui/input";
import { PersonalNameFields } from "@/shared/ui/personal-name-fields";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { DocumentPhoto } from "@/shared/ui/document-photo";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import {
  Building,
  Calendar,
  CheckCircle,
  FileText,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCircle,
} from "@/shared/ui/icons";

const ACCEPTED_FILE_TYPES = ".jpg,.jpeg,.png,.webp,.pdf";
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function ProfileView() {
  const today = useToday();
  const { user, refresh } = useAuth();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [docOpen, setDocOpen] = useState(false);

  const { data: documents, loading, error, refetch } = useAsync<DocumentRecord[]>(
    () => (user ? listDocuments({ user_id: user.id }) : Promise.resolve([])),
    [user?.id],
  );

  const [firstName, setFirstName] = useState(user?.first_name ?? "");
  const [middleName, setMiddleName] = useState(user?.middle_name ?? "");
  const [lastName, setLastName] = useState(user?.last_name ?? "");
  const [birthdate, setBirthdate] = useState(user?.birthdate?.slice(0, 10) ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [business, setBusiness] = useState<BusinessProfileFields>(() =>
    businessProfileFromUser(user ?? {}),
  );
  const [personalAddress, setPersonalAddress] = useState<PersonalAddressFields>(() =>
    personalAddressFromUser(user ?? {}),
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [documentCategory, setDocumentCategory] = useState<DocumentCategory>("valid_id");
  const [documentType, setDocumentType] = useState<string>(VALID_ID_TYPES[0]);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentNotes, setDocumentNotes] = useState("");
  const [savingDocument, setSavingDocument] = useState(false);
  const [documentError, setDocumentError] = useState<string | null>(null);

  useEffect(() => {
    setFirstName(user?.first_name ?? "");
    setMiddleName(user?.middle_name ?? "");
    setLastName(user?.last_name ?? "");
    setBirthdate(user?.birthdate?.slice(0, 10) ?? "");
    setEmail(user?.email ?? "");
    setBusiness(businessProfileFromUser(user ?? {}));
    setPersonalAddress(personalAddressFromUser(user ?? {}));
  }, [user]);

  useEffect(() => {
    if (documentCategory === "valid_id") {
      setDocumentType(VALID_ID_TYPES[0]);
    } else if (documentCategory === "backup_proof") {
      setDocumentType(BACKUP_PROOF_TYPES[0]);
    } else {
      setDocumentType(DOCUMENT_TYPES[6] ?? DOCUMENT_TYPES[0]);
    }
  }, [documentCategory]);

  if (!user) return null;

  const verification = user.verification ?? "unverified";
  const isApproved = verification === "approved" || verification === "verified";
  const currentUser = user;
  const needsBusinessDetails = user.role === "business_owner";

  function updateBusiness(key: BusinessFieldKey, value: string) {
    setBusiness((current) => ({ ...current, [key]: value }));
  }

  function updatePersonalAddress(key: PersonalAddressKey, value: string) {
    setPersonalAddress((current) => ({ ...current, [key]: value }));
  }

  const fullAddress = [
    user.street,
    user.barangay,
    user.city_municipality,
    user.province,
    user.region,
    user.postal_code,
  ]
    .filter((part) => Boolean(part?.trim()))
    .join(", ");
  const fullPersonalAddress = [
    personalAddress.personal_street,
    personalAddress.personal_barangay,
    personalAddress.personal_city_municipality,
    personalAddress.personal_province,
    personalAddress.personal_region,
    personalAddress.personal_postal_code,
  ]
    .filter((part) => Boolean(part?.trim()))
    .join(", ");
  const hasPersonalAddress = Object.values(personalAddress).some((part) => Boolean(part?.trim()));
  const personalAddressComplete = Object.values(personalAddress).every((part) =>
    Boolean(part?.trim()),
  );

  async function saveProfile() {
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setProfileError("First name, last name, and email are required.");
      return;
    }
    if (
      needsBusinessDetails &&
      hasBusinessProfile(business) &&
      !isBusinessOwnerProfileComplete(business)
    ) {
      setProfileError(
        "Complete all company details (name, type, registration number, TIN) and full address.",
      );
      return;
    }
    if (
      (currentUser.role === "buyer" || currentUser.role === "farmer") &&
      hasPersonalAddress &&
      !personalAddressComplete
    ) {
      setProfileError("Complete all address fields, or leave them blank.");
      return;
    }

    setSavingProfile(true);
    setProfileError(null);
    try {
      const detailsPayload = businessProfilePayload(business);

      await updateUser(currentUser.id, {
        first_name: firstName.trim(),
        middle_name: middleName.trim() || null,
        last_name: lastName.trim(),
        birthdate: birthdate || null,
        email: email.trim(),
        ...(needsBusinessDetails && hasBusinessProfile(business) ? detailsPayload : {}),
        ...(currentUser.role === "farmer"
          ? { farm_name: business.farm_name?.trim() || null }
          : {}),
        ...(currentUser.role === "buyer" || currentUser.role === "farmer"
          ? personalAddressPayload(personalAddress)
          : {}),
      });
      await refresh();
      setEditing(false);
      toast({ title: "Profile updated", variant: "success" });
    } catch (reason: unknown) {
      setProfileError(getErrorMessage(reason));
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword() {
    if (password.length < 8) {
      setPasswordError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setSavingPassword(true);
    setPasswordError(null);
    try {
      await updateUser(currentUser.id, { password });
      setPassword("");
      setConfirmPassword("");
      toast({ title: "Password updated", variant: "success" });
    } catch (reason: unknown) {
      setPasswordError(getErrorMessage(reason));
    } finally {
      setSavingPassword(false);
    }
  }

  async function submitDocument() {
    if (!documentFile) {
      setDocumentError("Choose a JPG, PNG, WebP, or PDF file to upload.");
      return;
    }
    if (documentFile.size > MAX_FILE_BYTES) {
      setDocumentError("Each document must be 5 MB or smaller.");
      return;
    }

    setSavingDocument(true);
    setDocumentError(null);
    try {
      await createDocument({
        user_id: currentUser.id,
        document_type: documentType,
        document_category: documentCategory,
        notes: documentNotes.trim() || undefined,
        file: documentFile,
        status: "pending",
      });

      if (verification === "rejected" || verification === "unverified") {
        await submitSellerApplication();
        await refresh();
      }

      setDocOpen(false);
      setDocumentFile(null);
      setDocumentNotes("");
      refetch();
      toast({
        title: "Document uploaded",
        description: "Your documents are being checked. We will notify you when approved.",
        variant: "success",
      });
    } catch (reason: unknown) {
      setDocumentError(getErrorMessage(reason));
    } finally {
      setSavingDocument(false);
    }
  }

  const documentOptions =
    documentCategory === "valid_id"
      ? VALID_ID_TYPES
      : documentCategory === "backup_proof"
        ? BACKUP_PROOF_TYPES
        : DOCUMENT_TYPES;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Your profile"
        description="Keep your contact details accurate, manage verification documents, and check your trust status."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={refetch}>
              <RefreshCw size={14} /> Refresh
            </Button>
            <Button size="sm" onClick={() => setEditing(true)}>
              <Pencil size={14} /> Edit profile
            </Button>
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load documents">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1fr_1.35fr]">
        <div className="space-y-6">
          <SellerApplicationCard />
          <SellingPermissionCard />
          <RoleApplicationCard />
          <Card>
            <CardContent className="flex flex-col items-center py-8 text-center">
              <Avatar
                first={user.first_name}
                last={user.last_name}
                size="lg"
                className="h-20 w-20 text-2xl"
              />
              <h2 className="mt-4 text-xl font-semibold text-stone-900">{displayName(user)}</h2>
              <p className="mt-1 text-sm text-stone-500">{user.email}</p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <Badge tone={ROLE_TONES[user.role]}>{ROLE_LABELS[user.role]}</Badge>
                <Badge tone={VERIFICATION_TONES[verification] ?? "stone"} dot>
                  {VERIFICATION_LABELS[verification] ?? "Not submitted"}
                </Badge>
                {user.trust_badge ? (
                  <Badge tone="emerald">{TRUST_BADGE_LABELS[user.trust_badge]}</Badge>
                ) : null}
              </div>
              <p className="mt-4 text-xs text-stone-400">Account #{user.id}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Account details</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                <Pencil size={13} /> Edit
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail icon={<UserCircle size={14} />} label="Full name" value={displayName(user)} />
              <Detail
                icon={<Calendar size={14} />}
                label="Birthdate"
                value={user.birthdate ? dateLabel(user.birthdate) : "Not provided"}
              />
              <Detail icon={<Mail size={14} />} label="Email" value={user.email} />
              <Detail
                icon={<ShieldCheck size={14} />}
                label="Role"
                value={ROLE_LABELS[user.role]}
              />
              <Detail
                icon={<CheckCircle size={14} />}
                label="Verification"
                value={VERIFICATION_LABELS[verification] ?? "Not submitted"}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                {user.role === "farmer"
                  ? "Farm & address"
                  : user.role === "buyer"
                    ? "Delivery address"
                    : "Company & address"}
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                <Pencil size={13} /> Edit
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {user.company_name ||
              user.farm_name ||
              (user.role === "buyer" || user.role === "farmer" ? fullPersonalAddress : fullAddress) ? (
                <>
                  {user.farm_name ? (
                    <Detail icon={<Building size={14} />} label="Farm name" value={user.farm_name} />
                  ) : null}
                  {user.company_name ? (
                    <Detail
                      icon={<Building size={14} />}
                      label="Company / group"
                      value={user.company_name}
                    />
                  ) : null}
                  {user.business_type ? (
                    <Detail
                      icon={<ShieldCheck size={14} />}
                      label="Business type"
                      value={user.business_type}
                    />
                  ) : null}
                  {user.registration_number || user.tin_dti_number ? (
                    <Detail
                      icon={<FileText size={14} />}
                      label="Registration no."
                      value={(user.registration_number || user.tin_dti_number) as string}
                    />
                  ) : null}
                  {user.tin ? (
                    <Detail icon={<FileText size={14} />} label="TIN" value={user.tin} />
                  ) : null}
                  {user.role !== "buyer" && user.role !== "farmer" ? (
                    <div className="flex items-start justify-between gap-3">
                      <span className="inline-flex items-center gap-2 whitespace-nowrap text-stone-500">
                        <MapPin size={14} /> Address
                      </span>
                      <span className="max-w-[65%] text-right font-medium text-stone-900">
                        {fullAddress || "Not provided"}
                      </span>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-sm leading-6 text-stone-500">
                  No address or profile details saved yet. Use Edit profile to add them.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Personal address</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                <Pencil size={13} /> Edit
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail
                icon={<MapPin size={14} />}
                label="Address"
                value={fullPersonalAddress || "Not provided"}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Change password</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {passwordError ? <Alert tone="error">{passwordError}</Alert> : null}
              <Field label="New password" hint="At least 8 characters" required>
                <Input
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                />
              </Field>
              <Field label="Confirm new password" required>
                <Input
                  type="password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Repeat the password"
                />
              </Field>
              <Button
                size="sm"
                onClick={savePassword}
                loading={savingPassword}
                disabled={!password || !confirmPassword}
              >
                <Lock size={14} /> Update password
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Verification documents</CardTitle>
                <p className="mt-1 text-sm text-stone-500">
                  Your uploaded IDs and business papers are private — only authorized staff can
                  view them.
                </p>
              </div>
              <Button size="sm" onClick={() => setDocOpen(true)}>
                <Plus size={14} /> Upload document
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {loading && !documents ? (
                <PageLoading label="Loading documents…" />
              ) : (documents ?? []).length === 0 ? (
                <EmptyState
                  icon={<FileText size={22} />}
                  title="No documents submitted"
                  description="Upload a valid ID, backup proof, or business registration paper."
                  action={
                    <Button size="sm" onClick={() => setDocOpen(true)}>
                      <Plus size={14} /> Upload document
                    </Button>
                  }
                />
              ) : (
                (documents ?? []).map((document) => (
                  <div
                    key={document.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <DocumentPhoto document={document} className="h-16 w-24" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-stone-900">
                          {document.document_type}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {document.original_name ? `${document.original_name} · ` : ""}
                          {document.verified_at
                            ? `Verified ${dateLabel(document.verified_at)}`
                            : "Awaiting review"}
                        </p>
                      </div>
                    </div>
                    <Badge
                      tone={
                        document.status === "approved"
                          ? "emerald"
                          : document.status === "rejected"
                            ? "red"
                            : "amber"
                      }
                      dot
                    >
                      {titleCase(document.status ?? "pending")}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Alert
            tone={isApproved ? "success" : verification === "rejected" ? "error" : "info"}
            title={`Verification: ${VERIFICATION_LABELS[verification] ?? "Not submitted"}`}
          >
            {isApproved
              ? "Your account is approved and all features for your role are unlocked."
              : verification === "rejected"
                ? `Your documents were not accepted${user.verification_reason ? `: ${user.verification_reason}` : "."} Upload updated documents above to resubmit.`
                : "Your documents are being checked. We will notify you when your account is approved."}
          </Alert>

          <Card>
            <CardHeader>
              <CardTitle>How verification works</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {[
                { title: "Submit", text: "Choose a document type and upload a clear photo of it." },
                { title: "Review", text: "An administrator checks the document and approves or rejects it." },
                {
                  title: "Bid or manage",
                  text: "Verified buyers can bid; verified business owners can create branches and assign managers.",
                },
              ].map((step, index) => (
                <div key={step.title} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[11px] font-bold text-white">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-stone-900">{step.title}</p>
                    <p className="text-xs leading-5 text-stone-500">{step.text}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit profile"
        description="Update your contact details, personal address, and company/farm group."
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(false)} disabled={savingProfile}>
              Cancel
            </Button>
            <Button onClick={saveProfile} loading={savingProfile}>
              <CheckCircle size={15} /> Save changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {profileError ? <Alert tone="error">{profileError}</Alert> : null}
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
          <div className="border-t border-stone-200 pt-4">
            <PersonalAddressInputs values={personalAddress} onChange={updatePersonalAddress} />
          </div>
          {currentUser.role === "farmer" ? (
            <Field label="Farm name" hint="Optional — you may also use your farm group name.">
              <Input
                value={business.farm_name ?? ""}
                onChange={(event) => updateBusiness("farm_name", event.target.value)}
                placeholder="e.g., Sanito Family Farm"
              />
            </Field>
          ) : null}
          {needsBusinessDetails ? (
            <div className="border-t border-stone-200 pt-4">
              <BusinessFields
                values={business}
                onChange={updateBusiness}
                required={needsBusinessDetails}
                mode="business_owner"
              />
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={docOpen}
        onClose={() => {
          setDocOpen(false);
          setDocumentFile(null);
          setDocumentError(null);
        }}
        title="Upload verification document"
        description="Upload a clear photo or PDF (max 5 MB). Only authorized staff can view your files."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setDocOpen(false);
                setDocumentFile(null);
                setDocumentError(null);
              }}
              disabled={savingDocument}
            >
              Cancel
            </Button>
            <Button onClick={submitDocument} loading={savingDocument} disabled={!documentFile}>
              <Plus size={15} /> Upload &amp; submit
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {documentError ? <Alert tone="error">{documentError}</Alert> : null}

          <Field label="Document category" required>
            <Select
              value={documentCategory}
              onChange={(event) => setDocumentCategory(event.target.value as DocumentCategory)}
            >
              <option value="valid_id">Valid ID</option>
              <option value="backup_proof">Backup proof of identity</option>
              <option value="business_paper">Business registration paper</option>
              <option value="alternative_proof">Farm group / alternative proof</option>
            </Select>
          </Field>

          <Field label="Document type" required>
            <Select
              value={documentType}
              onChange={(event) => setDocumentType(event.target.value)}
            >
              {documentOptions.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Upload file" hint="JPG, PNG, WebP, or PDF (max 5 MB)" required>
            <Input
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              onChange={(event) => {
                setDocumentFile(event.target.files?.[0] ?? null);
                setDocumentError(null);
              }}
            />
          </Field>

          <Field label="Reference / notes" hint="Optional">
            <Input
              value={documentNotes}
              onChange={(event) => setDocumentNotes(event.target.value)}
              placeholder="Optional ID or certificate number"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function Detail({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="inline-flex items-center gap-2 text-stone-500">
        {icon}
        {label}
      </span>
      <span className="text-right font-medium text-stone-900">{value}</span>
    </div>
  );
}
