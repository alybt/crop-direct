"use client";

import { useState, type FormEvent } from "react";
import { getErrorMessage } from "@/shared/api/client";
import { issueSellerCode, redeemSellerCode } from "@/shared/api/auth";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { dateLabel, displayName } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/alert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, Input } from "@/shared/ui/input";

export function SellerCodeCard() {
  const { user, setUser } = useAuth();
  const { toast } = useToast();
  const [recipientEmail, setRecipientEmail] = useState("");
  const [code, setCode] = useState("");
  const [issuedCode, setIssuedCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user || user.role === "admin") return null;

  const hasSellerAccess =
    user.seller_status === "approved" && user.assigned_roles?.includes("manager");
  const canIssue = user.role === "manager" && hasSellerAccess;
  const canRedeem = user.role === "buyer" && !hasSellerAccess;

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setIssuedCode("");
    try {
      const result = await issueSellerCode(recipientEmail.trim());
      setIssuedCode(result.code);
      setExpiresAt(result.expires_at);
      toast({ title: "Seller code generated", description: `Issued to ${result.recipient_email}.`, variant: "success" });
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  }

  async function redeem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const updatedUser = await redeemSellerCode(code.trim());
      setUser(updatedUser);
      setCode("");
      toast({
        title: "Seller access enabled",
        description: "You can now switch between Buyer and Seller from the sidebar.",
        variant: "success",
      });
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="8" cy="15" r="4" stroke="currentColor" strokeWidth="1.8" />
              <path d="m11 12 8-8 2 2-2 2 2 2-3 3-2-2-3 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <CardTitle>Seller Code</CardTitle>
        </div>
        {hasSellerAccess ? <Badge tone="emerald">Seller access enabled</Badge> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}

        {canIssue ? (
          <>
            <p className="text-sm leading-6 text-stone-600">
              Enter a buyer’s email to issue a unique code. Each code can be redeemed once and expires in 7 days.
            </p>
            <form className="space-y-3" onSubmit={issue}>
              <Field label="Buyer email" required>
                <Input
                  type="email"
                  autoComplete="email"
                  required
                  value={recipientEmail}
                  onChange={(event) => setRecipientEmail(event.target.value)}
                  placeholder="buyer@example.com"
                />
              </Field>
              <Button size="sm" type="submit" loading={submitting}>
                Generate seller code
              </Button>
            </form>
            {issuedCode ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                  One-time code for {recipientEmail}
                </p>
                <Input
                  className="mt-2 font-mono font-semibold tracking-wider"
                  aria-label="Generated seller code"
                  readOnly
                  value={issuedCode}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <p className="mt-2 text-xs text-emerald-800">
                  Expires {dateLabel(expiresAt)}. Share it only with this buyer.
                </p>
              </div>
            ) : null}
          </>
        ) : null}

        {canRedeem ? (
          <>
            <p className="text-sm leading-6 text-stone-600">
              Enter the one-time Seller Code issued to you by a manager to enable seller role switching.
            </p>
            <form className="space-y-3" onSubmit={redeem}>
              <Field label="Seller code" required>
                <Input
                  autoComplete="off"
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="ENTER YOUR SELLER CODE"
                />
              </Field>
              <Button size="sm" type="submit" loading={submitting} disabled={!code.trim()}>
                Submit seller code
              </Button>
            </form>
          </>
        ) : null}

        {hasSellerAccess && !canIssue ? (
          <Alert tone="success">
            Seller access is enabled for {displayName(user)}. Use the role switch in the sidebar to change between Buyer and Seller.
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
