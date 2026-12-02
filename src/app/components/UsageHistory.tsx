"use client";

import { useState, type ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import {
  useUsageHistory,
  type UsageHistoryBucket,
  type UsageTotals,
} from "@/app/hooks/useUsageHistory";
import {
  effortDisplayName,
  modelDisplayName,
  providerDisplayName,
} from "@/lib/model-names";
import type { UsageDimension } from "@/lib/usage";
import { cn } from "@/lib/utils";
import {
  SettingsLoadError,
  SettingsLoading,
} from "./settings/SettingsFeedback";

const ALL = "all";
const UTC_DAY_MS = 86_400_000;
const EMPTY_TOTALS: UsageTotals = {
  calls: 0,
  weighted_tokens: 0,
  cost_micros: 0,
};
const METRICS = {
  calls: { field: "calls", label: "Model calls" },
  tokens: { field: "weighted_tokens", label: "Weighted tokens" },
  cost: { field: "cost_micros", label: "Estimated cost" },
} as const;
const METRIC_ORDER = ["calls", "tokens", "cost"] as const;

const shortDate = new Intl.DateTimeFormat(undefined, {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
const fullDate = new Intl.DateTimeFormat(undefined, {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const usd = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 6,
});
const compactNumber = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});
const compactUsd = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumSignificantDigits: 3,
});
const usageNumber = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});

function formatMetric(value: number, metric: UsageDimension) {
  return metric === "cost"
    ? usd.format(value / 1_000_000)
    : usageNumber.format(value);
}

function formatAxis(value: number, metric: UsageDimension) {
  return metric === "cost"
    ? compactUsd.format(value / 1_000_000)
    : compactNumber.format(value);
}

function addUsage(target: UsageTotals, source: UsageTotals) {
  target.calls += source.calls;
  target.weighted_tokens += source.weighted_tokens;
  target.cost_micros += source.cost_micros;
}

function modelKey(bucket: UsageHistoryBucket) {
  return JSON.stringify([bucket.provider, bucket.model]);
}

function modelLabel({ provider, model }: UsageHistoryBucket) {
  const name = model ? modelDisplayName(model) : "Unknown model";
  return provider ? `${name} · ${providerDisplayName(provider)}` : name;
}

function levelLabel(level: string | null) {
  if (level === null) return "Not recorded";
  if (level === "disabled") return "Off";
  if (level === "between_tools") return "Between tools";
  return effortDisplayName(level);
}

function HistorySelect({
  label,
  children,
  ...props
}: ComponentProps<"select"> & { label: string }) {
  return (
    <label className="text-muted-foreground grid min-w-0 gap-1 text-xs font-medium">
      {label}
      <span className="relative min-w-0">
        <select
          className="border-input bg-card text-foreground focus-visible:border-primary focus-visible:ring-primary/25 min-h-touch w-full cursor-pointer appearance-none truncate rounded-lg border bg-none pr-9 pl-3 text-sm focus-visible:ring-[3px] focus-visible:outline-none"
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2"
        />
      </span>
    </label>
  );
}

type HistoryDay = UsageTotals & { day: string };
type TrendPeriod = HistoryDay & { endDay: string };

function UsageTrend({
  days,
  metric,
  weekly,
}: {
  days: HistoryDay[];
  metric: UsageDimension;
  weekly: boolean;
}) {
  const [selectedDay, setSelectedDay] = useState<string>();
  const [hoveredDay, setHoveredDay] = useState<string>();
  const { field, label } = METRICS[metric];
  const periods: TrendPeriod[] = [];
  const step = weekly ? 7 : 1;
  // Any partial week is the oldest one, so the newest bar always covers a full week.
  for (
    let index = 0, size = days.length % step || step;
    index < days.length;
    index += size, size = step
  ) {
    const group = days.slice(index, index + size);
    const period = {
      ...EMPTY_TOTALS,
      day: group[0].day,
      endDay: group[group.length - 1].day,
    };
    for (const day of group) addUsage(period, day);
    periods.push(period);
  }
  const peak = periods.reduce((highest, period) =>
    period[field] >= highest[field] ? period : highest
  );
  const selected = periods.find(({ day }) => day === selectedDay) ?? peak;
  const inspected = periods.find(({ day }) => day === hoveredDay) ?? selected;
  const max = peak[field];
  const middle = Math.floor(periods.length / 2);
  const formatPeriod = ({ day, endDay }: TrendPeriod) =>
    shortDate.formatRange(new Date(day), new Date(endDay));

  return (
    <div className="settings-surface min-w-0 space-y-3 p-3 @lg/history:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4
          className="text-sm font-semibold"
          id="usage-trend-heading"
        >
          {label} per {weekly ? "week" : "day"}
        </h4>
        <p className="text-muted-foreground flex items-baseline gap-2 text-xs tabular-nums">
          <span>{formatPeriod(inspected)}</span>
          <strong className="text-foreground font-semibold">
            {formatMetric(inspected[field], metric)}
          </strong>
        </p>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-xs tabular-nums">
        <div
          aria-hidden="true"
          className="text-muted-foreground flex flex-col items-end justify-between"
        >
          <span>{max > 0 && formatAxis(max, metric)}</span>
          <span>0</span>
        </div>
        <div
          role="group"
          aria-labelledby="usage-trend-heading"
          onPointerLeave={() => setHoveredDay(undefined)}
          className="border-border relative flex h-32 min-w-0 border-y @lg/history:h-40"
        >
          <div
            aria-hidden="true"
            className="bg-border/65 pointer-events-none absolute inset-x-0 top-1/2 h-px"
          />
          {periods.map((period, index) => (
            <button
              key={period.day}
              type="button"
              tabIndex={period === selected ? 0 : -1}
              aria-pressed={period === selected}
              aria-label={`${formatPeriod(period)}, ${formatMetric(period[field], metric)}`}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setHoveredDay(period.day);
              }}
              onFocus={() => {
                setHoveredDay(undefined);
                setSelectedDay(period.day);
              }}
              onClick={() => setSelectedDay(period.day)}
              onKeyDown={(event) => {
                const positions: Record<string, number> = {
                  ArrowLeft: index - 1,
                  ArrowRight: index + 1,
                  Home: 0,
                  End: periods.length - 1,
                };
                const next = positions[event.key];
                if (typeof next !== "number") return;
                event.preventDefault();
                const target =
                  event.currentTarget.parentElement?.querySelectorAll("button")[
                    next
                  ];
                target?.focus();
              }}
              className={cn(
                "focus-visible:ring-ring relative flex min-w-0 flex-1 cursor-pointer items-end justify-center px-px focus-visible:z-10 focus-visible:ring-2 focus-visible:outline-none",
                period === inspected && "bg-primary/10"
              )}
            >
              <span
                aria-hidden="true"
                className="bg-primary w-[72%] max-w-11 rounded-t-sm"
                style={{
                  // Keep small nonzero periods visible next to a large peak.
                  height:
                    period[field] > 0
                      ? `max(2px, ${(period[field] / max) * 100}%)`
                      : 0,
                }}
              />
            </button>
          ))}
        </div>
        <div
          aria-hidden="true"
          className="text-muted-foreground relative col-start-2 flex justify-between"
        >
          <span>{shortDate.format(new Date(periods[0].day))}</span>
          <span
            className="absolute -translate-x-1/2"
            style={{ left: `${((middle + 0.5) / periods.length) * 100}%` }}
          >
            {shortDate.format(new Date(periods[middle].day))}
          </span>
          <span>
            {shortDate.format(new Date(periods[periods.length - 1].endDay))}
          </span>
        </div>
      </div>
      <details className="border-border border-t pt-2 text-sm">
        <summary className="focus-visible:ring-ring min-h-8 cursor-pointer rounded py-1.5 text-xs font-medium focus-visible:ring-2 focus-visible:outline-none">
          Daily totals
        </summary>
        <table className="w-full table-fixed text-xs tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th
                scope="col"
                className="py-1 text-left font-medium"
              >
                Date (UTC)
              </th>
              <th
                scope="col"
                className="py-1 text-right font-medium"
              >
                {label}
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr
                key={day.day}
                className="border-border border-t"
              >
                <th
                  scope="row"
                  className="py-1 text-left font-normal"
                >
                  {fullDate.format(new Date(day.day))}
                </th>
                <td className="py-1 text-right">
                  {formatMetric(day[field], metric)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export function UsageHistory() {
  const [range, setRange] = useState(7);
  const [model, setModel] = useState(ALL);
  const [level, setLevel] = useState(ALL);
  const [source, setSource] = useState(ALL);
  const [metric, setMetric] = useState<UsageDimension>("calls");
  const { data, isLoading, error, mutate } = useUsageHistory(range);
  const previousRange = data && data.days !== range;

  const models = new Map<string, string>();
  const levels = new Map<string, string>();
  const sources = new Set<string>();
  for (const bucket of data?.buckets ?? []) {
    models.set(modelKey(bucket), modelLabel(bucket));
    levels.set(
      JSON.stringify(bucket.thinking_level),
      levelLabel(bucket.thinking_level)
    );
    sources.add(bucket.billing_source);
  }
  const selectedModel = models.has(model) ? model : ALL;
  const selectedLevel = levels.has(level) ? level : ALL;
  const selectedSource = sources.has(source) ? source : ALL;
  const compareLabel = ([, a]: [string, string], [, b]: [string, string]) =>
    a.localeCompare(b);

  const daily = new Map<string, HistoryDay>();
  if (data) {
    const start = Date.parse(data.start);
    const end = Date.parse(data.end);
    for (let date = start; date <= end; date += UTC_DAY_MS) {
      const day = new Date(date).toISOString().slice(0, 10);
      daily.set(day, { day, ...EMPTY_TOTALS });
    }
  }
  const total = { ...EMPTY_TOTALS };
  const configurations = new Map<
    string,
    UsageTotals & { model: string; level: string }
  >();
  for (const bucket of data?.buckets ?? []) {
    const key = modelKey(bucket);
    const thinking = JSON.stringify(bucket.thinking_level);
    if (selectedModel !== ALL && selectedModel !== key) continue;
    if (selectedLevel !== ALL && selectedLevel !== thinking) continue;
    if (selectedSource !== ALL && selectedSource !== bucket.billing_source)
      continue;
    const day = daily.get(bucket.day);
    if (day) addUsage(day, bucket);
    addUsage(total, bucket);

    const configurationKey = JSON.stringify([
      bucket.provider,
      bucket.model,
      bucket.thinking_level,
    ]);
    const configuration = configurations.get(configurationKey) ?? {
      ...EMPTY_TOTALS,
      model: modelLabel(bucket),
      level: levelLabel(bucket.thinking_level),
    };
    addUsage(configuration, bucket);
    configurations.set(configurationKey, configuration);
  }
  const { field, label } = METRICS[metric];
  const ranked = [...configurations].sort(
    ([, a], [, b]) =>
      b[field] - a[field] ||
      a.model.localeCompare(b.model) ||
      a.level.localeCompare(b.level)
  );
  const peak = ranked[0]?.[1][field] || 1;

  return (
    <section
      className="@container/history space-y-3"
      aria-labelledby="usage-history-heading"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3
            id="usage-history-heading"
            className="text-base font-semibold tracking-tight"
          >
            Usage history
          </h3>
          {data && (
            <p className="text-muted-foreground text-xs">
              {fullDate.formatRange(new Date(data.start), new Date(data.end))}{" "}
              (UTC)
            </p>
          )}
        </div>
        <div className="min-w-36">
          <HistorySelect
            label="Date range"
            value={range}
            onChange={(event) => setRange(Number(event.target.value))}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </HistorySelect>
        </div>
      </div>
      {data && error && (
        <SettingsLoadError
          message={
            previousRange
              ? `Couldn’t load the last ${range} days. Showing the previous range.`
              : "Couldn’t refresh usage history."
          }
          onRetry={() => void mutate()}
        />
      )}
      {previousRange && !error && (
        <p
          role="status"
          className="text-muted-foreground text-xs"
        >
          Loading the last {range} days…
        </p>
      )}
      {!data && isLoading ? (
        <SettingsLoading />
      ) : !data ? (
        <SettingsLoadError
          message="Couldn’t load usage history."
          onRetry={() => void mutate()}
        />
      ) : data.buckets.length === 0 ? (
        <p className="settings-surface text-muted-foreground p-3 text-sm">
          No model activity in this range.
        </p>
      ) : (
        <>
          <div
            className={cn(
              "grid grid-cols-2 gap-2",
              sources.has("personal_copilot") && "@lg/history:grid-cols-3"
            )}
          >
            <HistorySelect
              label="Model"
              value={selectedModel}
              onChange={(event) => setModel(event.target.value)}
            >
              <option value={ALL}>All models</option>
              {[...models].sort(compareLabel).map(([key, name]) => (
                <option
                  key={key}
                  value={key}
                >
                  {name}
                </option>
              ))}
            </HistorySelect>
            <HistorySelect
              label="Thinking level"
              value={selectedLevel}
              onChange={(event) => setLevel(event.target.value)}
            >
              <option value={ALL}>All levels</option>
              {[...levels].sort(compareLabel).map(([key, name]) => (
                <option
                  key={key}
                  value={key}
                >
                  {name}
                </option>
              ))}
            </HistorySelect>
            {sources.has("personal_copilot") && (
              <HistorySelect
                label="Billing source"
                value={selectedSource}
                onChange={(event) => setSource(event.target.value)}
              >
                <option value={ALL}>All sources</option>
                {sources.has("org") && (
                  <option value="org">Organization</option>
                )}
                <option value="personal_copilot">Personal Copilot</option>
              </HistorySelect>
            )}
          </div>
          {ranked.length === 0 ? (
            <p className="settings-surface text-muted-foreground p-3 text-sm">
              No model activity matches these filters.
            </p>
          ) : (
            <>
              <div
                role="group"
                aria-label="Chart metric"
                className="grid grid-cols-3 gap-2"
              >
                {METRIC_ORDER.map((key) => {
                  const { field, label } = METRICS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-label={`${label}, ${formatMetric(total[field], key)}`}
                      aria-pressed={metric === key}
                      onClick={() => setMetric(key)}
                      className={cn(
                        "border-border/60 bg-card focus-visible:ring-ring pointer-press:scale-[0.97] flex min-w-0 cursor-pointer flex-col items-start justify-between gap-1 rounded-lg border px-2.5 py-2 text-left transition-[background-color,border-color,scale] duration-100 [transition-timing-function:var(--ease-out)] focus-visible:ring-2 focus-visible:transition-none focus-visible:outline-none motion-reduce:transition-none @lg/history:px-3",
                        metric === key
                          ? "border-primary/65 bg-primary/10"
                          : "hover:bg-accent/45"
                      )}
                    >
                      <span
                        className={cn(
                          "text-xs leading-tight",
                          metric === key
                            ? "text-foreground"
                            : "text-muted-foreground"
                        )}
                      >
                        {label}
                      </span>
                      <span className="text-base leading-tight font-semibold wrap-anywhere tabular-nums">
                        {formatMetric(total[field], key)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="grid items-start gap-3 @3xl/history:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <UsageTrend
                  days={[...daily.values()]}
                  metric={metric}
                  weekly={data.days === 90}
                />
                <div className="settings-surface min-w-0 p-3 @lg/history:p-4">
                  <h4 className="text-sm font-semibold">
                    By model and thinking level
                  </h4>
                  <p className="text-muted-foreground text-xs">{label}</p>
                  <ul className="mt-3 list-none space-y-3 p-0">
                    {ranked.map(([key, row]) => (
                      <li key={key}>
                        <div className="flex items-start justify-between gap-2 text-sm">
                          <div className="min-w-0 wrap-anywhere">
                            <p className="m-0 font-medium">{row.model}</p>
                            <p className="text-muted-foreground m-0 text-xs">
                              {row.level}
                            </p>
                          </div>
                          <span className="shrink-0 font-medium tabular-nums">
                            {formatMetric(row[field], metric)}
                          </span>
                        </div>
                        <div
                          aria-hidden="true"
                          className="bg-muted mt-1.5 h-1.5 overflow-hidden rounded-full"
                        >
                          <div
                            className="bg-primary h-full rounded-full"
                            style={{
                              width:
                                row[field] > 0
                                  ? `max(2px, ${(row[field] / peak) * 100}%)`
                                  : 0,
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
