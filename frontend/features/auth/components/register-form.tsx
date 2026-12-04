"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { getErrorMessage } from "@/shared/api/client";
import { meRequest, type InvitationVerifyResponse } from "@/shared/api/auth";
import { createDocument, deleteDocument } from "@/shared/api/resources";
import {
  businessProfileFromUser,
  businessProfilePayload,
  isAddressComplete,
  isBusinessOwnerProfileComplete,
} from "@/shared/lib/business-profile";
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
} from "@/shared/lib/verification-challenge";
import { useToday } from "@/shared/hooks/use-today";
import {
  BACKUP_PROOF_TYPES,
  BUSINESS_PAPER_REQUIREMENTS,
  VALID_ID_TYPES,
} from "@/shared/constants";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { BusinessFields, type BusinessFieldKey } from "@/shared/ui/business-fields";
import { Field, Input, Select } from "@/shared/ui/input";
import { PersonalNameFields } from "@/shared/ui/personal-name-fields";
import { cn } from "@/shared/lib/cn";
import {
  ArrowLeft,
  ArrowRight,
  Building,
  Check,
  CheckCircle,
  Leaf,
  Mail,
  Phone,
  ShieldCheck,
  Store,
} from "@/shared/ui/icons";
import type {
  BusinessProfileFields,
  DocumentCategory,
  DocumentRecord,
  OnboardingRole,
  PublicSignupRole,
  PersonalAddressFields,
  User,
  VerificationChannel,
} from "@/shared/types";
import { SocialSignIn } from "@/features/auth/components/social-sign-in";

type Step = 1 | 2 | 3 | 4 | 5 | 6;

const STEPS: { value: Step; label: string }[] = [
  { value: 1, label: "Who" },
  { value: 2, label: "Account" },
  { value: 3, label: "Personal" },
  { value: 4, label: "Details" },
  { value: 5, label: "Documents" },
  { value: 6, label: "Verify" },
];

const PH_MOBILE_REGEX = /^(?:\+63|0)9\d{9}$/;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_FILE_TYPES = ".jpg,.jpeg,.png,.webp,.pdf";
const DEFAULT_RESEND_SECONDS = 60;

const roleOptions: {
  value: PublicSignupRole;
  title: string;
  description: string;
  icon: typeof Leaf;
  bullets: string[];
}[] = [
  {
    value: "buyer",
    title: "Buyer / Bidder",
    description: "I buy crops for trade or processing.",
    icon: Store,
    bullets: ["Browse verified listings", "Send private offers", "Lock in delivery deals"],
  },
  {
    value: "farmer",
    title: "Farmer / Seller",
    description: "I grow and sell my own crops. No company needed.",
    icon: Leaf,
    bullets: ["Track puhunan & break-even", "List harvest by grade", "1 valid ID is enough"],
  },
  {
    value: "business_owner",
    title: "Business Owner",
    description: "I own a registered business with branches and managers.",
    icon: Building,
    bullets: ["Manage multiple branches", "Invite one manager per branch", "Business Verified badge"],
  },
];

function computeEighteenCutoff(todayIso: string): string {
  if (!todayIso) return "";
  const [yearStr, monthStr, dayStr] = todayIso.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!year || !month || !day) return "";
  const cutoff = new Date(year - 18, month - 1, day);
  const y = cutoff.getFullYear();
  const m = String(cutoff.getMonth() + 1).padStart(2, "0");
  const d = String(cutoff.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function cleanMobile(value: string): string {
  return value.replace(/[\s\-()]+/g, "").trim();
}

function hasIdOrBackup(docs: DocumentRecord[]): boolean {
  return docs.some(
    (doc) =>
      doc.document_category === "valid_id" ||
      doc.document_category === "backup_proof" ||
      !doc.document_category,
  );
}

function hasBusinessPaper(docs: DocumentRecord[]): boolean {
  return docs.some((doc) => doc.document_category === "business_paper");
}

export function RegisterForm() {
  const today = useToday();
  const {
    register,
    verifyInvitationCode,
    completeSocialProfile,
    downgradeToFarmer,
    submitRegistration,
    sendVerificationCode,
    updateVerificationContact,
    verifyLoginChallenge,
    resendVerificationCode,
    setUser,
  } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const [step, setStep] = useState<Step>(1);
  const [role, setRole] = useState<OnboardingRole | null>(null);
  const [isGoogleSignup, setIsGoogleSignup] = useState(false);
  const [skipVerification, setSkipVerification] = useState(false);

  // Manager invitation code state (Step 1)
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [invitationCode, setInvitationCode] = useState("");
  const [verifiedBranch, setVerifiedBranch] = useState<InvitationVerifyResponse["branch"] | null>(
    null,
  );
  const [verifyingInvite, setVerifyingInvite] = useState(false);

  // Step 2 (Account)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  // Step 3 (Personal)
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [phone, setPhone] = useState("");
  // Step 4 (Details)
  const [business, setBusiness] = useState<BusinessProfileFields>({});

  // Draft account + Step 5 (Documents)
  const [draftUser, setDraftUser] = useState<User | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<DocumentRecord[]>([]);
  const [useBackupProof, setUseBackupProof] = useState(false);
  const [idDocType, setIdDocType] = useState<string>(VALID_ID_TYPES[0]);
  const [idFile, setIdFile] = useState<File | null>(null);
  const [idFileInputKey, setIdFileInputKey] = useState(0);
  const [idNotes, setIdNotes] = useState("");
  const [uploadingId, setUploadingId] = useState(false);

  const [businessDocType, setBusinessDocType] = useState<string>("");
  const [businessFile, setBusinessFile] = useState<File | null>(null);
  const [businessFileInputKey, setBusinessFileInputKey] = useState(0);
  const [businessNotes, setBusinessNotes] = useState("");
  const [uploadingBusinessDoc, setUploadingBusinessDoc] = useState(false);
  const [downgrading, setDowngrading] = useState(false);
  const [removingDocId, setRemovingDocId] = useState<number | null>(null);

  // Step 6 (Verify)
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [destination, setDestination] = useState<{ email?: string | null; phone?: string | null }>(
    {},
  );
  const [verifyChannel, setVerifyChannel] = useState<VerificationChannel>("email");
  const [sentChannels, setSentChannels] = useState<Record<VerificationChannel, boolean>>({
    email: false,
    phone: false,
  });
  const [devCodes, setDevCodes] = useState<Partial<Record<VerificationChannel, string>>>({});
  const [verifyCode, setVerifyCode] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldowns, setCooldowns] = useState<Record<VerificationChannel, number>>({
    email: 0,
    phone: 0,
  });
  const [editingContact, setEditingContact] = useState(false);
  const [editedContact, setEditedContact] = useState("");
  const [savingContact, setSavingContact] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const maxBirthdate = computeEighteenCutoff(today);
  const businessPaperConfig = business.business_type
    ? BUSINESS_PAPER_REQUIREMENTS[business.business_type]
    : null;

  // Keep business paper select aligned with selected business_type.
  useEffect(() => {
    const firstRequired = businessPaperConfig?.documents[0];
    if (firstRequired && !businessPaperConfig.documents.includes(businessDocType)) {
      setBusinessDocType(firstRequired);
    }
  }, [businessPaperConfig, businessDocType]);

  // Resume draft onboarding (e.g. after Google OAuth callback or returning to finish Step 5/6).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const resume = params.get("resume");
    if (!resume) return;

    const draft = loadOnboardingDraft();
    if (!draft) return;

    const u = draft.user;
    setDraftUser(u);
    setRole((u.primary_role ?? u.role) as OnboardingRole);
    setEmail(u.email ?? "");
    setFirstName(u.first_name ?? "");
    setMiddleName(u.middle_name ?? "");
    setLastName(u.last_name ?? "");
    setBirthdate(u.birthdate ? u.birthdate.slice(0, 10) : "");
    setPhone(u.phone ?? "");
    setBusiness(businessProfileFromUser(u));
    setIsGoogleSignup(resume === "google" || draft.skipVerification);
    setSkipVerification(draft.skipVerification);

    if (draft.invitationCode) {
      setInvitationCode(draft.invitationCode);
      setShowInviteForm(true);
    }
    if (draft.challengeToken) {
      setChallengeToken(draft.challengeToken);
    }
    if (draft.destination) {
      setDestination(draft.destination);
    }
    if (draft.codes) {
      setDevCodes(draft.codes);
    }

    if (draft.nextStep === "personal") {
      setStep(3);
    } else if (draft.nextStep === "verify") {
      setStep(6);
    } else {
      setStep(5);
    }

    // Load any already-uploaded documents for this draft account.
    void meRequest()
      .then((fresh) => {
        if (fresh.documents) setUploadedDocs(fresh.documents);
      })
      .catch(() => undefined);
  }, []);

  // 60-second resend countdown timer.
  useEffect(() => {
    if (cooldowns.email <= 0 && cooldowns.phone <= 0) return;

    const timer = window.setInterval(() => {
      setCooldowns((current) => ({
        email: Math.max(0, current.email - 1),
        phone: Math.max(0, current.phone - 1),
      }));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [cooldowns.email, cooldowns.phone]);

  function selectPublicRole(value: PublicSignupRole) {
    setRole(value);
    setShowInviteForm(false);
    setVerifiedBranch(null);
    setError(null);
  }

  function updateBusiness(key: BusinessFieldKey, value: string) {
    setBusiness((current) => ({ ...current, [key]: value }));
  }

  async function handleVerifyInvite() {
    if (!invitationCode.trim()) {
      setError("Enter the invitation code from your business owner.");
      return;
    }

    setVerifyingInvite(true);
    setError(null);
    setNotice(null);
    try {
      const response = await verifyInvitationCode(invitationCode.trim());
      setVerifiedBranch(response.branch);
      setRole("manager");
      setNotice(
        `Invitation verified for ${response.branch.name}${response.branch.business_name ? ` (${response.branch.business_name})` : ""}.`,
      );
    } catch (reason: unknown) {
      setVerifiedBranch(null);
      setError(getErrorMessage(reason));
    } finally {
      setVerifyingInvite(false);
    }
  }

  function validateStep(current: Step): string | null {
    if (current === 1) {
      if (!role) return "Choose how you are registering, or enter an invitation code.";
      if (role === "manager" && !verifiedBranch) {
        return "Verify your invitation code before continuing.";
      }
      return null;
    }

    if (current === 2 && !isGoogleSignup) {
      if (!email.trim()) return "Email address is required.";
      if (password.length < 8) return "Password must be at least 8 characters.";
      if (password !== confirm) return "Passwords do not match.";
      return null;
    }

    if (current === 3) {
      if (!firstName.trim() || !lastName.trim()) {
        return "Enter your first and last name as shown on your valid ID.";
      }
      if (!birthdate) return "Birthday is required.";
      const cutoff =
        maxBirthdate || computeEighteenCutoff(new Date().toISOString().slice(0, 10));
      if (cutoff && birthdate > cutoff) {
        return "You must be 18 or older to create an account.";
      }
      if (!PH_MOBILE_REGEX.test(cleanMobile(phone))) {
        return "Enter a Philippine mobile number, for example 0917 123 4567.";
      }
      return null;
    }
    if (current === 4 && role !== "manager") {
      if (role === "business_owner" && !isBusinessOwnerProfileComplete(business)) {
        return "Complete your company name, business type, registration number, TIN, and full company address.";
      }
      if ((role === "buyer" || role === "farmer") && !isAddressComplete(business)) {
        return role === "buyer"
          ? "Complete your full delivery address."
          : "Complete your full farm location address.";
      }
      return null;
    }

    return null;
  }

  function buildDetailsPayload(): BusinessProfileFields & PersonalAddressFields {
    if (role === "manager") return {};
    if (role === "business_owner") return businessProfilePayload(business);
    const address = {
      personal_street: business.street?.trim() || null,
      personal_barangay: business.barangay?.trim() || null,
      personal_city_municipality: business.city_municipality?.trim() || null,
      personal_province: business.province?.trim() || null,
      personal_region: business.region?.trim() || null,
      personal_postal_code: business.postal_code?.trim() || null,
    };
    if (role === "farmer") {
      return {
        ...address,
        farm_name: business.farm_name?.trim() || null,
      };
    }
    return address;
  }

  async function saveDraftAndGoToDocuments() {
    if (!role) return;

    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      if (isGoogleSignup) {
        const response = await completeSocialProfile({
          role,
          invitation_code: role === "manager" ? invitationCode.trim() : undefined,
          first_name: firstName.trim(),
          middle_name: middleName.trim() || undefined,
          last_name: lastName.trim(),
          birthdate,
          phone: cleanMobile(phone),
          ...buildDetailsPayload(),
        });

        if (response.user) {
          setDraftUser(response.user);
          saveOnboardingDraft({
            user: response.user,
            nextStep: "documents",
            skipVerification: true,
            invitationCode: role === "manager" ? invitationCode.trim() : undefined,
          });
        }
        setSkipVerification(true);
        setStep(5);
        return;
      }

      const response = await register({
        role,
        invitation_code: role === "manager" ? invitationCode.trim() : undefined,
        first_name: firstName.trim(),
        middle_name: middleName.trim() || undefined,
        last_name: lastName.trim(),
        birthdate,
        email: email.trim(),
        phone: cleanMobile(phone),
        password,
        password_confirmation: confirm,
        ...buildDetailsPayload(),
      });

      if (!response.user) {
        setError("We could not save your account details. Please try again.");
        return;
      }

      setDraftUser(response.user);
      setChallengeToken(response.challenge_token ?? null);
      setDestination(response.destination ?? { email: response.user.email, phone: response.user.phone });
      setSkipVerification(Boolean(response.skip_verification));

      saveOnboardingDraft({
        user: response.user,
        nextStep: "documents",
        skipVerification: Boolean(response.skip_verification),
        challengeToken: response.challenge_token,
        channels: response.channels,
        destination: response.destination,
        invitationCode: role === "manager" ? invitationCode.trim() : undefined,
      });

      setStep(5);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  function validateFileSelection(file: File | null): string | null {
    if (!file) return "Choose a JPG, PNG, WebP, or PDF file to upload.";
    if (file.size > MAX_FILE_BYTES) return "Each document must be 5 MB or smaller.";
    return null;
  }

  async function uploadSelectedId(file: File): Promise<DocumentRecord> {
    if (!draftUser) {
      throw new Error("Your registration session expired. Please sign in to resume uploading documents.");
    }
    const category: DocumentCategory = useBackupProof ? "backup_proof" : "valid_id";
    const created = await createDocument({
      user_id: draftUser.id,
      challenge_token: challengeToken ?? undefined,
      document_type: idDocType,
      document_category: category,
      notes: idNotes.trim() || undefined,
      file,
    });
    setUploadedDocs((current) => [...current, created]);
    setIdFile(null);
    setIdNotes("");
    setIdFileInputKey((k) => k + 1);
    return created;
  }

  async function uploadSelectedBusinessDoc(file: File): Promise<DocumentRecord> {
    if (!draftUser) {
      throw new Error("Your registration session expired. Please sign in to resume uploading documents.");
    }
    const created = await createDocument({
      user_id: draftUser.id,
      challenge_token: challengeToken ?? undefined,
      document_type: businessDocType || "Business Registration Document",
      document_category: "business_paper",
      notes: businessNotes.trim() || undefined,
      file,
    });
    setUploadedDocs((current) => [...current, created]);
    setBusinessFile(null);
    setBusinessNotes("");
    setBusinessFileInputKey((k) => k + 1);
    return created;
  }

  async function handleNext() {
    const problem = validateStep(step);
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setNotice(null);

    if (step === 1) {
      setStep(isGoogleSignup ? 3 : 2);
      return;
    }

    if (step === 2) {
      setStep(3);
      return;
    }

    if (step === 3) {
      // Managers skip Step 4 (branch & business come from the invitation code).
      if (role === "manager") {
        await saveDraftAndGoToDocuments();
        return;
      }
      setStep(4);
      return;
    }

    if (step === 4) {
      await saveDraftAndGoToDocuments();
      return;
    }

    if (step === 5) {
      let currentDocs = [...uploadedDocs];

      // Auto-upload any file currently selected in the picker before checking requirements.
      if (idFile) {
        const fileProblem = validateFileSelection(idFile);
        if (fileProblem) {
          setError(fileProblem);
          return;
        }
        setLoading(true);
        try {
          const created = await uploadSelectedId(idFile);
          currentDocs = [...currentDocs, created];
        } catch (reason: unknown) {
          setError(getErrorMessage(reason));
          setLoading(false);
          return;
        }
        setLoading(false);
      }

      if (role === "business_owner" && businessFile) {
        const fileProblem = validateFileSelection(businessFile);
        if (fileProblem) {
          setError(fileProblem);
          return;
        }
        setLoading(true);
        try {
          const created = await uploadSelectedBusinessDoc(businessFile);
          currentDocs = [...currentDocs, created];
        } catch (reason: unknown) {
          setError(getErrorMessage(reason));
          setLoading(false);
          return;
        }
        setLoading(false);
      }

      if (!hasIdOrBackup(currentDocs)) {
        setError("Upload at least 1 valid ID (or backup proof) to continue.");
        return;
      }
      if (role === "business_owner" && !hasBusinessPaper(currentDocs)) {
        setError(
          'Upload your business papers, or press "I don\'t have these papers yet" to start as a Farmer / Seller.',
        );
        return;
      }

      if (skipVerification) {
        await handleFinalSubmitWithoutOtp();
        return;
      }

      setStep(6);
    }
  }

  function handleBack() {
    setError(null);
    setNotice(null);

    if (step === 6) {
      setStep(5);
      return;
    }
    if (step === 5) {
      if (isGoogleSignup) {
        setStep(role === "manager" ? 3 : 4);
      }
      return;
    }
    if (step === 4) {
      setStep(3);
      return;
    }
    if (step === 3) {
      setStep(isGoogleSignup ? 1 : 2);
      return;
    }
    if (step === 2) {
      setStep(1);
    }
  }

  async function handleUploadIdDocument() {
    const problem = validateFileSelection(idFile);
    if (problem || !idFile) {
      setError(problem ?? "Choose a JPG, PNG, WebP, or PDF file to upload.");
      return;
    }

    setUploadingId(true);
    setError(null);
    setNotice(null);
    try {
      const created = await uploadSelectedId(idFile);
      setNotice(`${created.document_type} uploaded.`);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setUploadingId(false);
    }
  }

  async function handleUploadBusinessDocument() {
    const problem = validateFileSelection(businessFile);
    if (problem || !businessFile) {
      setError(problem ?? "Choose a JPG, PNG, WebP, or PDF file to upload.");
      return;
    }

    setUploadingBusinessDoc(true);
    setError(null);
    setNotice(null);
    try {
      const created = await uploadSelectedBusinessDoc(businessFile);
      setNotice(`${created.document_type} uploaded.`);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setUploadingBusinessDoc(false);
    }
  }

  async function handleRemoveDocument(docId: number) {
    setRemovingDocId(docId);
    setError(null);
    try {
      await deleteDocument(docId);
      setUploadedDocs((current) => current.filter((doc) => doc.id !== docId));
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setRemovingDocId(null);
    }
  }

  async function handleNoPapersYet() {
    setDowngrading(true);
    setError(null);
    setNotice(null);
    try {
      const response = await downgradeToFarmer();
      setRole("farmer");
      if (response.user) {
        setDraftUser(response.user);
      }
      setNotice(
        "You can start as a Farmer / Seller with your valid ID and add your business papers later.",
      );
      toast({
        title: "Switched to Farmer / Seller",
        description:
          "You can start as a Farmer / Seller with your valid ID and add your business papers later.",
        variant: "info",
      });
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setDowngrading(false);
    }
  }

  async function handleFinalSubmitWithoutOtp() {
    setLoading(true);
    setError(null);
    try {
      const response = await submitRegistration();
      clearOnboardingDraft();
      if (response.user) {
        setUser(response.user);
      }
      toast({
        title: "Account submitted",
        description:
          "Your documents are being checked. We will notify you when your account is approved.",
        variant: "success",
      });
      router.replace(role === "manager" ? "/profile" : "/dashboard");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  async function handleSendCode(targetChannel: VerificationChannel, isResend = false) {
    if (!challengeToken) {
      setError("Your verification session expired. Sign in to resume verification.");
      return;
    }

    setSendingCode(true);
    setError(null);
    setNotice(null);
    try {
      const response = isResend
        ? await resendVerificationCode({ challenge_token: challengeToken, channel: targetChannel })
        : await sendVerificationCode({ challenge_token: challengeToken, channel: targetChannel });

      setSentChannels((current) => ({ ...current, [targetChannel]: true }));
      if (response.destination) setDestination(response.destination);
      if (response.codes) setDevCodes((current) => ({ ...current, ...response.codes }));
      setCooldowns((current) => ({
        ...current,
        [targetChannel]: response.resend_wait_seconds ?? DEFAULT_RESEND_SECONDS,
      }));
      setNotice(response.message);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSendingCode(false);
    }
  }

  async function handleUpdateContact() {
    if (!challengeToken || !editedContact.trim()) return;

    setSavingContact(true);
    setError(null);
    setNotice(null);
    try {
      const response = await updateVerificationContact({
        challenge_token: challengeToken,
        channel: verifyChannel,
        value: editedContact.trim(),
      });
      setSentChannels((current) => ({ ...current, [verifyChannel]: true }));
      if (response.destination) setDestination(response.destination);
      if (response.codes) setDevCodes((current) => ({ ...current, ...response.codes }));
      setCooldowns((current) => ({
        ...current,
        [verifyChannel]: response.resend_wait_seconds ?? DEFAULT_RESEND_SECONDS,
      }));
      setEditingContact(false);
      setEditedContact("");
      setVerifyCode("");
      setNotice(response.message);
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSavingContact(false);
    }
  }

  async function handleVerifyAndSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== 6) {
      await handleNext();
      return;
    }

    if (!challengeToken) {
      setError("Your verification session expired. Please sign in to continue.");
      return;
    }
    if (!verifyCode.trim()) {
      setError("Enter the verification code sent to your chosen contact.");
      return;
    }

    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const response = await verifyLoginChallenge({
        challenge_token: challengeToken,
        channel: verifyChannel,
        code: verifyCode.trim(),
        auto_submit: true,
      });

      clearOnboardingDraft();
      if (response.user) {
        setUser(response.user);
      }

      toast({
        title: "Account submitted",
        description:
          "Your documents are being checked. We will notify you when your account is approved.",
        variant: "success",
      });
      router.replace(role === "manager" ? "/profile" : "/dashboard");
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  const activeIdChoices = useBackupProof ? BACKUP_PROOF_TYPES : VALID_ID_TYPES;
  const currentChannelSent = sentChannels[verifyChannel];
  const currentCooldown = cooldowns[verifyChannel];

  return (
    <form onSubmit={handleVerifyAndSubmit} className="space-y-5">
      <ol className="grid grid-cols-6 gap-1" aria-label="Registration steps">
        {STEPS.map(({ value, label }) => {
          const isSkipped =
            (value === 4 && role === "manager") ||
            (value === 2 && isGoogleSignup) ||
            (value === 6 && skipVerification);
          const active = step === value;
          const done = step > value && !isSkipped;

          return (
            <li key={label} aria-current={active ? "step" : undefined}>
              <span
                className={cn(
                  "mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold transition",
                  isSkipped
                    ? "bg-stone-100 text-stone-300 line-through"
                    : done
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
                  "mt-1 block text-center text-[9px] font-semibold uppercase tracking-wide",
                  isSkipped
                    ? "text-stone-300"
                    : active
                      ? "text-brand-700"
                      : done
                        ? "text-stone-600"
                        : "text-stone-400",
                )}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {/* STEP 1: WHO */}
      {step === 1 ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Who are you?</h2>
            <p className="mt-1 text-xs text-stone-500">
              Pick the card that describes how you will use CropDirect.
            </p>
          </div>

          <div className="grid gap-2.5">
            {roleOptions.map((option) => {
              const Icon = option.icon;
              const selected = role === option.value && !showInviteForm;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => selectPublicRole(option.value)}
                  className={cn(
                    "rounded-xl border p-3.5 text-left transition",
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
                  <span className="mt-1 block text-xs text-stone-600">{option.description}</span>
                  <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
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

          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
            <button
              type="button"
              onClick={() => {
                setShowInviteForm((current) => !current);
                setError(null);
              }}
              className="text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              {showInviteForm ? "Hide invitation code" : "I have an invitation code (for Managers)"}
            </button>

            {showInviteForm ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs text-stone-500">
                  Managers join through a code created by their Business Owner. Step 4 is skipped automatically.
                </p>
                <div className="flex gap-2">
                  <Input
                    value={invitationCode}
                    onChange={(event) => {
                      setInvitationCode(event.target.value.toUpperCase());
                      setVerifiedBranch(null);
                    }}
                    placeholder="Enter invitation code"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={verifyingInvite}
                    onClick={handleVerifyInvite}
                  >
                    Verify
                  </Button>
                </div>
                {verifiedBranch ? (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-brand-700">
                    <CheckCircle size={14} />
                    Branch: {verifiedBranch.name}
                    {verifiedBranch.business_name ? ` · ${verifiedBranch.business_name}` : ""}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* STEP 2: ACCOUNT */}
      {step === 2 ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Set up your account</h2>
            <p className="mt-1 text-xs text-stone-500">
              Use a real email you can open, or sign up with Google to skip Step 6 verification.
            </p>
          </div>

          <SocialSignIn
            mode="register"
            role={role ?? undefined}
            invitationCode={role === "manager" ? invitationCode : undefined}
            nextPath={role === "manager" ? "/profile" : "/dashboard"}
          />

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
            <Field label="Password" hint="At least 8 characters" required>
              <Input
                type="password"
                required
                minLength={8}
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
                minLength={8}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
              />
            </Field>
          </div>
        </div>
      ) : null}

      {/* STEP 3: PERSONAL */}
      {step === 3 ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Personal information</h2>
            <p className="mt-1 text-xs text-stone-500">
              Enter your name exactly as written on your valid ID. You must be 18 or older.
            </p>
          </div>

          {isGoogleSignup ? (
            <Field label="Account type" required>
              <Select
                value={role ?? "buyer"}
                onChange={(event) => setRole(event.target.value as OnboardingRole)}
              >
                <option value="buyer">Buyer / Bidder</option>
                <option value="farmer">Farmer / Seller</option>
                <option value="business_owner">Business Owner</option>
                {invitationCode ? <option value="manager">Manager (Invited)</option> : null}
              </Select>
            </Field>
          ) : null}

          <PersonalNameFields
            firstName={firstName}
            middleName={middleName}
            lastName={lastName}
            setFirstName={setFirstName}
            setMiddleName={setMiddleName}
            setLastName={setLastName}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Birthday" hint="Must be 18 or older" required>
              <Input
                type="date"
                required
                value={birthdate}
                max={maxBirthdate || undefined}
                onChange={(event) => setBirthdate(event.target.value)}
                autoComplete="bday"
              />
            </Field>
            <Field
              label="Mobile number"
              hint="Philippine format: 0917 123 4567 or +63917 123 4567"
              required
            >
              <Input
                type="tel"
                required
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="0917 123 4567"
                autoComplete="tel"
              />
            </Field>
          </div>
        </div>
      ) : null}

      {/* STEP 4: DETAILS */}
      {step === 4 && role && role !== "manager" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-4">
            <BusinessFields
              values={business}
              onChange={updateBusiness}
              required
              mode={role}
            />
          </div>
          {role === "business_owner" && business.business_type === "Farm Group / Association" ? (
            <p className="rounded-xl bg-amber-50/80 p-3 text-xs leading-5 text-amber-900">
              Unregistered farm groups without DTI, SEC, or CDA papers can start as a{" "}
              <span className="font-semibold">Farmer / Seller</span> using the leader&apos;s valid ID
              and upgrade later.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* STEP 5: DOCUMENTS */}
      {step === 5 ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Upload your documents</h2>
            <p className="mt-1 text-xs text-stone-500">
              {role === "business_owner"
                ? "Upload at least 1 valid ID plus the business papers for your business type."
                : "Upload at least 1 valid ID (or backup proof if you do not have a government ID)."}
            </p>
          </div>

          {/* Valid ID / Backup Proof Section */}
          <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-stone-900">
                {useBackupProof ? "Backup proof of identity" : "Valid ID (at least 1)"}
              </p>
              <button
                type="button"
                onClick={() => {
                  const next = !useBackupProof;
                  setUseBackupProof(next);
                  setIdDocType(next ? BACKUP_PROOF_TYPES[0] : VALID_ID_TYPES[0]);
                  setError(null);
                }}
                className="text-xs font-semibold text-brand-700 hover:text-brand-800"
              >
                {useBackupProof ? "Use a valid ID instead" : "No valid ID? Send backup proof"}
              </button>
            </div>

            {useBackupProof ? (
              <p className="text-xs text-stone-500">
                If you do not have a standard government ID, upload a barangay certification, farmer
                registration ID (such as RSBSA), or a selfie holding your supporting document. An
                admin will review it.
              </p>
            ) : null}

            <Field label={useBackupProof ? "Backup proof type" : "Valid ID type"} required>
              <Select value={idDocType} onChange={(event) => setIdDocType(event.target.value)}>
                {activeIdChoices.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Upload file"
              hint="JPG, PNG, WebP, or PDF (max 5 MB). Clicking Continue also uploads a selected file."
              required
            >
              <Input
                key={idFileInputKey}
                type="file"
                accept={ACCEPTED_FILE_TYPES}
                onChange={(event) => {
                  setIdFile(event.target.files?.[0] ?? null);
                  setError(null);
                }}
              />
            </Field>

            <Field label="Reference number or note" hint="Optional">
              <Input
                value={idNotes}
                onChange={(event) => setIdNotes(event.target.value)}
                placeholder="Optional ID number or note"
              />
            </Field>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={uploadingId}
              disabled={!idFile}
              onClick={handleUploadIdDocument}
            >
              Upload {useBackupProof ? "backup proof" : "valid ID"}
            </Button>
          </div>

          {/* Business Papers Section (Business Owner only) */}
          {role === "business_owner" ? (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-amber-950">
                    Business papers ({business.business_type || "Registered business"})
                  </p>
                  {businessPaperConfig ? (
                    <p className="mt-1 text-xs text-amber-900">
                      Required for {businessPaperConfig.agency}:{" "}
                      {businessPaperConfig.documents.join(", ")}.
                    </p>
                  ) : null}
                </div>
              </div>

              <Field label="Business paper type" required>
                <Select
                  value={businessDocType}
                  onChange={(event) => setBusinessDocType(event.target.value)}
                >
                  {(businessPaperConfig?.documents ?? [
                    "Government Registration Certificate",
                    "BIR Form 1901 / 1903",
                    "Barangay and Mayor's Permit",
                  ]).map((paper) => (
                    <option key={paper} value={paper}>
                      {paper}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Upload business paper" hint="JPG, PNG, WebP, or PDF (max 5 MB)" required>
                <Input
                  key={businessFileInputKey}
                  type="file"
                  accept={ACCEPTED_FILE_TYPES}
                  onChange={(event) => {
                    setBusinessFile(event.target.files?.[0] ?? null);
                    setError(null);
                  }}
                />
              </Field>

              <Field label="Reference / document note" hint="Optional">
                <Input
                  value={businessNotes}
                  onChange={(event) => setBusinessNotes(event.target.value)}
                  placeholder="Optional certificate number"
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={uploadingBusinessDoc}
                  disabled={!businessFile}
                  onClick={handleUploadBusinessDocument}
                >
                  Upload business paper
                </Button>
                <button
                  type="button"
                  disabled={downgrading}
                  onClick={handleNoPapersYet}
                  className="text-xs font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700 disabled:opacity-50"
                >
                  {downgrading ? "Switching…" : "I don't have these papers yet"}
                </button>
              </div>
            </div>
          ) : null}

          {/* Uploaded Documents List */}
          {uploadedDocs.length > 0 ? (
            <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50/40 p-3.5">
              <p className="text-xs font-semibold text-brand-900">
                Uploaded documents ({uploadedDocs.length})
              </p>
              <ul className="space-y-2">
                {uploadedDocs.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs shadow-sm"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-stone-800">
                        {doc.document_type}
                      </span>
                      <span className="block truncate text-[11px] text-stone-500">
                        {doc.original_name || "Saved record"}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={removingDocId === doc.id}
                      onClick={() => handleRemoveDocument(doc.id)}
                      className="shrink-0 text-[11px] font-semibold text-red-600 hover:text-red-700 disabled:opacity-50"
                    >
                      {removingDocId === doc.id ? "Removing…" : "Remove"}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Privacy Notice (Section 5.6) */}
          <p className="flex items-start gap-2 rounded-xl bg-stone-50 p-3 text-[11px] leading-5 text-stone-600">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand-600" />
            Privacy notice: Your IDs and business papers are collected solely to verify your
            account. Only the admin and admin assistant can view them — buyers and other users never
            see them.
          </p>
        </div>
      ) : null}

      {/* STEP 6: VERIFY */}
      {step === 6 ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Verify your contact</h2>
            <p className="mt-1 text-xs text-stone-500">
              Choose one way to verify — email or mobile number. Either one is enough for everything.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => {
                setVerifyChannel("email");
                setVerifyCode("");
                setEditingContact(false);
                setError(null);
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition",
                verifyChannel === "email"
                  ? "bg-white text-stone-900 shadow-sm"
                  : "text-stone-500 hover:text-stone-700",
              )}
            >
              <Mail size={14} /> Email
            </button>
            <button
              type="button"
              onClick={() => {
                setVerifyChannel("phone");
                setVerifyCode("");
                setEditingContact(false);
                setError(null);
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition",
                verifyChannel === "phone"
                  ? "bg-white text-stone-900 shadow-sm"
                  : "text-stone-500 hover:text-stone-700",
              )}
            >
              <Phone size={14} /> Mobile number
            </button>
          </div>

          <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-stone-600">
                {verifyChannel === "email" ? "Email:" : "Mobile:"}{" "}
                <span className="font-semibold text-stone-900">
                  {verifyChannel === "email"
                    ? (destination.email ?? email)
                    : (destination.phone ?? phone)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingContact((current) => !current);
                  setEditedContact("");
                  setError(null);
                }}
                className="font-semibold text-brand-700 hover:text-brand-800"
              >
                {editingContact ? "Cancel" : "Change email / number"}
              </button>
            </div>

            {editingContact ? (
              <div className="flex gap-2">
                <Input
                  type={verifyChannel === "email" ? "email" : "tel"}
                  value={editedContact}
                  onChange={(event) => setEditedContact(event.target.value)}
                  placeholder={verifyChannel === "email" ? "correct@email.com" : "0917 123 4567"}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={savingContact}
                  disabled={!editedContact.trim()}
                  onClick={handleUpdateContact}
                >
                  Save &amp; send
                </Button>
              </div>
            ) : null}

            {!currentChannelSent ? (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                className="w-full"
                loading={sendingCode}
                onClick={() => handleSendCode(verifyChannel, false)}
              >
                Send verification code to {verifyChannel === "email" ? "email" : "mobile"}
              </Button>
            ) : (
              <Field
                label="Verification code"
                hint="Code works for 10 minutes. Up to 5 tries."
                required
              >
                <div className="space-y-1.5">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={currentCooldown > 0 || sendingCode}
                      onClick={() => handleSendCode(verifyChannel, true)}
                      className="text-[11px] font-semibold text-brand-700 hover:text-brand-800 disabled:cursor-not-allowed disabled:text-stone-400"
                    >
                      {currentCooldown > 0 ? `Resend in ${currentCooldown}s` : "Resend code"}
                    </button>
                  </div>
                  <Input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="6-digit code"
                    value={verifyCode}
                    onChange={(event) => setVerifyCode(event.target.value)}
                  />
                  {devCodes[verifyChannel] ? (
                    <p className="text-[11px] text-stone-400">
                      Dev code: {devCodes[verifyChannel]}
                    </p>
                  ) : null}
                </div>
              </Field>
            )}
          </div>
        </div>
      ) : null}

      {/* Navigation Buttons */}
      <div className="flex items-center gap-3">
        {step > 1 && !(step === 5 && !isGoogleSignup) ? (
          <Button type="button" variant="outline" size="lg" onClick={handleBack} disabled={loading}>
            <ArrowLeft size={16} /> Back
          </Button>
        ) : null}

        {step < 5 ? (
          <Button type="button" size="lg" className="flex-1" loading={loading} onClick={handleNext}>
            Continue
            {!loading ? <ArrowRight size={16} /> : null}
          </Button>
        ) : step === 5 ? (
          <Button type="button" size="lg" className="flex-1" loading={loading} onClick={handleNext}>
            {skipVerification ? "Submit for approval" : "Continue to verify"}
            {!loading ? <ArrowRight size={16} /> : null}
          </Button>
        ) : (
          <Button
            type="submit"
            size="lg"
            className="flex-1"
            loading={loading}
            disabled={!currentChannelSent || !verifyCode.trim()}
          >
            Verify &amp; submit account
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