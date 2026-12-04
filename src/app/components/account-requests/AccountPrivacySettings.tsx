"use client";

import { useId, useState } from "react";
import { BadgeCheck, Mail, Shield } from "lucide-react";
import useSWR from "swr";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  apiCancelEmailChange,
  apiGetProfile,
  type VerifiedEmailChange,
} from "@/lib/auth";
import { useAuth } from "@/providers/AuthProvider";
import { requestDate } from "@/lib/account-requests";
import { DataExportDialog } from "./DataExportDialog";
import { EmailChangeDialog } from "./EmailChangeDialog";

export function AccountPrivacySettings() {
  const { user, applyUserProfile } = useAuth();
  const id = useId();
  const {
    data: profile,
    error: profileError,
    mutate,
  } = useSWR(
    user?.user_id ? ["account-privacy-profile", user.user_id] : null,
    () => apiGetProfile()
  );
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const pending = profile?.pending_email_change;
  const email = profile ? profile.email : user?.email;
  const verifiedAt = profile?.email_verified_at;

  async function refreshProfile(verification?: VerifiedEmailChange) {
    if (verification) {
      setNotice("Email verified and updated.");
      setError("");
      await mutate(
        (current) =>
          current && {
            ...current,
            ...verification,
            pending_email_change: null,
          },
        false
      );
    }
    try {
      const refreshed = await mutate();
      if (refreshed) applyUserProfile(refreshed);
    } catch {
      if (verification)
        setError(
          "Could not refresh the account details. Use Try again to reload."
        );
    }
  }

  async function cancelChange() {
    setCancelling(true);
    setError("");
    setNotice("");
    try {
      await apiCancelEmailChange();
      await mutate(
        (current) => current && { ...current, pending_email_change: null },
        false
      );
      setNotice("Email verification cancelled.");
      await refreshProfile();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not cancel verification."
      );
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="space-y-3">
      <section
        aria-labelledby={id + "-email"}
        className="settings-surface min-w-0 space-y-3 p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            id={id + "-email"}
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <Mail
              className="text-primary size-4 shrink-0"
              aria-hidden="true"
            />
            Email
          </h3>
          {verifiedAt && (
            <Badge
              variant="outline"
              className="border-success bg-success-secondary [&>svg]:text-success shrink-0 whitespace-nowrap"
            >
              <BadgeCheck aria-hidden="true" />
              Verified
            </Badge>
          )}
          {email && verifiedAt === null && (
            <Badge
              variant="outline"
              className="border-border bg-muted text-muted-foreground shrink-0 whitespace-nowrap"
            >
              Unverified
            </Badge>
          )}
        </div>
        <p className="text-sm wrap-anywhere">
          {email || "No email address on file"}
        </p>
        {pending && (
          <div className="bg-muted/50 space-y-1 rounded-md px-3 py-2 text-sm wrap-anywhere">
            <p className="font-medium">Verification pending</p>
            <p>{pending.email}</p>
            <p className="text-muted-foreground text-xs">
              Code expires {requestDate(pending.expires_at)}.
            </p>
          </div>
        )}
        {profileError && (
          <p
            role="alert"
            className="text-destructive text-sm"
          >
            Could not load email settings.{" "}
            <Button
              variant="link"
              size="sm"
              onClick={() => void refreshProfile()}
            >
              Try again
            </Button>
          </p>
        )}
        {!profile && !profileError && (
          <p
            role="status"
            className="text-muted-foreground text-xs"
          >
            Loading email settings…
          </p>
        )}
        {profile?.email_change_available && (
          <div className="flex flex-wrap items-center gap-2">
            <EmailChangeDialog
              email={email}
              pending={pending}
              onPendingChange={(challenge) => {
                setNotice("");
                void mutate(
                  (current) =>
                    current && { ...current, pending_email_change: challenge },
                  false
                );
              }}
              onChanged={refreshProfile}
            />
            {pending && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-touch"
                disabled={cancelling}
                onClick={() => void cancelChange()}
              >
                {cancelling ? "Cancelling…" : "Cancel pending change"}
              </Button>
            )}
          </div>
        )}
        {profile && !profile.email_change_available && (
          <p className="text-muted-foreground text-sm">
            Contact an administrator to update your email address.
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
        {notice && (
          <p
            role="status"
            className="text-muted-foreground text-sm"
          >
            {notice}
          </p>
        )}
      </section>
      <section
        aria-labelledby={id + "-data"}
        className="settings-surface min-w-0 space-y-3 p-3"
      >
        <h3
          id={id + "-data"}
          className="flex items-center gap-2 text-sm font-semibold"
        >
          <Shield
            className="text-primary size-4 shrink-0"
            aria-hidden="true"
          />{" "}
          Data &amp; privacy
        </h3>
        <p className="text-muted-foreground text-sm">
          Download a copy of your account data and personal content.
        </p>
        <DataExportDialog />
      </section>
    </div>
  );
}
