"use client";

import { memo, useState, type ReactNode } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  ChevronRight,
  Loader2,
  WifiOff,
} from "lucide-react";
import { useCodeAnalysisJob } from "@/app/hooks/useCodeAnalysisJob";
import { useAnalysisReportFile } from "@/app/hooks/useAnalysisReportFile";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  analysisWarnings,
  isFailedJobStatus,
  shouldPoll,
} from "@/lib/code-analysis";
import {
  analysisPercentage,
  analysisPhase,
  analysisProgressSummary,
} from "@/lib/code-analysis-progress";
import { CodeAnalysisJobActions } from "./CodeAnalysisJobActions";
import { CodeAnalysisJobDetails, JobElapsed } from "./CodeAnalysisJobDetails";

const statuses: Record<string, string> = {
  queued: "Queued",
  running: "Running",
  cancel_requested: "Stopping",
  succeeded: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
  interrupted: "Interrupted",
};

/** Keep the actual job state visible independently of raw tool details. */
export const CodeAnalysisJob = memo(function CodeAnalysisJob({
  jobId,
  allowRelease,
  workspaceAction,
  existingFiles,
}: {
  jobId: string;
  allowRelease?: boolean;
  workspaceAction?: ReactNode;
  existingFiles?: Readonly<Record<string, unknown>>;
}) {
  return (
    <AnalysisJobSession
      key={jobId}
      jobId={jobId}
      allowRelease={allowRelease}
      workspaceAction={workspaceAction}
      existingFiles={existingFiles}
    />
  );
});

function AnalysisJobSession({
  jobId,
  allowRelease,
  workspaceAction,
  existingFiles,
}: {
  jobId: string;
  allowRelease?: boolean;
  workspaceAction?: ReactNode;
  existingFiles?: Readonly<Record<string, unknown>>;
}) {
  const {
    job,
    error,
    retrying,
    replacementId,
    checkedAt,
    stages,
    cancel,
    refresh,
  } = useCodeAnalysisJob(jobId);
  const reportFile = useAnalysisReportFile(job, existingFiles);
  const [expanded, setExpanded] = useState(false);
  const active = Boolean(job && shouldPoll(job.status));
  const failed = Boolean(job && isFailedJobStatus(job.status));
  const prepared = job?.operation === "prepare" && job.status === "succeeded";
  const percentage = job ? analysisPercentage(job) : null;
  const [phase, description] = job
    ? analysisPhase(job)
    : ["Loading status", "Connecting to your analysis job."];
  const measurement = job ? analysisProgressSummary(job) : "";
  const warnings = job ? analysisWarnings(job.result) : [];
  const Icon = failed
    ? AlertCircle
    : job?.status === "succeeded"
      ? CheckCircle2
      : active
        ? Loader2
        : Clock3;

  const title =
    job?.operation === "prepare" ? "Workspace preparation" : "Code analysis";
  const licenseBlocked =
    failed && job?.error_code === "plastic_license_invalid";
  const statusLabel = error
    ? retrying
      ? "Updates delayed"
      : "Unavailable"
    : licenseBlocked
      ? "Plastic SCM license expired"
      : job
        ? (statuses[job.status] ?? "In progress")
        : "Loading";
  const liveStatus = error
    ? `${title}: ${statusLabel}.`
    : job
      ? `${title}: ${statusLabel}. ${phase}.`
      : `${title}: ${statusLabel}.`;

  return (
    <Card
      role="region"
      aria-label="Code analysis progress"
      className="min-w-0 overflow-hidden"
    >
      <span
        role="status"
        aria-live="polite"
        className="sr-only"
      >
        {liveStatus}
      </span>
      <details
        className="group/job"
        onToggle={(event) => setExpanded(event.currentTarget.open)}
      >
        <summary className="min-h-touch hover:bg-muted/50 focus-visible:ring-ring flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-xl px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0 group-open/job:rotate-90 motion-safe:transition-transform"
          />
          <span className="font-medium">{title}</span>
          <Badge
            className="ml-auto"
            variant={failed ? "destructive" : "secondary"}
          >
            <Icon
              aria-hidden="true"
              data-icon="inline-start"
              className={
                active && !error ? "motion-safe:animate-spin" : undefined
              }
            />
            <span>{statusLabel}</span>
          </Badge>
          {active && (
            <span className="text-muted-foreground w-full pl-6 text-xs leading-relaxed group-open/job:hidden">
              {measurement ? `${phase} · ${measurement}` : phase}
            </span>
          )}
        </summary>
        <CardContent className="border-border flex flex-col gap-4 border-t pt-3">
          {reportFile && (
            <p
              role="status"
              className="text-muted-foreground text-sm"
            >
              {reportFile.saved
                ? "Report saved to Files"
                : reportFile.error
                  ? reportFile.retrying
                    ? `${reportFile.error}. Retrying automatically; the report is available to download.`
                    : `${reportFile.error}. The report is available to download.`
                  : "Saving report to Files…"}
            </p>
          )}
          {!job && !error ? (
            <div
              aria-busy="true"
              aria-label="Loading analysis status"
              className="flex flex-col gap-3"
            >
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-2 w-full" />
            </div>
          ) : job ? (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">{phase}</p>
                  <JobElapsed
                    job={job}
                    active={expanded && active}
                  />
                </div>
                {!prepared && (
                  <p className="text-muted-foreground text-sm">{description}</p>
                )}
                {percentage !== null &&
                  job.operation === "prepare" &&
                  active &&
                  job.status !== "cancel_requested" && (
                    <Progress
                      value={percentage}
                      aria-label="Source preparation progress"
                      aria-valuetext={`${percentage}% of preparation stages`}
                    />
                  )}
              </div>
              {stages.length > 1 && (
                <div>
                  <p className="mb-1 text-xs font-medium">
                    Recent stages observed in this view
                  </p>
                  <ol className="text-muted-foreground space-y-1 text-xs">
                    {stages.map(({ label, observedAt }, index) => (
                      <li key={index}>
                        <time
                          className="tabular-nums"
                          dateTime={new Date(observedAt).toISOString()}
                        >
                          {new Date(observedAt).toLocaleTimeString()}
                        </time>
                        {" · "}
                        {label}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              <CodeAnalysisJobDetails
                job={job}
                expanded={expanded}
              />
            </>
          ) : null}
          {job?.error_message && (
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertTitle>
                {job.error_code === "capacity_exceeded"
                  ? "Source limit reached"
                  : "Run could not complete"}
              </AlertTitle>
              <AlertDescription>
                {job.error_message}
                {job.error_code === "capacity_exceeded" &&
                  !job.error_message.includes(
                    "Select a smaller source target"
                  ) &&
                  /artifact.*byte limit/i.test(job.error_message) && (
                    <p className="mt-2">
                      A source file exceeds the allowed size. Select a smaller
                      source target or ask an administrator to review the source
                      limits.
                    </p>
                  )}
              </AlertDescription>
            </Alert>
          )}
          {warnings.map((warning, index) => (
            <Alert key={`${index}:${warning}`}>
              <AlertDescription>{warning}</AlertDescription>
            </Alert>
          ))}
          {error && (
            <Alert>
              <WifiOff aria-hidden="true" />
              <AlertTitle>
                {retrying ? "Reconnecting" : "Status unavailable"}
              </AlertTitle>
              <AlertDescription>
                {error}
                {retrying
                  ? " Retrying automatically."
                  : " Select Refresh to try again."}
                {job && " Showing the last known job state."}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
        <Separator />
        <CardFooter className="flex flex-wrap gap-3 pt-3">
          <CodeAnalysisJobActions
            job={job}
            cancel={cancel}
            refresh={refresh}
            retried={replacementId !== null}
            allowRelease={allowRelease}
          />
          {workspaceAction}
          <span
            className="text-muted-foreground text-xs sm:ml-auto"
            title={
              checkedAt
                ? `Last checked ${new Date(checkedAt).toLocaleTimeString()}`
                : undefined
            }
          >
            {error
              ? statusLabel
              : active
                ? "Connected"
                : job
                  ? "Final status"
                  : "Connecting…"}
          </span>
        </CardFooter>
      </details>
    </Card>
  );
}
