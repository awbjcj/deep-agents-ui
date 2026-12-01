"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clipboard,
  ExternalLink,
  GitBranch,
  Loader2,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";

import { CopilotQuotaMeter } from "@/app/components/CopilotQuotaMeter";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  cancelPersonalCopilotAuth,
  disconnectPersonalCopilot,
  getPersonalCopilotAccount,
  getPersonalCopilotQuota,
  personalQuotaForMeter,
  PERSONAL_COPILOT_STATUS_LABEL,
  pollPersonalCopilotAuth,
  setPersonalCopilotPreference,
  startPersonalCopilotAuth,
  type DeviceAuthStart,
  type DeviceAuthCompletedAccount,
  type PersonalCopilotAccount,
} from "@/lib/copilot-proxy";
import type { CopilotQuotaDisplay } from "@/lib/code-analysis";

interface PersonalCopilotPanelProps {
  showAdminDisabled?: boolean;
  onConnectionChange: () => Promise<void>;
}

const STATUS_CLASS = {
  active: {
    className: "text-foreground border-success/40 bg-success-primary",
  },
  auth_error: {
    className: "text-warning border-warning/40",
  },
  quota_exhausted: {
    className: "text-destructive border-destructive/30",
  },
  disconnected: {
    className: "text-muted-foreground border-border",
  },
} as const;

export function PersonalCopilotPanel({
  showAdminDisabled = false,
  onConnectionChange,
}: PersonalCopilotPanelProps) {
  const [account, setAccount] = useState<PersonalCopilotAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [flow, setFlow] = useState<DeviceAuthStart | null>(null);
  const [quota, setQuota] = useState<CopilotQuotaDisplay | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState("");

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAccount(await getPersonalCopilotAccount());
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load your personal Copilot connection."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const refreshQuota = useCallback(async () => {
    setQuotaLoading(true);
    setQuotaError("");
    try {
      setQuota(personalQuotaForMeter(await getPersonalCopilotQuota()));
    } catch (cause) {
      setQuotaError(
        cause instanceof Error ? cause.message : "Could not load quota."
      );
    } finally {
      setQuotaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (account?.connected) void refreshQuota();
    else setQuota(null);
  }, [account?.connected, refreshQuota]);

  const startAuth = async () => {
    setBusy(true);
    setError("");
    try {
      setFlow(await startPersonalCopilotAuth());
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not start authorization."
      );
    } finally {
      setBusy(false);
    }
  };

  const completeAuth = useCallback(
    async (next: PersonalCopilotAccount) => {
      setAccount(next);
      setFlow(null);
      await onConnectionChange();
      toast.success(`Connected @${next.github_login ?? "GitHub account"}`);
    },
    [onConnectionChange]
  );

  const togglePersonalCredit = async (checked: boolean) => {
    setBusy(true);
    try {
      setAccount(await setPersonalCopilotPreference(checked));
      await onConnectionChange();
      toast.success(
        checked
          ? "Personal Copilot credit enabled"
          : "Organization mode restored"
      );
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not update");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (
      !window.confirm(
        "Disconnect your GitHub Enterprise account and revoke its personal Copilot access?"
      )
    )
      return;
    setBusy(true);
    try {
      setAccount(await disconnectPersonalCopilot());
      setQuota(null);
      await onConnectionChange();
      toast.success("GitHub Enterprise account disconnected");
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : "Could not disconnect account"
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <section
        className="settings-surface p-4"
        aria-label="Personal Copilot"
      >
        <div
          className="text-muted-foreground flex items-center gap-2 text-sm"
          role="status"
        >
          <Loader2
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Checking personal Copilot…
        </div>
      </section>
    );
  }

  if (error && !account) {
    return (
      <section
        className="settings-surface space-y-3 p-4"
        aria-labelledby="personal-copilot-title"
      >
        <PanelHeading />
        <p
          role="alert"
          className="text-destructive text-xs leading-relaxed"
        >
          {error}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => void loadAccount()}
        >
          Try again
        </Button>
      </section>
    );
  }

  if (flow) {
    return (
      <DeviceAuthorization
        flow={flow}
        onCancel={() => setFlow(null)}
        onComplete={(completed) =>
          completeAuth({ ...completed, status: "active" })
        }
      />
    );
  }

  if (!account?.connected) {
    return (
      <section
        className="settings-surface space-y-4 p-4"
        aria-labelledby="personal-copilot-title"
      >
        <PanelHeading />
        {showAdminDisabled || !account?.available ? (
          <p className="border-warning/30 bg-warning-primary text-warning rounded-md border p-3 text-xs leading-relaxed">
            Personal Copilot is currently disabled by an administrator.
          </p>
        ) : (
          <>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Link your {account.enterprise_domain ?? "GitHub Enterprise"}{" "}
              account to use its Copilot quota for agent calls. These calls stay
              separate from your organization weekly budget.
            </p>
            <Button
              type="button"
              onClick={() => void startAuth()}
              disabled={busy}
              className="min-h-touch w-full"
            >
              {busy ? (
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <GitBranch
                  className="h-4 w-4"
                  aria-hidden="true"
                />
              )}
              {busy ? "Starting…" : "Connect GitHub Enterprise"}
            </Button>
          </>
        )}
      </section>
    );
  }

  const statusClass = STATUS_CLASS[account.status].className;
  return (
    <section
      className="settings-surface overflow-hidden"
      aria-labelledby="personal-copilot-title"
    >
      <div className="space-y-4 p-4">
        <PanelHeading />
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="bg-muted rounded-md px-2 py-1 font-mono font-semibold">
            @{account.github_login}
          </span>
          {account.copilot_plan && (
            <span className="border-border rounded-md border px-2 py-1 font-medium">
              {account.copilot_plan}
            </span>
          )}
          <span
            className={`rounded-md border px-2 py-1 font-medium ${statusClass}`}
          >
            {PERSONAL_COPILOT_STATUS_LABEL[account.status]}
          </span>
        </div>
        <p className="text-muted-foreground text-xs">
          Connected to {account.enterprise_domain}
        </p>
        {account.last_error && account.status !== "active" && (
          <p
            role="alert"
            className="border-warning/30 bg-warning-primary text-warning rounded-md border p-3 text-xs leading-relaxed"
          >
            {account.last_error}
          </p>
        )}
        {!account.available && (
          <p className="border-warning/30 bg-warning-primary text-warning rounded-md border p-3 text-xs leading-relaxed">
            An administrator has paused personal Copilot. Organization
            connectivity is active.
          </p>
        )}
        <div className="border-border flex items-start gap-3 border-y py-3">
          <div className="min-w-0 flex-1">
            <Label
              htmlFor="use-personal-copilot"
              className="text-sm font-semibold"
            >
              Use my GitHub Copilot credit
            </Label>
            <p
              id="use-personal-copilot-description"
              className="text-muted-foreground mt-1 text-xs leading-relaxed"
            >
              Routes agent model calls through this account. Turn it off to use
              organization connectivity.
            </p>
          </div>
          <Switch
            id="use-personal-copilot"
            checked={account.use_personal_credit}
            disabled={
              busy ||
              (!account.use_personal_credit &&
                (!account.available || account.status !== "active"))
            }
            onCheckedChange={togglePersonalCredit}
            aria-describedby="use-personal-copilot-description"
          />
        </div>
        <CopilotQuotaMeter
          quota={quota}
          available={account.connected}
          loading={quotaLoading}
          error={quotaError}
          onRefresh={() => void refreshQuota()}
          description="Premium interactions · billed to this GitHub account"
          exhaustedMessage="Quota reached. Turn off personal credit to return agent calls to organization connectivity, or wait for the account reset."
          unavailableMessage="Connect GitHub Enterprise to check this account."
        />
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy || !account.available}
            onClick={() => void startAuth()}
            className="min-h-touch h-auto px-2 text-xs whitespace-nowrap"
          >
            <ShieldCheck
              className="h-4 w-4"
              aria-hidden="true"
            />{" "}
            Re-authorize
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => void disconnect()}
            className="text-destructive hover:text-destructive min-h-touch h-auto px-2 text-xs whitespace-nowrap"
          >
            <Unlink
              className="h-4 w-4"
              aria-hidden="true"
            />{" "}
            Disconnect
          </Button>
        </div>
      </div>
    </section>
  );
}

function PanelHeading() {
  return (
    <div className="flex items-start gap-3">
      <span className="bg-primary/10 text-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-md">
        <GitBranch
          className="h-4 w-4"
          aria-hidden="true"
        />
      </span>
      <div className="min-w-0">
        <h3
          id="personal-copilot-title"
          className="text-sm font-semibold tracking-tight"
        >
          Personal GitHub Copilot
        </h3>
        <p className="text-muted-foreground mt-0.5 text-xs">
          Your account, your Copilot quota
        </p>
      </div>
    </div>
  );
}

function DeviceAuthorization({
  flow,
  onCancel,
  onComplete,
}: {
  flow: DeviceAuthStart;
  onCancel: () => void;
  onComplete: (account: DeviceAuthCompletedAccount) => Promise<void>;
}) {
  const [secondsLeft, setSecondsLeft] = useState(flow.expires_in);
  const [message, setMessage] = useState(
    "Waiting for approval in GitHub Enterprise…"
  );
  const [terminalError, setTerminalError] = useState(false);
  const [copied, setCopied] = useState(false);
  const stopped = useRef(false);
  // Parent re-renders must not restart polling and abort a completing request.
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);
  const safeVerificationUrl = useMemo(() => {
    try {
      const url = new URL(flow.verification_uri);
      return url.protocol === "https:" &&
        url.hostname.toLowerCase() === flow.enterprise_domain.toLowerCase()
        ? url.toString()
        : null;
    } catch {
      return null;
    }
  }, [flow.enterprise_domain, flow.verification_uri]);

  useEffect(() => {
    const timer = window.setInterval(
      () => setSecondsLeft((value) => Math.max(0, value - 1)),
      1000
    );
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    stopped.current = false;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async (delaySeconds: number) => {
      timer = setTimeout(async () => {
        if (stopped.current) return;
        try {
          const result = await pollPersonalCopilotAuth(
            flow.flow_id,
            controller.signal
          );
          if (result.status === "completed")
            return void onCompleteRef.current(result.account);
          if (result.status === "pending" || result.status === "slow_down") {
            setMessage(
              result.status === "slow_down"
                ? "GitHub asked us to check less often. Still waiting…"
                : "Waiting for approval in GitHub Enterprise…"
            );
            void poll(result.interval);
            return;
          }
          if (result.status === "expired") {
            // An aborted poll may have completed the link on the server.
            const current = await getPersonalCopilotAccount().catch(() => null);
            if (current?.connected && !controller.signal.aborted)
              return void onCompleteRef.current(current);
          }
          if ("message" in result) {
            setMessage(result.message);
            setTerminalError(true);
            stopped.current = true;
          }
        } catch (cause) {
          if (!controller.signal.aborted) {
            setMessage(
              cause instanceof Error
                ? cause.message
                : "Authorization could not be completed."
            );
            setTerminalError(true);
          }
        }
      }, delaySeconds * 1000);
    };
    void poll(flow.interval);
    return () => {
      stopped.current = true;
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [flow.flow_id, flow.interval]);

  const cancel = async () => {
    stopped.current = true;
    try {
      await cancelPersonalCopilotAuth(flow.flow_id);
    } catch {
      /* The local flow can still close after expiry/network loss. */
    }
    onCancel();
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(flow.user_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Copy failed. Select the code and copy it manually.");
    }
  };

  return (
    <section
      className="settings-surface space-y-4 p-4"
      aria-labelledby="personal-copilot-auth-title"
    >
      <div>
        <p className="text-xxs text-primary font-semibold tracking-widest uppercase">
          Step 1 of 2
        </p>
        <h3
          id="personal-copilot-auth-title"
          className="mt-1 text-sm font-semibold"
        >
          Authorize in GitHub Enterprise
        </h3>
        <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
          Copy this one-time code, then open {flow.enterprise_domain} and
          approve access.
        </p>
      </div>
      <div className="border-primary/30 bg-primary/5 flex items-center justify-between gap-3 rounded-lg border p-3">
        <code
          className="font-mono text-xl font-bold tracking-[0.18em] select-all"
          aria-label={`Device code ${flow.user_code}`}
        >
          {flow.user_code}
        </code>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void copy()}
          aria-label="Copy device code"
        >
          {copied ? (
            <Check
              className="h-4 w-4"
              aria-hidden="true"
            />
          ) : (
            <Clipboard
              className="h-4 w-4"
              aria-hidden="true"
            />
          )}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      {safeVerificationUrl ? (
        <Button
          asChild
          className="min-h-touch w-full"
        >
          <a
            href={safeVerificationUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open {flow.enterprise_domain}/login/device{" "}
            <ExternalLink
              className="h-4 w-4"
              aria-hidden="true"
            />
          </a>
        </Button>
      ) : (
        <p
          role="alert"
          className="text-destructive text-xs"
        >
          The authorization address did not match the configured enterprise
          domain.
        </p>
      )}
      <div
        className="text-muted-foreground flex items-center justify-between gap-3 text-xs"
        aria-live="polite"
      >
        <span className="flex min-w-0 items-center gap-2">
          {!terminalError && (
            <Loader2
              className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          <span>{message}</span>
        </span>
        <span className="shrink-0 font-mono tabular-nums">
          {Math.floor(secondsLeft / 60)}:
          {String(secondsLeft % 60).padStart(2, "0")}
        </span>
      </div>
      <Button
        type="button"
        variant="ghost"
        onClick={() => void cancel()}
        className="w-full"
      >
        {terminalError ? "Start over" : "Cancel authorization"}
      </Button>
    </section>
  );
}
