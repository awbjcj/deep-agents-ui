"use client";

import { useEffect, useState, type ReactNode } from "react";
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
import { analysisWarnings, shouldPoll } from "@/lib/code-analysis";
import {
  analysisElapsed,
  analysisPercentage,
  analysisPhase,
  analysisProgressSummary,
} from "@/lib/code-analysis-progress";
import { CodeAnalysisJobActions } from "./CodeAnalysisJobActions";
import { CodeAnalysisJobDetails } from "./CodeAnalysisJobDetails";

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
export function CodeAnalysisJob({
  jobId,
  allowRelease,
  workspaceAction,
}: {
  jobId: string;
  allowRelease?: boolean;
  workspaceAction?: ReactNode;
}) {
  return (
    <AnalysisJobSession
      key={jobId}
      jobId={jobId}
      allowRelease={allowRelease}
      workspaceAction={workspaceAction}
    />
  );
}

function AnalysisJobSession({
  jobId,
  allowRelease,
  workspaceAction,
}: {
  jobId: string;
  allowRelease?: boolean;
  workspaceAction?: ReactNode;
}) {
  const { job, error, checkedAt, stages, cancel, refresh } =
    useCodeAnalysisJob(jobId);
  const reportFile = useAnalysisReportFile(job);
  const [now, setNow] = useState(() => Date.now());
  const active = Boolean(job && shouldPoll(job.status));
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  const failed = job?.status === "failed" || job?.status === "interrupted";
  const prepared = job?.operation === "prepare" && job.status === "succeeded";
  const elapsed = job ? analysisElapsed(job, now) : null;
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

  return (
    <Card
      role="region"
      aria-label="Code analysis progress"
      className="min-w-0 overflow-hidden"
    >
      <details className="group/job">
        <summary className="min-h-touch hover:bg-muted/50 focus-visible:ring-ring flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-xl px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0 group-open/job:rotate-90 motion-safe:transition-transform"
          />
          <span className="font-medium">
            {job?.operation === "prepare"
              ? "Workspace preparation"
              : "Code analysis"}
          </span>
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
            <span role="status">
              {error
                ? job
                  ? "Updates delayed"
                  : "Unavailable"
                : job
                  ? (statuses[job.status] ?? "In progress")
                  : "Loading"}
            </span>
          </Badge>
          {active && (
            <span
              className="text-muted-foreground w-full pl-6 text-xs leading-relaxed group-open/job:hidden"
              role="status"
            >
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
                  ? `${reportFile.error}. Retrying automatically; the report is available to download.`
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
                  <p
                    role="status"
                    aria-live="polite"
                    className="text-sm font-medium"
                  >
                    {phase}
                  </p>
                  {elapsed && (
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {elapsed} elapsed
                    </span>
                  )}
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
                now={now}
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
                {job.error_message ===
                  "Git blob exceeds artifact byte limit" && (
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
              <AlertTitle>Reconnecting</AlertTitle>
              <AlertDescription>
                {error}. Retrying automatically.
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
              ? "Updates delayed"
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
