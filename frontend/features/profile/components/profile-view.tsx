"use client";

import { SellerCodeCard } from "./seller-code-card";

import { useEffect, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useToday } from "@/shared/hooks/use-today";
import { updateUser } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import {
  businessProfileFromUser,
  businessProfilePayload,
  hasBusinessProfile,
  isBusinessProfileComplete,
} from "@/shared/lib/business-profile";
import type { BusinessProfileFields } from "@/shared/types";
import {
  ROLE_LABELS,
  ROLE_TONES,
  VERIFICATION_LABELS,
  VERIFICATION_TONES,
} from "@/shared/constants";
import { dateLabel, displayName } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Avatar } from "@/shared/ui/avatar";
import { BusinessFields, type BusinessFieldKey } from "@/shared/ui/business-fields";
import { Field, Input } from "@/shared/ui/input";
import { PersonalNameFields } from "@/shared/ui/personal-name-fields";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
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
  ShieldCheck,
  UserCircle,
} from "@/shared/ui/icons";

export function ProfileView() {
  const today = useToday();
  const { user, refresh } = useAuth();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);

  const [firstName, setFirstName] = useState(user?.first_name ?? "");
  const [middleName, setMiddleName] = useState(user?.middle_name ?? "");
  const [lastName, setLastName] = useState(user?.last_name ?? "");
  const [birthdate, setBirthdate] = useState(user?.birthdate?.slice(0, 10) ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [business, setBusiness] = useState<BusinessProfileFields>(() =>
    businessProfileFromUser(user ?? {}),
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    setFirstName(user?.first_name ?? "");
    setMiddleName(user?.middle_name ?? "");
    setLastName(user?.last_name ?? "");
    setBirthdate(user?.birthdate?.slice(0, 10) ?? "");
    setEmail(user?.email ?? "");
    setBusiness(businessProfileFromUser(user ?? {}));
  }, [user]);

  if (!user) return null;

  const verification = user.verification ?? "unverified";
  const currentUser = user;
  const needsBusinessDetails = user.role === "manager" || user.role === "business_owner";

  function updateBusiness(key: BusinessFieldKey, value: string) {
    setBusiness((current) => ({ ...current, [key]: value }));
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
  const profileLocation = [user.city_municipality, user.province]
    .filter((part) => Boolean(part?.trim()))
    .join(" · ");
  const hasSectionDetails = needsBusinessDetails
    ? Boolean(user.company_name || fullAddress)
    : Boolean(fullAddress);

  async function saveProfile() {
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setProfileError("First name, last name, and email are required.");
      return;
    }
    if (needsBusinessDetails && hasBusinessProfile(business) && !isBusinessProfileComplete(business)) {
      setProfileError("Complete all company/farm group and address fields, or leave them all blank.");
      return;
    }
    if (!needsBusinessDetails) {
      const addressValues = [
        business.street,
        business.barangay,
        business.city_municipality,
        business.province,
        business.region,
        business.postal_code,
      ].map((value) => value?.trim() ?? "");
      if (addressValues.some(Boolean) && addressValues.some((value) => !value)) {
        setProfileError("Complete all address fields, or leave them all blank.");
        return;
      }
    }

    const profileFields: Partial<BusinessProfileFields> = needsBusinessDetails
      ? hasBusinessProfile(business)
        ? businessProfilePayload(business)
        : {}
      : {
          street: business.street?.trim() || null,
          barangay: business.barangay?.trim() || null,
          city_municipality: business.city_municipality?.trim() || null,
          province: business.province?.trim() || null,
          region: business.region?.trim() || null,
          postal_code: business.postal_code?.trim() || null,
        };

    setSavingProfile(true);
    setProfileError(null);
    try {
      await updateUser(currentUser.id, {
        first_name: firstName.trim(),
        middle_name: middleName.trim() || null,
        last_name: lastName.trim(),
        birthdate: birthdate || null,
        email: email.trim(),
        ...profileFields,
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Your profile"
        description="Keep your contact details and account information up to date."
      />

      <div className="grid gap-6 md:grid-cols-[minmax(290px,0.95fr)_minmax(0,1.95fr)]">
        <div className="space-y-6">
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
              </div>
              <div className="mt-6 flex w-full flex-wrap items-center justify-center gap-2 border-t border-stone-100 pt-4 text-sm text-stone-400">
                <span>Account #{user.id}</span>
                {profileLocation ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{profileLocation}</span>
                  </>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <SellerCodeCard />
        </div>

        <div className="space-y-6">
          <Alert
            tone={verification === "verified" ? "success" : "info"}
            title={`Verification: ${VERIFICATION_LABELS[verification] ?? "Not submitted"}`}
            className="rounded-2xl p-4"
          >
            {verification === "verified"
              ? "Your account is verified. Buyers can bid with confidence, and sellers can accept your offers."
              : "Your account is awaiting verification. You can still browse the marketplace while waiting."}
          </Alert>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Account details</CardTitle>
                <p className="mt-1 text-sm text-stone-400">
                  Personal identity and primary contact information
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil size={13} /> Edit
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-stone-100 py-0 text-sm">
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
                value={
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {VERIFICATION_LABELS[verification] ?? "Not submitted"}
                  </span>
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>{needsBusinessDetails ? "Company & address" : "Address"}</CardTitle>
                <p className="mt-1 text-sm text-stone-400">
                  {needsBusinessDetails
                    ? "Used for pickup scheduling and delivery coordination"
                    : "Your personal address"}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                {hasSectionDetails ? <Pencil size={13} /> : <Plus size={14} />}
                {hasSectionDetails
                  ? needsBusinessDetails ? "Edit" : "Edit address"
                  : needsBusinessDetails ? "Add details" : "Add address"}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {needsBusinessDetails && (user.company_name || fullAddress) ? (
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
                  <Detail icon={<MapPin size={14} />} label="Address" value={fullAddress || "Not provided"} />
                </>
              ) : needsBusinessDetails ? (
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-500">
                    <MapPin size={17} />
                  </span>
                  <div>
                    <p className="font-medium text-stone-800">No company or address details yet</p>
                    <p className="mt-1 text-sm leading-5 text-stone-500">
                      Add your business or delivery address so sellers can coordinate transport easily.
                    </p>
                  </div>
                </div>
              ) : fullAddress ? (
                <Detail icon={<MapPin size={14} />} label="Address" value={fullAddress} />
              ) : (
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-500">
                    <MapPin size={17} />
                  </span>
                  <div>
                    <p className="font-medium text-stone-800">No address added yet</p>
                    <p className="mt-1 text-sm leading-5 text-stone-500">
                      Add your home address to keep your account details up to date.
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Change password</CardTitle>
                <p className="mt-1 text-sm text-stone-400">
                  Choose a strong password with at least 6 characters
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {passwordError ? <Alert tone="error">{passwordError}</Alert> : null}
              <div className="grid gap-4 sm:grid-cols-2">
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
              </div>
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
      </div>

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit profile"
        description={
          needsBusinessDetails
            ? "Update your contact details, company/farm group, and address."
            : "Update your contact details and personal address."
        }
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
            <BusinessFields
              values={business}
              onChange={updateBusiness}
              required={needsBusinessDetails}
              addressOnly={!needsBusinessDetails}
            />
          </div>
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
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-3.5">
      <span className="inline-flex items-center gap-2 text-stone-500">
        {icon}
        {label}
      </span>
      <span className="text-right font-medium text-stone-900">{value}</span>
    </div>
  );
}
