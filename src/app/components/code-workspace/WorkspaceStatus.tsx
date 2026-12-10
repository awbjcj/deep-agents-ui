"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, CirclePause, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  isFailedJobStatus,
  shouldPoll,
  type AnalysisJobView,
} from "@/lib/code-analysis";
import {
  analysisPercentage,
  analysisPhase,
  analysisProgressSummary,
} from "@/lib/code-analysis-progress";

/** Compact status stays beside the action that started the job. */
export function WorkspaceStatus({
  job,
  error,
  retrying,
  refresh,
  cancel,
  retryLicense,
  retryDisabled,
}: {
  job: AnalysisJobView;
  error: string | null;
  retrying: boolean;
  refresh: () => Promise<void>;
  cancel: () => Promise<void>;
  retryLicense?: () => Promise<boolean>;
  retryDisabled: boolean;
}) {
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [phase] = analysisPhase(job);
  const active = shouldPoll(job.status);
  const failed = isFailedJobStatus(job.status);
  const Icon = active
    ? Loader2
    : failed
      ? AlertCircle
      : job.status === "cancelled"
        ? CirclePause
        : CheckCircle2;
  const measurement = analysisProgressSummary(job);
  const percent = job.operation === "prepare" ? analysisPercentage(job) : null;
  return (
    <div className="border-border bg-muted/30 space-y-2 border-b px-4 py-3 text-sm sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Icon
            aria-hidden="true"
            className={`mt-0.5 size-4 shrink-0 ${
              active
                ? "motion-safe:animate-spin"
                : failed
                  ? "text-destructive"
                  : "text-muted-foreground"
            }`}
          />
          <div
            className="min-w-0"
            role="status"
          >
            <p className="font-medium">{phase}</p>
            {measurement && (
              <p className="text-muted-foreground mt-1 text-xs">
                {measurement}
              </p>
            )}
            {error && (
              <p className="text-muted-foreground mt-1 text-xs wrap-anywhere">
                {retrying ? "Updates delayed. Reconnecting…" : error}
              </p>
            )}
          </div>
        </div>
        {error && !retrying && (
          <Button
            type="button"
            variant="outline"
            className="min-h-touch"
            onClick={() => void refresh()}
          >
            Refresh status
          </Button>
        )}
        {retryLicense && (
          <Button
            type="button"
            variant="outline"
            className="min-h-touch"
            disabled={retryDisabled}
            onClick={() => void retryLicense()}
          >
            Retry after renewal
          </Button>
        )}
        {active && (
          <Button
            type="button"
            variant="outline"
            className="min-h-touch shrink-0"
            disabled={cancelling || job.status === "cancel_requested"}
            aria-label={`Cancel ${
              job.operation === "prepare" ? "preparation" : "analysis"
            }`}
            onClick={async () => {
              setCancelError("");
              setCancelling(true);
              try {
                await cancel();
              } catch {
                setCancelError("Couldn’t cancel. Try again.");
              } finally {
                setCancelling(false);
              }
            }}
          >
            {cancelling || job.status === "cancel_requested"
              ? "Stopping…"
              : "Cancel"}
          </Button>
        )}
      </div>
      {percent !== null && active && (
        <Progress
          value={percent}
          aria-label="Repository preparation progress"
        />
      )}
      {job.error_message && (
        <p
          className="text-destructive text-sm wrap-anywhere"
          role="alert"
        >
          {job.error_message}
        </p>
      )}
      {job.report_id && (
        <p className="text-muted-foreground text-xs">
          Open the report in Files or download it from the conversation.
        </p>
      )}
      {cancelError && (
        <p
          className="text-destructive text-sm"
          role="alert"
        >
          {cancelError}
        </p>
      )}
    </div>
  );
}
