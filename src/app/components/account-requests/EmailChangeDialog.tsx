"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  apiStartEmailChange,
  apiVerifyEmailChange,
  EmailChangeError,
  type PendingEmailChange,
  type VerifiedEmailChange,
} from "@/lib/auth";
import { ALLOWED_EMAIL_DOMAINS_LABEL } from "@/lib/email";
import { requestDate } from "@/lib/account-requests";
import { RequestDialogHeader } from "./RequestDialogHeader";

const closedChallengeCodes = new Set([
  "email_change_not_found",
  "email_change_expired",
]);

export function EmailChangeDialog({
  email,
  pending,
  onChanged,
}: {
  email?: string | null;
  pending?: PendingEmailChange | null;
  onChanged: (verification?: VerifiedEmailChange) => Promise<void>;
}) {
  const id = useId();
  const codeInput = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [started, setStarted] = useState<PendingEmailChange>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const verification = started ?? pending;
  const label = pending
    ? "Resume verification"
    : email
      ? "Change email"
      : "Add verified email";

  function changeOpen(next: boolean) {
    if (busy) return;
    setOpen(next);
    setPassword("");
    setAddress("");
    setCode("");
    setStarted(undefined);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      if (verification) {
        if (code.length !== 6) return;
        const confirmed = await apiVerifyEmailChange(code);
        setCode("");
        setStarted(undefined);
        setOpen(false);
        await onChanged(confirmed);
      } else {
        const newEmail = address.trim();
        const result = await apiStartEmailChange({
          new_email: newEmail,
          current_password: password,
        });
        setStarted(result);
        setPassword("");
        void onChanged();
        requestAnimationFrame(() => codeInput.current?.focus());
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update your email."
      );
      requestAnimationFrame(() => errorRef.current?.focus());
      if (
        cause instanceof EmailChangeError &&
        closedChallengeCodes.has(cause.code ?? "")
      ) {
        // The challenge is gone; return to the address step with the error.
        setStarted(undefined);
        setCode("");
      }
      if (verification) void onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={changeOpen}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-touch"
        >
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent
        className="grid-cols-[minmax(0,1fr)]"
        showCloseButton={!busy}
      >
        <RequestDialogHeader
          icon={MailCheck}
          title={
            verification
              ? "Verify new email"
              : email
                ? "Change email"
                : "Add verified email"
          }
          description={
            verification ? (
              <>
                Enter the six-digit code sent to{" "}
                <strong>{verification.email}</strong>.
              </>
            ) : (
              "Confirm your password and verify the code sent to your new address."
            )
          }
        />
        <form
          className="space-y-4"
          onSubmit={submit}
          aria-busy={busy}
        >
          {error && (
            <p
              tabIndex={-1}
              ref={errorRef}
              role="alert"
              className="text-destructive rounded-sm text-sm"
            >
              {error}
            </p>
          )}
          {verification ? (
            <div className="space-y-1.5">
              <Label htmlFor={id + "-code"}>Verification code</Label>
              <Input
                id={id + "-code"}
                ref={codeInput}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                required
                disabled={busy}
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
              />
              {verification.expires_at && (
                <p className="text-muted-foreground text-xs">
                  Code expires {requestDate(verification.expires_at)}.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={id + "-email"}>New email address</Label>
                <Input
                  id={id + "-email"}
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  required
                  disabled={busy}
                  value={address}
                  aria-describedby={id + "-domains"}
                  onChange={(event) => setAddress(event.target.value)}
                />
                <p
                  id={id + "-domains"}
                  className="text-muted-foreground text-xs"
                >
                  Use an address at {ALLOWED_EMAIL_DOMAINS_LABEL}.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={id + "-password"}>Current password</Label>
                <Input
                  id={id + "-password"}
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={busy}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
            </>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
              >
                {verification ? "Finish later" : "Cancel"}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={busy}
            >
              {verification
                ? busy
                  ? "Verifying…"
                  : "Verify email"
                : busy
                  ? "Sending…"
                  : "Send verification code"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
