"use client";

import { useId } from "react";
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Loader2,
  Plug,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  credentialStatusLabels,
  type CredentialTestResult,
} from "@/app/hooks/useCredentialTests";
import { cn } from "@/lib/utils";

const statusAppearance = {
  unverified: { Icon: CircleDashed, className: "text-muted-foreground" },
  testing: { Icon: Loader2, className: "text-foreground" },
  verified: {
    Icon: CircleCheck,
    className: "text-foreground [&>svg]:text-success",
  },
  failed: { Icon: CircleAlert, className: "text-destructive" },
};

export function CredentialTest({
  result,
  disabled,
  onTest,
  saved = false,
  savedStatus,
}: {
  result?: CredentialTestResult;
  disabled: boolean;
  onTest: () => void;
  saved?: boolean;
  savedStatus?: "verified" | "unverified";
}) {
  const messageId = useId();
  const status = result?.status ?? savedStatus ?? "unverified";
  const testing = status === "testing";
  const { Icon, className } = statusAppearance[status];

  return (
    <div className="border-border bg-muted/35 min-w-0 rounded-lg border">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-touch h-auto max-w-full min-w-0 justify-start justify-self-start text-left leading-tight whitespace-normal aria-disabled:pointer-events-none aria-disabled:opacity-70"
          disabled={disabled}
          aria-disabled={testing || undefined}
          aria-describedby={result?.message ? messageId : undefined}
          onClick={() => {
            if (!testing) onTest();
          }}
        >
          <Plug aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">
            {saved ? "Test saved connection" : "Test connection"}
          </span>
        </Button>
        <span
          role="status"
          aria-atomic="true"
          className={cn(
            "inline-flex min-w-24 items-center justify-end gap-1.5 pr-1 text-right text-xs font-medium",
            className
          )}
        >
          <Icon
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0",
              testing && "motion-safe:animate-spin"
            )}
          />
          {credentialStatusLabels[status]}
        </span>
      </div>
      {result?.message && (
        <p
          id={messageId}
          className="border-border text-destructive border-t px-3 py-2 text-xs leading-relaxed wrap-anywhere"
        >
          {result.message}
        </p>
      )}
    </div>
  );
}
