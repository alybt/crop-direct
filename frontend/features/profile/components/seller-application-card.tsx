"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  requestBusinessUpgradeRequest,
  resubmitAccountVerification,
} from "@/shared/api/auth";
import { createDocument } from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import {
  BUSINESS_PAPER_REQUIREMENTS,
  BUSINESS_REGISTRATION_LABELS,
  BUSINESS_TYPES,
  TRUST_BADGE_LABELS,
} from "@/shared/constants";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import type { User } from "@/shared/types";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { ArrowRight, Building, ShieldCheck } from "@/shared/ui/icons";

const ACCEPTED_FILE_TYPES = ".jpg,.jpeg,.png,.webp,.pdf";
const MAX_FILE_BYTES = 5 * 1024 * 1024;

type UserWithUpgrade = User & { upgrade_requested?: boolean };

export function SellerApplicationCard() {
  const { user, setUser, refresh } = useAuth();
  const { toast } = useToast();

  const [resubmitting, setResubmitting] = useState(false);
  const [resubmitError, setResubmitError] = useState<string | null>(null);

  // Farmer -> Business Owner one-way upgrade modal
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [unregisteredGroup, setUnregisteredGroup] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [businessType, setBusinessType] = useState<string>(BUSINESS_TYPES[0]);
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [tin, setTin] = useState("");
  const [paperType, setPaperType] = useState<string>("");
  const [paperFile, setPaperFile] = useState<File | null>(null);
  const [paperNotes, setPaperNotes] = useState("");
  const [upgrading, setUpgrading] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  const paperConfig = BUSINESS_PAPER_REQUIREMENTS[businessType];

  useEffect(() => {
    if (unregisteredGroup) {
      setPaperType("Barangay Farm Certification / Association Proof");
    } else if (paperConfig?.documents[0]) {
      setPaperType(paperConfig.documents[0]);
    }
  }, [unregisteredGroup, paperConfig]);

  if (!user || user.role === "admin" || user.role === "assistant" || user.primary_role === "business_owner") return null;

  const currentUser = user as UserWithUpgrade;
  const isApproved =
    currentUser.verification === "approved" || currentUser.verification === "verified";
  const isRejected = currentUser.verification === "rejected";
  const rejectionReason = currentUser.verification_reason ?? currentUser.seller_rejection_reason;

  async function handleResubmit() {
    if (resubmitting) return;
    setResubmitting(true);
    setResubmitError(null);
    try {
      const updated = await resubmitAccountVerification();
      setUser(updated);
      toast({
        title: "Resubmitted for review",
        description: "An administrator will review your updated documents shortly.",
        variant: "success",
      });
    } catch (reason: unknown) {
      setResubmitError(getErrorMessage(reason));
    } finally {
      setResubmitting(false);
    }
  }

  async function handleUpgradeSubmit() {
    if (!companyName.trim()) {
      setUpgradeError(
        unregisteredGroup ? "Enter your farm group name." : "Enter your company name.",
      );
      return;
    }
    if (!unregisteredGroup && (!registrationNumber.trim() || !tin.trim())) {
      setUpgradeError("Enter both your registration number and TIN.");
      return;
    }
    if (!paperFile) {
      setUpgradeError("Upload your supporting document (JPG, PNG, WebP, or PDF up to 5 MB).");
      return;
    }
    if (paperFile.size > MAX_FILE_BYTES) {
      setUpgradeError("Document must be 5 MB or smaller.");
      return;
    }

    setUpgrading(true);
    setUpgradeError(null);
    try {
      await createDocument({
        user_id: currentUser.id,
        document_type: paperType || "Business Paper",
        document_category: unregisteredGroup ? "alternative_proof" : "business_paper",
        notes: paperNotes.trim() || undefined,
        file: paperFile,
      });

      const response = await requestBusinessUpgradeRequest({
        company_name: companyName.trim(),
        farm_name: currentUser.farm_name ?? undefined,
        unregistered_group: unregisteredGroup,
        ...(unregisteredGroup
          ? {}
          : {
              business_type: businessType,
              registration_number: registrationNumber.trim(),
              tin: tin.trim(),
            }),
      });

      if (response.user) {
        setUser(response.user);
      } else {
        await refresh();
      }

      setUpgradeOpen(false);
      setPaperFile(null);
      setPaperNotes("");
      toast({
        title: "Upgrade request sent",
        description:
          "An administrator or admin assistant will review your papers. Approval creates your first branch. Selling requires separate approval.",
        variant: "success",
      });
    } catch (reason: unknown) {
      setUpgradeError(getErrorMessage(reason));
    } finally {
      setUpgrading(false);
    }
  }

  // 1. Rejected account (any role): show reason and quick Resubmit button
  if (isRejected) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Verification rejected</CardTitle>
          <Badge tone="red" dot>
            Rejected
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          {rejectionReason ? <Alert tone="error">{rejectionReason}</Alert> : null}
          <p className="text-xs leading-5 text-stone-600">
            Upload your corrected document under <strong>Verification documents</strong>, then press
            Resubmit for review.
          </p>
          {resubmitError ? <Alert tone="error">{resubmitError}</Alert> : null}
          <Button size="sm" onClick={handleResubmit} loading={resubmitting}>
            Resubmit for review
          </Button>
        </CardContent>
      </Card>
    );
  }

  // 2. Approved Business Owner: show multi-branch status & link to Branches
  if (currentUser.role === "business_owner" && isApproved) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building size={16} className="text-brand-700" />
            Multi-branch business
          </CardTitle>
          {currentUser.trust_badge ? (
            <Badge tone="emerald" dot>
              {TRUST_BADGE_LABELS[currentUser.trust_badge]}
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-stone-600">
          <p>
            Manage your branches, generate manager invitation codes, and approve incoming branch
            managers.
          </p>
          <Link
            href="/branches"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            Open branches <ArrowRight size={13} />
          </Link>
        </CardContent>
      </Card>
    );
  }

  // 3. Approved Solo Farmer / Seller: one-way upgrade to "with managers / branches" mode
  if (currentUser.role === "farmer" && isApproved) {
    return (
      <>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building size={16} className="text-brand-700" />
              Add managers / branches
            </CardTitle>
            <Badge tone={currentUser.upgrade_requested ? "amber" : "stone"} dot>
              {currentUser.upgrade_requested ? "Upgrade pending" : "Solo Farmer"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {currentUser.upgrade_requested ? (
              <Alert tone="info" title="Upgrade under review">
                Your papers are being checked. You can keep selling as a Farmer while waiting —
                once approved, your farm becomes Branch 1 and you can invite managers.
              </Alert>
            ) : (
              <>
                {rejectionReason ? (
                  <Alert tone="warning" title="Previous upgrade note">
                    {rejectionReason}
                  </Alert>
                ) : null}
                <p className="text-xs leading-5 text-stone-600">
                  Growing your operation? Upgrade to <strong>Business Owner</strong> mode to create
                  branches and invite managers. This upgrade is permanent and turns your current
                  farm into Branch 1.
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    setCompanyName(currentUser.company_name ?? currentUser.farm_name ?? "");
                    setUpgradeError(null);
                    setUpgradeOpen(true);
                  }}
                >
                  <ShieldCheck size={14} /> Upgrade to Business Owner
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <Modal
          open={upgradeOpen}
          onClose={() => setUpgradeOpen(false)}
          title="Upgrade to Business Owner"
          description="Turn your farm into Branch 1 and unlock branch manager invitations. This upgrade is one-way."
          footer={
            <>
              <Button variant="outline" onClick={() => setUpgradeOpen(false)} disabled={upgrading}>
                Cancel
              </Button>
              <Button onClick={handleUpgradeSubmit} loading={upgrading}>
                Submit upgrade request
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {upgradeError ? <Alert tone="error">{upgradeError}</Alert> : null}

            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setUnregisteredGroup(false);
                  setUpgradeError(null);
                }}
                className={
                  !unregisteredGroup
                    ? "rounded-lg bg-white px-3 py-2 text-stone-900 shadow-sm"
                    : "rounded-lg px-3 py-2 text-stone-500 hover:text-stone-700"
                }
              >
                Registered business
              </button>
              <button
                type="button"
                onClick={() => {
                  setUnregisteredGroup(true);
                  setUpgradeError(null);
                }}
                className={
                  unregisteredGroup
                    ? "rounded-lg bg-white px-3 py-2 text-stone-900 shadow-sm"
                    : "rounded-lg px-3 py-2 text-stone-500 hover:text-stone-700"
                }
              >
                Unregistered farm group
              </button>
            </div>

            <Field
              label={unregisteredGroup ? "Farm group / association name" : "Company name"}
              required
            >
              <Input
                required
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                placeholder={
                  unregisteredGroup ? "e.g., Sanito Growers Group" : "e.g., Sibugay Crop Trading"
                }
              />
            </Field>

            {!unregisteredGroup ? (
              <>
                <Field label="Business type" required>
                  <Select
                    value={businessType}
                    onChange={(event) => setBusinessType(event.target.value)}
                  >
                    {BUSINESS_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label={
                      BUSINESS_REGISTRATION_LABELS[businessType] ?? "Registration number"
                    }
                    required
                  >
                    <Input
                      required
                      value={registrationNumber}
                      onChange={(event) => setRegistrationNumber(event.target.value)}
                      placeholder="Registration number"
                    />
                  </Field>
                  <Field label="TIN" required>
                    <Input
                      required
                      value={tin}
                      onChange={(event) => setTin(event.target.value)}
                      placeholder="123-456-789-000"
                    />
                  </Field>
                </div>
              </>
            ) : (
              <Alert tone="info" title="ID Verified badge">
                Unregistered farm groups can still manage branches after admin review and keep the{" "}
                <strong>ID Verified</strong> badge until DTI, SEC, or CDA papers are added.
              </Alert>
            )}

            <Field
              label={unregisteredGroup ? "Supporting proof type" : "Business paper type"}
              required
            >
              {unregisteredGroup ? (
                <Select value={paperType} onChange={(event) => setPaperType(event.target.value)}>
                  <option value="Barangay Farm Certification / Association Proof">
                    Barangay Farm Certification / Association Proof
                  </option>
                  <option value="Farmer Association / RSBSA Registration">
                    Farmer Association / RSBSA Registration
                  </option>
                </Select>
              ) : (
                <Select value={paperType} onChange={(event) => setPaperType(event.target.value)}>
                  {(paperConfig?.documents ?? [
                    "Government Registration Certificate",
                    "BIR Form 1901 / 1903",
                    "Barangay and Mayor's Permit",
                  ]).map((doc) => (
                    <option key={doc} value={doc}>
                      {doc}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <Field label="Upload document" hint="JPG, PNG, WebP, or PDF (max 5 MB)" required>
              <Input
                type="file"
                accept={ACCEPTED_FILE_TYPES}
                onChange={(event) => setPaperFile(event.target.files?.[0] ?? null)}
              />
            </Field>

            <Field label="Reference / notes" hint="Optional">
              <Input
                value={paperNotes}
                onChange={(event) => setPaperNotes(event.target.value)}
                placeholder="Optional certificate number or note"
              />
            </Field>
          </div>
        </Modal>
      </>
    );
  }

  return null;
}
