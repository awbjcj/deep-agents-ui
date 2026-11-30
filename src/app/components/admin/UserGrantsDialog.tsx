"use client";

import { useRef, useState } from "react";
import { KeyRound } from "lucide-react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { RequestDialogHeader } from "@/app/components/account-requests/RequestDialogHeader";
import { requestDate } from "@/lib/account-requests";
import {
  apiListUserGrants,
  apiRevokeUserModelGrant,
  apiRevokeUserToolGrant,
  type AdminUser,
} from "@/lib/auth";
import { modelDisplayName, providerDisplayName } from "@/lib/model-names";
import { useAuth } from "@/providers/AuthProvider";

export function UserGrantsDialog({
  account,
  onRevoked,
}: {
  account: AdminUser;
  onRevoked: (count: number) => void;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const status = useRef<HTMLParagraphElement>(null);
  const {
    data,
    error: loadError,
    mutate,
  } = useSWR(
    open && user?.role === "admin"
      ? ["admin-user-grants", user.user_id, account.user_id]
      : null,
    () => apiListUserGrants(account.user_id)
  );
  const groups = [
    {
      label: "Models",
      entries:
        data?.models.map(({ provider, model, expires_at }) => ({
          key: JSON.stringify([provider, model]),
          name: modelDisplayName(model) + " · " + providerDisplayName(provider),
          expiry: expires_at,
          revoke: () =>
            apiRevokeUserModelGrant(account.user_id, provider, model),
        })) ?? [],
    },
    {
      label: "Tools",
      entries:
        data?.tools.map(({ tool_id, expires_at }) => ({
          key: tool_id,
          name: tool_id,
          expiry: expires_at,
          revoke: () => apiRevokeUserToolGrant(account.user_id, tool_id),
        })) ?? [],
    },
  ];

  async function revoke(entry: {
    key: string;
    name: string;
    revoke: () => Promise<void>;
  }) {
    if (busy) return;
    setBusy(entry.key);
    setError("");
    setNotice("");
    try {
      await entry.revoke();
      const next = await mutate(
        (previous) =>
          previous && {
            models: previous.models.filter(
              ({ provider, model }) =>
                JSON.stringify([provider, model]) !== entry.key
            ),
            tools: previous.tools.filter(
              ({ tool_id }) => tool_id !== entry.key
            ),
          },
        false
      );
      if (next) onRevoked(next.models.length + next.tools.length);
      setNotice("Revoked access to " + entry.name + ".");
      requestAnimationFrame(() => status.current?.focus());
      void mutate().catch(() => undefined);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not revoke this grant."
      );
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setError("");
          setNotice("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-touch"
        >
          <KeyRound aria-hidden="true" /> Manage grants
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-[minmax(0,1fr)]">
        <RequestDialogHeader
          icon={KeyRound}
          title="Manage grants"
          description={
            <>
              Model and tool grants for <strong>{account.username}</strong>.
            </>
          }
        />
        {!data && !loadError && (
          <p
            role="status"
            className="text-muted-foreground text-sm"
          >
            Loading active grants…
          </p>
        )}
        {loadError && (
          <p
            role="alert"
            className="text-destructive text-sm"
          >
            Could not load active grants.{" "}
            <Button
              variant="link"
              size="sm"
              onClick={() => void mutate()}
            >
              Try again
            </Button>
          </p>
        )}
        {data && groups.every(({ entries }) => !entries.length) && (
          <p className="text-muted-foreground text-sm">
            This account has no active grants.
          </p>
        )}
        {groups.map(
          ({ label, entries }) =>
            entries.length > 0 && (
              <section
                key={label}
                aria-label={label}
                className="space-y-2"
              >
                <h3 className="text-sm font-semibold">{label}</h3>
                <ul className="m-0 grid list-none gap-2 p-0">
                  {entries.map((entry) => (
                    <li
                      key={entry.key}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                    >
                      <div className="min-w-0 flex-1 text-sm wrap-anywhere">
                        <p className="font-medium">{entry.name}</p>
                        <p className="text-muted-foreground text-xs">
                          {entry.expiry
                            ? "Expires " + requestDate(entry.expiry)
                            : "Permanent"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-destructive min-h-touch"
                        disabled={!!busy}
                        aria-label={"Revoke " + entry.name}
                        onClick={() => void revoke(entry)}
                      >
                        {busy === entry.key ? "Revoking…" : "Revoke"}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )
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
            ref={status}
            tabIndex={-1}
            role="status"
            className="text-muted-foreground text-sm"
          >
            {notice}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
