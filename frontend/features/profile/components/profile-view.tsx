"use client";

import { SellerApplicationCard } from "./seller-application-card";
import { RoleApplicationCard } from "./role-application-card";

import { useEffect, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { useToday } from "@/shared/hooks/use-today";
import { createDocument, listDocuments, updateUser } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import {
  businessProfileFromUser,
  businessProfilePayload,
  hasBusinessProfile,
  isBusinessProfileComplete,
} from "@/shared/lib/business-profile";
import {
  personalAddressFromUser,
  personalAddressPayload,
} from "@/shared/lib/personal-address";
import type { BusinessProfileFields, DocumentRecord, PersonalAddressFields } from "@/shared/types";
import {
  DOCUMENT_TYPES,
  ROLE_LABELS,
  ROLE_TONES,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import { dateLabel, displayName, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Avatar } from "@/shared/ui/avatar";
import { BusinessFields, type BusinessFieldKey } from "@/shared/ui/business-fields";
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

  const [documentType, setDocumentType] = useState<string>(DOCUMENT_TYPES[0]);
  const [documentImage, setDocumentImage] = useState<File | null>(null);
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

  if (!user) return null;

  const verification = user.verification ?? "unverified";
  const currentUser = user;
  const needsBusinessDetails = user.role === "manager" || user.role === "business_owner";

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

  async function saveProfile() {
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setProfileError("First name, last name, and email are required.");
      return;
    }
    if (hasBusinessProfile(business) && !isBusinessProfileComplete(business)) {
      setProfileError("Complete all company/farm group and address fields, or leave them all blank.");
      return;
    }

    setSavingProfile(true);
    setProfileError(null);
    try {
      await updateUser(currentUser.id, {
        first_name: firstName.trim(),
        middle_name: middleName.trim() || null,
        last_name: lastName.trim(),
        birthdate: birthdate || null,
        email: email.trim(),
        ...personalAddressPayload(personalAddress),
        // Legacy sellers/owners can update other details before filling this in.
        ...(hasBusinessProfile(business) || !needsBusinessDetails
          ? businessProfilePayload(business)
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
    if (password.length < 6) {
      setPasswordError("Use at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setPasswordError("The passwords do not match.");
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
    if (!documentImage) {
      setDocumentError("Choose a photo of the document before submitting.");
      return;
    }

    setSavingDocument(true);
    setDocumentError(null);
    try {
      await createDocument({
        user_id: currentUser.id,
        document_type: documentType,
        status: "pending",
        image: documentImage,
      });
      if (verification !== "verified") {
        await updateUser(currentUser.id, { verification: "pending" });
        await refresh();
      }
      setDocOpen(false);
      setDocumentImage(null);
      refetch();
      toast({
        title: "Document submitted",
        description: "An administrator will review it shortly.",
        variant: "success",
      });
    } catch (reason: unknown) {
      setDocumentError(getErrorMessage(reason));
    } finally {
      setSavingDocument(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Your profile"
        description="Keep your contact details accurate and submit verification documents for marketplace trust."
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
                <Badge tone={ROLE_TONES[user.role]}>
                  {ROLE_LABELS[user.role]}
                </Badge>
                <Badge tone={VERIFICATION_TONES[verification] ?? "stone"} dot>
                  {VERIFICATION_LABELS[verification] ?? "Not submitted"}
                </Badge>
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
              <Detail icon={<ShieldCheck size={14} />} label="Role" value={ROLE_LABELS[user.role]} />
              <Detail
                icon={<CheckCircle size={14} />}
                label="Verification"
                value={VERIFICATION_LABELS[verification] ?? "Not submitted"}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Company &amp; address</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                <Pencil size={13} /> Edit
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {user.company_name || fullAddress ? (
                <>
                  <Detail
                    icon={<Building size={14} />}
                    label="Company / farm group"
                    value={user.company_name || "Not provided"}
                  />
                  <Detail
                    icon={<ShieldCheck size={14} />}
                    label="Business type"
                    value={user.business_type || "Not provided"}
                  />
                  <Detail
                    icon={<FileText size={14} />}
                    label="TIN / DTI no."
                    value={user.tin_dti_number || "Not provided"}
                  />
                  <div className="flex items-start justify-between gap-3">
                    <span className="inline-flex items-center gap-2 whitespace-nowrap text-stone-500">
                      <MapPin size={14} /> Address
                    </span>
                    <span className="max-w-[65%] text-right font-medium text-stone-900">
                      {fullAddress || "Not provided"}
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-sm leading-6 text-stone-500">
                  No company or address details yet.{" "}
                  {needsBusinessDetails
                    ? "Add them from Edit profile — sellers and business owners need these details."
                    : "You can add them from Edit profile."}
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
              <Field label="New password" required>
                <Input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 6 characters"
                />
              </Field>
              <Field label="Confirm new password" required>
                <Input
                  type="password"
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
                  Buyers need an approved document to bid; business owners need one before managing branches.
                </p>
              </div>
              <Button size="sm" onClick={() => setDocOpen(true)}>
                <Plus size={14} /> Submit document
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {loading && !documents ? (
                <PageLoading label="Loading documents…" />
              ) : (documents ?? []).length === 0 ? (
                <EmptyState
                  icon={<FileText size={22} />}
                  title="No documents submitted"
                  description="Add a government ID, business permit, or other supporting document."
                  action={
                    <Button size="sm" onClick={() => setDocOpen(true)}>
                      <Plus size={14} /> Submit document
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

          <Alert tone={verification === "verified" ? "success" : "info"} title={`Verification: ${VERIFICATION_LABELS[verification] ?? "Not submitted"}`}>
            {verification === "verified"
              ? "Your account is verified. Buyers can bid with confidence, and sellers can accept your offers."
              : "An administrator reviews each document. You can still browse the marketplace while waiting."}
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
          <div className="border-t border-stone-200 pt-4">
            <BusinessFields
              values={business}
              onChange={updateBusiness}
              required={needsBusinessDetails}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={docOpen}
        onClose={() => {
          setDocOpen(false);
          setDocumentImage(null);
          setDocumentError(null);
        }}
        title="Submit a verification document"
        description="Choose the document type and upload a clear photo. An administrator will review it for buying or business approval."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setDocOpen(false);
                setDocumentImage(null);
                setDocumentError(null);
              }}
              disabled={savingDocument}
            >
              Cancel
            </Button>
            <Button onClick={submitDocument} loading={savingDocument}>
              <Plus size={15} /> Submit for review
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {documentError ? <Alert tone="error">{documentError}</Alert> : null}
          <Field label="Document type" required>
            <Select
              value={documentType}
              onChange={(event) => setDocumentType(event.target.value)}
            >
              {DOCUMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Document photo" hint="JPEG, PNG, or WebP. Maximum file size: 5 MB." required>
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setDocumentImage(event.target.files?.[0] ?? null)}
            />
          </Field>
          {documentImage ? (
            <p className="text-xs text-stone-500">Selected: {documentImage.name}</p>
          ) : null}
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
