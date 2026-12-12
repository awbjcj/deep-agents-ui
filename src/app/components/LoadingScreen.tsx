"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AptivLogo } from "./AptivLogo";
import { reloadBypassingCache } from "@/app/reloadBypassingCache";

interface LoadingScreenProps {
  label?: string;
  /**
   * How long to wait before offering a manual reload. Defaults to 10s — long
   * enough that a normal cold start never shows it.
   */
  stallAfterMs?: number;
}

/**
 * Full-height loading state that degrades into a recovery prompt.
 *
 * Any "Loading…" screen that can be reached while an in-flight request may
 * never settle needs an escape hatch — otherwise the user's only option is a
 * hard refresh. After `stallAfterMs` we surface a reload button that bypasses
 * the HTTP cache.
 */
export function LoadingScreen({
  label = "Loading…",
  stallAfterMs = 10000,
}: LoadingScreenProps) {
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setStalled(true), stallAfterMs);
    return () => window.clearTimeout(timer);
  }, [stallAfterMs]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <AptivLogo />
      {!stalled && (
        <span
          aria-hidden="true"
          className="loading-track bg-muted h-0.5 w-32 overflow-hidden"
        />
      )}
      <p
        role="status"
        className="text-muted-foreground text-sm"
      >
        {stalled ? "Loading is taking longer than usual." : label}
      </p>
      {stalled ? (
        <Button
          type="button"
          onClick={reloadBypassingCache}
        >
          Reload app
        </Button>
      ) : null}
    </div>
  );
}
