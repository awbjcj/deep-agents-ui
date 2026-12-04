"use client";

import { memo } from "react";
import { Button } from "@/components/ui/button";
import { shouldPoll, type AnalysisJobView } from "@/lib/code-analysis";
import { CodeAnalysisJob } from "./CodeAnalysisJob";
import { CodeAnalysisJobDetails } from "./CodeAnalysisJobDetails";

type CodeAnalysisJobsProps = {
  jobs: AnalysisJobView[];
  visibleJobs?: AnalysisJobView[];
  existingFiles?: Readonly<Record<string, unknown>>;
  allowRelease?: boolean;
  onManageWorkspace?: () => void;
};

export const CodeAnalysisJobs = memo(function CodeAnalysisJobs({
  jobs,
  visibleJobs = jobs,
  existingFiles,
  allowRelease = true,
  onManageWorkspace,
}: CodeAnalysisJobsProps) {
  const canRelease =
    allowRelease && !jobs.some((job) => shouldPoll(job.status));
  // Recent jobs arrive with active work first, then newest first.
  const currentPreparation = jobs.find((job) => job.operation === "prepare");
  const earlierPreparations = visibleJobs.filter(
    (job) =>
      job.operation === "prepare" &&
      job !== currentPreparation &&
      !shouldPoll(job.status)
  );
  if (!visibleJobs.length) return null;
  return (
    <section
      aria-label="Background code analysis"
      className="my-2 flex min-w-0 flex-col gap-2"
    >
      {visibleJobs
        .filter((job) => !earlierPreparations.includes(job))
        .map((job) => (
          <CodeAnalysisJob
            key={job.job_id}
            jobId={job.job_id}
            existingFiles={existingFiles}
            allowRelease={canRelease && job === jobs[0]}
            workspaceAction={
              job === currentPreparation && onManageWorkspace ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onManageWorkspace}
                >
                  Manage workspace
                </Button>
              ) : undefined
            }
          />
        ))}
      {earlierPreparations.length > 0 && (
        <details className="border-border rounded-lg border px-3 text-sm">
          <summary className="focus-visible:ring-ring cursor-pointer rounded-sm py-2.5 focus-visible:ring-2 focus-visible:outline-none">
            Earlier preparations ({earlierPreparations.length})
          </summary>
          <ul>
            {earlierPreparations.map((job) => (
              <EarlierPreparation
                key={job.job_id}
                job={job}
              />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
});

const preparationOutcomes: Record<string, string> = {
  succeeded: "Preparation completed",
  failed: "Preparation failed",
  cancelled: "Preparation cancelled",
  interrupted: "Preparation interrupted",
};

const EarlierPreparation = memo(function EarlierPreparation({
  job,
}: {
  job: AnalysisJobView;
}) {
  const timestamp = job.finished_at ?? job.created_at;
  const date = timestamp ? new Date(timestamp) : null;
  return (
    <li className="border-border space-y-2 border-t py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p>{preparationOutcomes[job.status] ?? "Preparation ended"}</p>
        {date && Number.isFinite(date.getTime()) && (
          <time
            dateTime={timestamp}
            className="text-muted-foreground text-xs"
          >
            {date.toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </time>
        )}
      </div>
      {job.error_message && (
        <p className="text-muted-foreground text-xs wrap-anywhere">
          {job.error_message}
        </p>
      )}
      <CodeAnalysisJobDetails job={job} />
    </li>
  );
});
