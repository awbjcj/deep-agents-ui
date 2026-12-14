import { ArrowUpRight, ChevronRight } from "lucide-react";

import { EmptyState } from "@/app/components/admin/primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RlSessionSummary } from "@/lib/rl-dataset";
import { cn } from "@/lib/utils";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

type SessionListProps = {
  rows: RlSessionSummary[];
  tagLabels: ReadonlyMap<string, string>;
  onInspect: (id: string, trigger: HTMLButtonElement) => void;
};

export function RlSessionList({
  rows,
  tagLabels,
  onInspect,
}: SessionListProps) {
  if (!rows.length)
    return <EmptyState title="No sessions match the applied filters." />;

  return (
    <ul
      role="list"
      aria-label="Anonymized sessions"
      className="grid list-none gap-2 ps-0"
    >
      {rows.map((row) => (
        <li
          key={row.session_id}
          className="m-0 min-w-0"
        >
          <SessionEntry
            row={row}
            tagLabels={tagLabels}
            onInspect={onInspect}
          />
        </li>
      ))}
    </ul>
  );
}

function SessionEntry({
  row,
  tagLabels,
  onInspect,
}: Omit<SessionListProps, "rows"> & { row: RlSessionSummary }) {
  const shortId = row.session_id.slice(0, 8);
  const captureWarning =
    row.capture_status === "ready"
      ? null
      : row.capture_status === "partial"
        ? "Partial capture"
        : "Capture failed";
  return (
    <details className="settings-surface group/session overflow-hidden">
      <summary className="min-h-touch group-open/session:bg-muted/25 hover:bg-muted/40 active:bg-muted/60 focus-visible:ring-ring flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset @[520px]/panel:gap-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-col @[520px]/panel:flex-row @[520px]/panel:items-baseline @[520px]/panel:gap-3">
          <span className="text-foreground line-clamp-2 font-semibold wrap-anywhere @[520px]/panel:line-clamp-1">
            {row.graph_id}
          </span>
          <span className="text-muted-foreground shrink-0 font-mono">
            {shortId}
          </span>
        </span>
        <span className="shrink-0 text-end font-semibold tabular-nums @[520px]/panel:min-w-16">
          {row.avg_score === null ? (
            "Unrated"
          ) : (
            <>
              <span className="sr-only">Average rating </span>
              {`${row.avg_score.toFixed(1)}/5`}
            </>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-start gap-0.5 @[520px]/panel:grid @[520px]/panel:grid-cols-[6.5rem_7rem] @[520px]/panel:items-center @[520px]/panel:justify-items-start @[520px]/panel:gap-2">
          <span
            className={cn(
              "rounded-md border px-2 py-0.5 font-semibold capitalize",
              row.curation_status === "approved" &&
                "bg-secondary text-secondary-foreground border-transparent"
            )}
          >
            {row.curation_status}
          </span>
          {captureWarning && (
            <span className="text-muted-foreground">{captureWarning}</span>
          )}
        </span>
        <ChevronRight
          aria-hidden="true"
          className="disclosure-motion text-muted-foreground size-4 shrink-0 group-open/session:rotate-90"
        />
      </summary>
      <div className="border-border/70 space-y-3 border-t px-3 py-3">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs [overflow-wrap:anywhere] @[520px]/panel:grid-cols-3">
          <div>
            <dt className="text-muted-foreground mb-1">Graph</dt>
            <dd>{row.graph_id}</dd>
          </div>
          {row.models.length > 0 && (
            <div>
              <dt className="text-muted-foreground mb-1">Models</dt>
              <dd>{row.models.join(", ")}</dd>
            </div>
          )}
          <div>
            <dt className="text-muted-foreground mb-1">Last rated (UTC)</dt>
            <dd>
              <time dateTime={row.last_rated_at}>
                {dateFormatter.format(new Date(row.last_rated_at))}
              </time>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground mb-1">
              Messages / tools / runs
            </dt>
            <dd className="tabular-nums">
              {row.message_count} / {row.tool_call_count} / {row.subagent_count}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground mb-1">Ratings</dt>
            <dd className="tabular-nums">
              {row.rating_count}
              {row.min_score !== null &&
                row.max_score !== null &&
                ` · ${row.min_score}–${row.max_score}/5`}
            </dd>
          </div>
          {row.tags.length > 0 && (
            <div className="col-span-full">
              <dt className="text-muted-foreground mb-1">Reason tags</dt>
              <dd className="flex flex-wrap gap-1">
                {row.tags.map((tag) => (
                  <Badge
                    key={tag}
                    variant="outline"
                    className="max-w-full"
                  >
                    {tagLabels.get(tag) ?? tag.replaceAll("_", " ")}
                  </Badge>
                ))}
              </dd>
            </div>
          )}
        </dl>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-touch text-primary -ms-2"
          aria-label={`Inspect trajectory for session ${shortId}`}
          onClick={(event) => onInspect(row.session_id, event.currentTarget)}
        >
          Inspect trajectory <ArrowUpRight aria-hidden="true" />
        </Button>
      </div>
    </details>
  );
}
