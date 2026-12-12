"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getDependencyOmissions,
  preparedDependencies,
  type AnalysisJobView,
} from "@/lib/code-analysis";

const entriesPerPage = 20;
const omissionReasons = new Map([
  ["unauthorized", "Access could not be verified"],
  ["unmapped_server", "No matching source server"],
  ["over_cap", "Automatic dependency limit reached"],
  ["nested", "Only direct dependencies are included"],
  ["unresolvable_revision", "Pinned revision unavailable"],
]);

type Receipt = NonNullable<ReturnType<typeof preparedDependencies>>;

export function PreparedDependencies({
  job,
  repositories = [],
}: {
  job: AnalysisJobView;
  repositories?: string[];
}) {
  const receipt = preparedDependencies(job);
  if (
    !receipt ||
    (!receipt.auto_dependencies.length && !receipt.dependency_omission_count)
  )
    return null;

  return (
    <DependencyDetails
      key={job.job_id}
      jobId={job.job_id}
      receipt={receipt}
      repositories={repositories}
      requestedCount={job.payload?.target_handles?.length}
    />
  );
}

function DependencyDetails({
  jobId,
  receipt,
  repositories,
  requestedCount = repositories.length,
}: {
  jobId: string;
  receipt: Receipt;
  repositories: string[];
  requestedCount?: number;
}) {
  const [hasOpened, setHasOpened] = useState(false);
  const added = receipt.auto_dependencies;
  const omitted = receipt.dependency_omission_count;
  const parentName = (index: number) =>
    repositories[index] ??
    (requestedCount > 0
      ? added[index - requestedCount]?.repository
      : undefined) ??
    `Target ${index + 1}`;

  return (
    <details
      className="group/dependencies border-border min-w-0 rounded-lg border"
      onToggle={(event) => {
        if (event.currentTarget.open) setHasOpened(true);
      }}
    >
      <summary className="min-h-touch hover:bg-muted/50 active:bg-muted focus-visible:ring-ring flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 wrap-anywhere">
          <span className="font-medium">Repository dependencies</span>
          <span className="text-muted-foreground text-xs tabular-nums">
            {added.length.toLocaleString()} added · {omitted.toLocaleString()}{" "}
            skipped
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="disclosure-motion text-muted-foreground size-4 shrink-0 group-open/dependencies:rotate-180"
        />
      </summary>
      {hasOpened && (
        <div className="border-border divide-border divide-y border-t px-3 text-sm wrap-anywhere">
          {omitted > 0 && (
            <SkippedDependencies
              jobId={jobId}
              receipt={receipt}
              parentName={parentName}
            />
          )}
          {added.length > 0 && (
            <div className="py-3">
              <p className="font-medium">Added to this workspace</p>
              <ul className="divide-border m-0 list-none divide-y p-0">
                {added.map(
                  ({ parent, path, server_id, repository, revision }) => (
                    <li
                      key={JSON.stringify([parent, path])}
                      className="py-2 last:pb-0"
                    >
                      <p className="font-medium">{repository}</p>
                      <p className="text-muted-foreground text-xs">
                        {parentName(parent)} · {path}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {server_id} ·{" "}
                        <code className="font-mono">{revision}</code>
                      </p>
                    </li>
                  )
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </details>
  );
}

function SkippedDependencies({
  jobId,
  receipt,
  parentName,
}: {
  jobId: string;
  receipt: Receipt;
  parentName: (index: number) => string;
}) {
  const [extraPages, setExtraPages] = useState<
    Receipt["dependency_omissions"][]
  >([]);
  const [position, setPosition] = useState({ page: 0, start: 0 });
  const [status, setStatus] = useState<
    "idle" | "loading" | "retry" | "unavailable"
  >("idle");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const pages = [receipt.dependency_omissions, ...extraPages];
  const { page, start } = position;
  const current = pages[page];
  const shown = current.slice(start, start + entriesPerPage);
  const beforePage = pages
    .slice(0, page)
    .reduce((total, rows) => total + rows.length, 0);
  const hasPrevious = start > 0 || page > 0;
  const hasNextInPage = start + shown.length < current.length;
  const hasNextOnServer =
    page + 1 < receipt.dependency_omission_pages && status !== "unavailable";
  const hasNext = hasNextInPage || page + 1 < pages.length || hasNextOnServer;

  function previous() {
    if (!hasPrevious || request.current) return;
    if (status === "retry") setStatus("idle");
    if (start > 0) {
      setPosition({ page, start: start - entriesPerPage });
    } else {
      const last = Math.max(0, pages[page - 1].length - 1);
      setPosition({
        page: page - 1,
        start: Math.floor(last / entriesPerPage) * entriesPerPage,
      });
    }
  }

  async function next() {
    if (!hasNext || request.current) return;
    if (hasNextInPage) {
      setPosition({ page, start: start + entriesPerPage });
      return;
    }

    const nextPage = page + 1;
    if (nextPage < pages.length) {
      setPosition({ page: nextPage, start: 0 });
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setStatus("loading");
    try {
      const result = await getDependencyOmissions(
        jobId,
        nextPage,
        controller.signal
      );
      if (controller.signal.aborted) return;
      if (!result?.length) {
        setStatus("unavailable");
        return;
      }
      setExtraPages((previous) => [...previous, result]);
      setPosition({ page: nextPage, start: 0 });
      setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("retry");
    } finally {
      request.current = null;
    }
  }

  const loading = status === "loading";
  const showPager =
    receipt.dependency_omission_count > entriesPerPage ||
    receipt.dependency_omission_pages > 1;
  const first = shown.length ? beforePage + start + 1 : 0;
  const last = beforePage + start + shown.length;
  const range =
    first === last
      ? last.toLocaleString()
      : `${first.toLocaleString()}–${last.toLocaleString()}`;

  return (
    <div className="py-3">
      <p className="font-medium">Skipped dependencies</p>
      {showPager && (
        <div className="mt-1 space-y-1">
          <p
            role="status"
            className="text-muted-foreground text-xs tabular-nums"
          >
            {range} of {receipt.dependency_omission_count.toLocaleString()}{" "}
            skipped dependencies
            {loading && ". Loading the next page…"}
            {status === "retry" && ". Couldn’t load the next page."}
            {status === "unavailable" &&
              ". Additional details are unavailable for this workspace."}
          </p>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Skipped dependency pages"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-touch aria-disabled:opacity-50"
              aria-disabled={loading || !hasPrevious}
              onClick={previous}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-touch aria-disabled:opacity-50"
              aria-disabled={loading || !hasNext}
              onClick={() => void next()}
            >
              {status === "retry" ? "Retry next page" : "Next"}
            </Button>
          </div>
        </div>
      )}
      <ul className="divide-border m-0 list-none divide-y p-0">
        {shown.map(({ parent, path, repository, reason }, index) => (
          <li
            key={beforePage + start + index}
            className="py-2 last:pb-0"
          >
            <p className="font-medium">{repository || path}</p>
            <p className="text-muted-foreground text-xs">
              {parentName(parent)}
              {repository ? ` · ${path}` : ""}
            </p>
            <p className="text-muted-foreground text-xs">
              {omissionReasons.get(reason) ?? "Dependency unavailable"}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
