"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { getErrorMessage } from "@/shared/api/client";
import { businessProfilePayload, isBusinessProfileComplete } from "@/shared/lib/business-profile";
import { personalAddressPayload } from "@/shared/lib/personal-address";
import { useToday } from "@/shared/hooks/use-today";
import { isVerificationChallenge } from "@/shared/api/auth";
import { saveVerificationChallenge } from "@/shared/lib/verification-challenge";
import { createDocument } from "@/shared/api/resources";
import { DOCUMENT_TYPES } from "@/shared/constants";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { BusinessFields, type BusinessFieldKey } from "@/shared/ui/business-fields";
import { Field, Input, Select } from "@/shared/ui/input";
import { PersonalNameFields } from "@/shared/ui/personal-name-fields";
import { PersonalAddressInputs, type PersonalAddressKey } from "@/shared/ui/personal-address-fields";
import { cn } from "@/shared/lib/cn";
import { ArrowLeft, ArrowRight, Building, Check, CheckCircle, Leaf, ShieldCheck, Store } from "@/shared/ui/icons";
import type { BusinessProfileFields, PersonalAddressFields, Role } from "@/shared/types";
import { SocialSignIn } from "@/features/auth/components/social-sign-in";

type PublicRole = Extract<Role, "manager" | "buyer" | "business_owner">;
type Step = 1 | 2 | 3 | 4;

const STEPS = ["Who", "Account", "Personal", "Company"] as const;

const BUSINESS_DOCUMENT_TYPES = DOCUMENT_TYPES.filter((type) =>
  ["Business Permit", "DTI Business Registration", "Barangay Certificate"].includes(type),
);

const roleOptions: {
  value: PublicRole;
  title: string;
  description: string;
  icon: typeof Leaf;
  bullets: string[];
}[] = [
  {
    value: "manager",
    title: "Manager / Seller",
    description: "I grow and sell mangoes.",
    icon: Leaf,
    bullets: ["Track puhunan & break-even", "List harvest by grade", "Compare true net profit"],
  },
  {
    value: "buyer",
    title: "Buyer / Bidder",
    description: "I buy mangoes for trade or processing.",
    icon: Store,
    bullets: ["Browse verified listings", "Submit private offers", "Lock in delivery deals"],
  },
  {
    value: "business_owner",
    title: "Business Owner",
    description: "I own several branches with their own managers.",
    icon: Building,
    bullets: ["Manage many branches", "Assign a manager per branch", "Get approved by an admin"],
  },
];

export function RegisterForm() {
  const today = useToday();
  const { register } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const [step, setStep] = useState<Step>(1);
  const [role, setRole] = useState<PublicRole | null>(null);
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [documentType, setDocumentType] = useState<string>(DOCUMENT_TYPES[0]);
  const [documentReference, setDocumentReference] = useState("");
  const [documentImage, setDocumentImage] = useState<File | null>(null);
  const [business, setBusiness] = useState<BusinessProfileFields>({});
  const [personalAddress, setPersonalAddress] = useState<PersonalAddressFields>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const needsBusinessDetails = role === "manager" || role === "business_owner";
  const needsDocuments = role === "buyer" || role === "business_owner";
  const documentTypes = role === "business_owner" ? BUSINESS_DOCUMENT_TYPES : DOCUMENT_TYPES;

  function selectRole(value: PublicRole) {
    setRole(value);
    setError(null);
    if (value === "business_owner" && !BUSINESS_DOCUMENT_TYPES.some((type) => type === documentType)) {
      setDocumentType(BUSINESS_DOCUMENT_TYPES[0] ?? DOCUMENT_TYPES[0]);
    }
  }

  function updateBusiness(key: BusinessFieldKey, value: string) {
    setBusiness((current) => ({ ...current, [key]: value }));
  }

  function updatePersonalAddress(key: PersonalAddressKey, value: string) {
    setPersonalAddress((current) => ({ ...current, [key]: value }));
  }

  function validateStep(current: Step): string | null {
    if (current === 1) {
      return role ? null : "Choose how you are registering to continue.";
    }
    if (current === 2) {
      if (!email.trim()) return "Email address is required.";
      if (password.length < 6) return "Password must be at least 6 characters.";
      if (password !== confirm) return "Passwords do not match.";
      return null;
    }
    if (current === 3) {
      if (!firstName.trim() || !lastName.trim()) return "First and last name are required.";
      if (!birthdate) return "Birthdate is required.";
      if (!phone.trim()) return "Mobile number is required.";
      return null;
    }
    if (needsDocuments && !documentImage) {
      return "Upload a photo of your verification document.";
    }
    if (needsBusinessDetails && !isBusinessProfileComplete(business)) {
      return "Complete the company/farm group name, business type, TIN/DTI number, and full address.";
    }
    return null;
  }

  function handleNext() {
    const problem = validateStep(step);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setStep((current) => Math.min(current + 1, 4) as Step);
  }

  function handleBack() {
    setError(null);
    setStep((current) => Math.max(current - 1, 1) as Step);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    for (const candidate of [1, 2, 3, 4] as const) {
      const problem = validateStep(candidate);
      if (problem) {
        setStep(candidate);
        setError(problem);
        return;
      }
    }
    if (!role) return;

    setLoading(true);
    try {
      const response = await register({
        first_name: firstName.trim(),
        middle_name: middleName.trim() || undefined,
        last_name: lastName.trim(),
        birthdate,
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
        ...businessProfilePayload(business),
        ...personalAddressPayload(personalAddress),
      });

      const created = response.user;
      if (!created) {
        setError("We could not create your account. Please try again.");
        return;
      }

      if (needsDocuments) {
        try {
          await createDocument({
            user_id: created.id,
            challenge_token: isVerificationChallenge(response) ? response.challenge_token : undefined,
            document_type: documentReference.trim()
              ? `${documentType} — ${documentReference.trim()}`
              : documentType,
            status: "pending",
            image: documentImage ?? undefined,
          });
          toast({
            title: "Account created",
            description:
              role === "business_owner"
                ? "Your business documents were submitted. An admin must approve them before you can manage branches."
                : "Your buyer documents were submitted for admin review. You can browse listings while you wait.",
            variant: "success",
          });
        } catch {
          toast({
            title: "Account created",
            description:
              "We could not save your document details. Please add them from your profile page.",
            variant: "info",
          });
        }
      } else {
        toast({
          title: "Account created",
          description: "Verify your email and mobile number to activate your account.",
          variant: "success",
        });
      }

      if (isVerificationChallenge(response)) {
        saveVerificationChallenge(response, role === "manager" ? "/profile" : "/dashboard");
        router.push("/verify");
        return;
      }

      router.replace(role === "manager" ? "/profile" : "/dashboard");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <SocialSignIn
        mode="register"
        role={role ?? undefined}
        nextPath={role === "manager" ? "/profile" : "/dashboard"}
      />

      <ol className="grid grid-cols-4 gap-1.5" aria-label="Registration steps">
        {STEPS.map((label, index) => {
          const value = (index + 1) as Step;
          const active = step === value;
          const done = step > value;
          return (
            <li key={label} aria-current={active ? "step" : undefined}>
              <span
                className={cn(
                  "mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold transition",
                  done
                    ? "bg-brand-600 text-white"
                    : active
                      ? "bg-brand-100 text-brand-700 ring-2 ring-brand-600"
                      : "bg-stone-100 text-stone-400",
                )}
              >
                {done ? <Check size={14} /> : value}
              </span>
              <span
                className={cn(
                  "mt-1 block text-center text-[10px] font-semibold uppercase tracking-wide",
                  active ? "text-brand-700" : done ? "text-stone-600" : "text-stone-400",
                )}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {step === 1 ? (
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Who are you registering as?</h2>
            <p className="mt-1 text-xs text-stone-500">Pick the option that best describes how you will use CropDirect.</p>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {roleOptions.map((option) => {
              const Icon = option.icon;
              const selected = role === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => selectRole(option.value)}
                  className={cn(
                    "rounded-xl border p-3 text-left transition",
                    selected
                      ? "border-brand-600 bg-brand-50 ring-2 ring-brand-600/20"
                      : "border-stone-200 bg-white hover:border-brand-300",
                  )}
                >
                  <span className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                      <Icon size={16} className={selected ? "text-brand-700" : "text-stone-400"} />
                      {option.title}
                    </span>
                    {selected ? <CheckCircle size={16} className="text-brand-700" /> : null}
                  </span>
                  <span className="mt-1 block text-xs text-stone-500">{option.description}</span>
                  <span className="mt-2 block space-y-0.5">
                    {option.bullets.map((bullet) => (
                      <span key={bullet} className="flex items-center gap-1.5 text-[11px] text-stone-500">
                        <span className="h-1 w-1 rounded-full bg-brand-400" />
                        {bullet}
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Set up your account</h2>
            <p className="mt-1 text-xs text-stone-500">Use an email you can access for verification.</p>
          </div>
          <Field label="Email address" required>
            <Input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@cropdirect.ph"
              autoComplete="email"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Password" hint="At least 6 characters" required>
              <Input
                type="password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
              />
            </Field>
            <Field label="Confirm password" required>
              <Input
                type="password"
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
              />
            </Field>
          </div>
          <div className="border-t border-stone-200 pt-4">
            <PersonalAddressInputs values={personalAddress} onChange={updatePersonalAddress} />
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Tell us about yourself</h2>
            <p className="mt-1 text-xs text-stone-500">Use the name that matches your valid ID.</p>
          </div>
          <PersonalNameFields
            firstName={firstName}
            middleName={middleName}
            lastName={lastName}
            setFirstName={setFirstName}
            setMiddleName={setMiddleName}
            setLastName={setLastName}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Birthday" required>
              <Input
                type="date"
                required
                value={birthdate}
                max={today || undefined}
                onChange={(event) => setBirthdate(event.target.value)}
                autoComplete="bday"
              />
            </Field>
            <Field
              label="Mobile number"
              hint="Philippine mobile number, e.g. 09XX XXX XXXX. We'll text a verification code."
              required
            >
              <Input
                type="tel"
                required
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="0917 123 4567"
                autoComplete="tel"
                pattern={String.raw`(?:\+?63|0)?9\d{9}`}
                title="Enter a valid Philippine mobile number"
              />
            </Field>
          </div>
        </div>
      ) : null}

      {step === 4 ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Company address</h2>
            <p className="mt-1 text-xs text-stone-500">
              {needsBusinessDetails
                ? "Required for sellers and business owners before you can list or manage branches."
                : "Optional for buyers — you can add these details later from your profile."}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4">
            <BusinessFields
              values={business}
              onChange={updateBusiness}
              required={needsBusinessDetails}
            />
          </div>
          {needsDocuments ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <ShieldCheck size={16} />
                {role === "business_owner" ? "Business verification" : "Buyer verification"}
              </p>
              <p className="mt-1 text-xs leading-5 text-amber-800">
                {role === "business_owner"
                  ? "Upload a photo of a business document. An admin must approve it before you can create branches and assign managers."
                  : "Upload a photo of your verification document. An admin reviews it before your bidding privileges are trusted."}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Document type" required>
                  <Select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
                    {documentTypes.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Reference / notes" hint="Optional">
                  <Input
                    value={documentReference}
                    onChange={(event) => setDocumentReference(event.target.value)}
                    placeholder="DTI No. 1234567"
                  />
                </Field>
                <Field label="Document photo" hint="JPEG, PNG, or WebP. Maximum file size: 5 MB." required>
                  <Input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => setDocumentImage(event.target.files?.[0] ?? null)}
                  />
                </Field>
              </div>
              {documentImage ? (
                <p className="mt-2 text-xs text-stone-600">Selected: {documentImage.name}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        {step > 1 ? (
          <Button type="button" variant="outline" size="lg" onClick={handleBack} disabled={loading}>
            <ArrowLeft size={16} /> Back
          </Button>
        ) : null}
        {step < 4 ? (
          <Button type="button" size="lg" className="flex-1" onClick={handleNext}>
            Continue
            <ArrowRight size={16} />
          </Button>
        ) : (
          <Button type="submit" size="lg" className="flex-1" loading={loading}>
            Create account
            {!loading ? <ArrowRight size={16} /> : null}
          </Button>
        )}
      </div>

      <p className="text-center text-sm text-stone-500">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-brand-700 hover:text-brand-800">
          Sign in
        </Link>
      </p>
    </form>
  );
}
