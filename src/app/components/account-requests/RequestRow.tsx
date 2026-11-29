import { cn } from "@/lib/utils";
import {
  formatQuotaAmount,
  isQuotaRequest,
  isReport,
  requestDate,
  requestLabels,
  sourceSystems,
  type AccountRequest,
  type QuotaRequestType,
  type RequestUsage,
} from "@/lib/account-requests";

const statuses = {
  pending: { label: "Pending", className: "bg-primary/10 text-primary" },
  fulfilled: { label: "Completed", className: "bg-muted text-foreground" },
  declined: { label: "Declined", className: "bg-muted text-muted-foreground" },
  withdrawn: {
    label: "Withdrawn",
    className: "bg-muted text-muted-foreground",
  },
  closed: { label: "Closed", className: "bg-muted text-muted-foreground" },
} as const;

export function RequestRow({
  row,
  requester,
  focused,
  children,
}: {
  row: AccountRequest;
  requester?: string;
  focused?: boolean;
  children?: React.ReactNode;
}) {
  const status = statuses[row.status];
  const { details, result } = row;
  return (
    <li
      tabIndex={focused ? -1 : undefined}
      aria-current={focused ? "true" : undefined}
      className={cn(
        "border-border/60 bg-background/60 m-0 flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2 rounded-lg border px-3 py-2.5",
        focused && "border-primary/60 ring-primary/20 ring-1"
      )}
    >
      <div className="min-w-0 flex-[1_1_12rem] space-y-1 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <strong className="text-sm font-semibold">
            {requestLabels[row.type]}
          </strong>
          <span
            className={cn(
              "rounded-md px-2 py-0.5 text-xs font-medium",
              status.className
            )}
          >
            {row.status === "fulfilled" && isReport(row.type)
              ? "Resolved"
              : status.label}
          </span>
        </div>
        {details?.type === "scope_access" && (
          <p className="text-sm">
            {details.scope_display_name ?? details.scope_id} ·{" "}
            {details.requested_access} access requested
          </p>
        )}
        {details?.type === "model_access" && (
          <p className="text-sm">
            {details.display_name ?? details.model} · {details.provider}
          </p>
        )}
        {details?.type === "tool_access" && (
          <p className="text-sm">{details.display_name ?? details.tool_id}</p>
        )}
        {details?.type === "missing_data_source_report" && (
          <p className="text-sm">
            {sourceSystems[details.source_system]} · {details.source_identifier}
          </p>
        )}
        {details?.type === "usage_discrepancy_report" && (
          <div className="bg-muted/50 rounded-md px-2 py-1.5 text-xs">
            <p className="font-medium">Usage when reported</p>
            <UsageCounts usage={details.usage_snapshot} />
            {details.thread_id && (
              <p>Conversation reference · {details.thread_id}</p>
            )}
          </div>
        )}
        <div className="text-muted-foreground flex flex-wrap items-baseline gap-x-2 text-xs">
          {requester && (
            <span className="text-foreground font-medium">{requester}</span>
          )}
          <time dateTime={row.created_at}>{requestDate(row.created_at)}</time>
        </div>
        {row.reason && (
          <p className="m-0 text-sm whitespace-pre-wrap">{row.reason}</p>
        )}
        {row.decision_reason && (
          <p className="text-muted-foreground m-0 text-sm whitespace-pre-wrap">
            {row.decision_reason}
          </p>
        )}
        {result &&
          "approved_limit" in result &&
          isQuotaRequest(result.type) && (
            <p className="m-0 text-sm">
              {formatQuotaAmount(result.type, result.approved_limit)} until{" "}
              {requestDate(result.expires_at)}.
            </p>
          )}
        {result?.type === "scope_access" && result.approved_access && (
          <p className="text-sm">Granted {result.approved_access} access.</p>
        )}
        {(result?.type === "model_access" ||
          result?.type === "tool_access") && (
          <p className="text-sm">
            {result.expires_at
              ? "Access expires " + requestDate(result.expires_at)
              : "Permanent access granted."}
          </p>
        )}
        {result && "resolution_note" in result && result.resolution_note && (
          <p className="text-sm whitespace-pre-wrap">
            <strong>Resolution</strong> · {result.resolution_note}
          </p>
        )}
      </div>
      {children && <div className="ml-auto">{children}</div>}
    </li>
  );
}

export function UsageCounts({ usage }: { usage?: RequestUsage | null }) {
  if (!usage) return null;
  const quotas = [
    {
      type: "token_limit_increase",
      label: "Weighted tokens",
      used: usage.used,
      limit: usage.token_limit,
    },
    {
      type: "call_limit_increase",
      label: "Model calls",
      used: usage.calls_used,
      limit: usage.calls_limit,
    },
    {
      type: "cost_limit_increase",
      label: "Estimated cost",
      used: usage.cost_used_micros,
      limit: usage.cost_limit_micros,
    },
  ] satisfies {
    type: QuotaRequestType;
    label: string;
    used?: number | null;
    limit?: number | null;
  }[];
  return (
    <div className="text-muted-foreground">
      <dl className="my-1 space-y-0.5">
        {quotas.map(
          ({ type, label, used, limit }) =>
            used != null && (
              <div
                key={type}
                className="flex flex-wrap items-baseline justify-between gap-x-2"
              >
                <dt>{label}</dt>
                <dd className="m-0 text-right tabular-nums">
                  {type === "cost_limit_increase"
                    ? formatQuotaAmount(type, used)
                    : used.toLocaleString()}
                  {limit != null && (
                    <>
                      {" "}
                      /{" "}
                      {limit === 0
                        ? "Unlimited"
                        : type === "cost_limit_increase"
                          ? formatQuotaAmount(type, limit)
                          : limit.toLocaleString()}
                    </>
                  )}
                </dd>
              </div>
            )
        )}
      </dl>
      {usage.cycle_end && <p>Cycle ends {requestDate(usage.cycle_end)}.</p>}
    </div>
  );
}
