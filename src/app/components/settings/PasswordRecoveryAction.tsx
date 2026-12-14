"use client";

import { useState } from "react";
import { useAccountProfile } from "@/app/hooks/useAccountProfile";
import { Button } from "@/components/ui/button";
import { apiRequestPasswordResetEmail } from "@/lib/auth";

export function PasswordRecoveryAction({ userId }: { userId: string }) {
  const {
    data: profile,
    error: profileError,
    mutate,
  } = useAccountProfile(userId);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function sendLink() {
    setStatus("");
    setError("");
    setSending(true);
    try {
      await apiRequestPasswordResetEmail(userId);
      setStatus("Check your verified email for a password reset link.");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not email a reset link."
      );
    } finally {
      setSending(false);
    }
  }

  if (profileError) {
    return (
      <p
        role="alert"
        className="text-destructive text-sm"
      >
        Could not check password recovery.{" "}
        <Button
          type="button"
          variant="link"
          size="sm"
          onClick={() => void mutate()}
        >
          Try again
        </Button>
      </p>
    );
  }

  if (!profile) return null;
  if (
    !profile.email ||
    !profile.email_verified_at ||
    profile.password_recovery_available !== true
  ) {
    return (
      <p className="text-muted-foreground text-sm">
        Contact an administrator for password recovery.
      </p>
    );
  }

  return (
    <div className="border-border space-y-2 border-t pt-3">
      <p className="text-muted-foreground text-sm">
        Forgot your current password? A new link replaces any previous reset
        link.
      </p>
      <Button
        type="button"
        variant="outline"
        className="min-h-touch w-full"
        disabled={sending}
        onClick={sendLink}
      >
        {sending ? "Sending…" : "Email me a reset link"}
      </Button>
      {status && (
        <p
          role="status"
          className="text-muted-foreground text-sm"
        >
          {status}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="text-destructive text-sm"
        >
          {error}
        </p>
      )}
    </div>
  );
}
