"use client";

import { memo, useEffect, useState } from "react";
import {
  ANALYSIS_ENGINE_LABELS,
  type AnalysisJobView,
  analysisMatlabSummary,
  analysisTargets,
  shouldPoll,
} from "@/lib/code-analysis";
import {
  analysisActivity,
  analysisCoverage,
  analysisElapsed,
  preparationProgress,
} from "@/lib/code-analysis-progress";
import { PreparedDependencies } from "./code-workspace/PreparedDependencies";

/** Subscribe to a 1-second wall clock while active, pausing in hidden tabs. */
function useLiveSecond(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!ticking) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (timer !== undefined) return;
      setNow(Date.now());
      timer = setInterval(() => setNow(Date.now()), 1000);
    };
    const stop = () => {
      if (timer === undefined) return;
      clearInterval(timer);
      timer = undefined;
    };
    const onVisibilityChange = () => {
      if (document.hidden) stop();
      else start();
    };
    if (typeof document === "undefined" || !document.hidden) {
      start();
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    return () => {
      stop();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    };
  }, [ticking]);

  return now;
}

export const JobElapsed = memo(function JobElapsed({
  job,
  active,
}: {
  job: AnalysisJobView;
  active: boolean;
}) {
  const now = useLiveSecond(active);
  const elapsed = analysisElapsed(job, now);
  if (!elapsed) return null;
  return (
    <span className="text-muted-foreground text-xs tabular-nums">
      {elapsed} elapsed
    </span>
  );
});

const ActivityAge = memo(function ActivityAge({
  updatedAt,
}: {
  updatedAt: string;
}) {
  const now = useLiveSecond(true);
  const updated = Date.parse(updatedAt);
  if (!Number.isFinite(updated)) return null;
  const age = Math.max(0, Math.floor((now - updated) / 1000));
  return (
    <p className="text-muted-foreground text-xs">
      {age < 10
        ? "Activity updated just now"
        : `Last activity ${
            age < 60 ? `${age}s` : `${Math.floor(age / 60)}m`
          } ago`}
    </p>
  );
});

export const CodeAnalysisJobDetails = memo(function CodeAnalysisJobDetails({
  job,
  expanded = false,
}: {
  job: AnalysisJobView;
  expanded?: boolean;
}) {
  const active = shouldPoll(job.status);
  const preparation = active ? preparationProgress(job) : null;
  const activity = analysisActivity(job);
  const targets = analysisTargets(job.result);
  const matlab = analysisMatlabSummary(job.result);
  const coverage = analysisCoverage(job);
  const hasActivityCounts =
    activity?.model_calls !== undefined ||
    activity?.tool_calls !== undefined ||
    activity?.read_range_count !== undefined ||
    activity?.searched_path_count !== undefined;
  const count = (value: unknown) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0
      ? value.toLocaleString("en-US")
      : "—";
  const model = job.configuration?.model;
  const engine = job.configuration?.engine ?? job.result.engine;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {preparation && (
        <div className="text-muted-foreground flex flex-wrap justify-between gap-2 text-xs">
          <span className="tabular-nums">
            {count(preparation.completed_entries)} of{" "}
            {count(preparation.total_entries)} entries
          </span>
          <span>
            Target {preparation.target_index} of {preparation.target_count}
          </span>
        </div>
      )}
      {(hasActivityCounts || coverage) && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Model calls", activity?.model_calls],
            ["Tool calls", activity?.tool_calls ?? coverage?.tool_calls],
            [
              "Read ranges",
              activity?.read_range_count ?? coverage?.read_range_count,
            ],
            [
              "Paths searched",
              activity?.searched_path_count ?? coverage?.searched_path_count,
            ],
          ].map(([label, value]) => (
            <div
              key={String(label)}
              className="flex flex-col gap-1"
            >
              <dt className="text-muted-foreground text-xs">{String(label)}</dt>
              <dd className="text-sm font-medium tabular-nums">
                {count(value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {expanded && active && activity?.updated_at && (
        <ActivityAge updatedAt={activity.updated_at} />
      )}
      {matlab && (
        <p className="text-muted-foreground text-xs">
          MATLAB: {matlab.initializationStatus} · {matlab.modelCount} models ·{" "}
          {matlab.evidenceCount} evidence items
        </p>
      )}
      <PreparedDependencies job={job} />
      <details className="min-w-0 text-xs">
        <summary className="text-muted-foreground focus-visible:ring-ring w-fit cursor-pointer rounded-sm focus-visible:ring-2 focus-visible:outline-none">
          Run details
        </summary>
        <dl className="text-muted-foreground mt-3 flex flex-col gap-2 wrap-anywhere">
          <div>
            <dt className="inline font-medium">Job: </dt>
            <dd className="inline font-mono">{job.job_id}</dd>
          </div>
          {job.operation === "analyze" &&
            (engine === "copilot" || engine === "deep_agent") && (
              <div>
                <dt className="inline font-medium">Engine: </dt>
                <dd className="inline">
                  {ANALYSIS_ENGINE_LABELS[engine]}
                  {model ? ` · ${model}` : ""}
                </dd>
              </div>
            )}
          {targets.map((target) => (
            <div
              key={`${target.serverId}:${target.repository}:${target.revision}`}
            >
              <dt>
                {target.serverId}: {target.repository}
              </dt>
              <dd className="font-mono">{target.revision}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
});
