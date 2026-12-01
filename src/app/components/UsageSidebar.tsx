"use client";

import { useState } from "react";
import { Gauge, GitBranch } from "lucide-react";
import { MeterFill } from "@/components/ui/meter-fill";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useTokenUsage } from "@/app/hooks/useTokenUsage";
import { RequestActions } from "./account-requests/RequestActions";
import { UsageDimensionToggle } from "./UsageDimensionToggle";
import { UsageHistory } from "./UsageHistory";
import {
  SettingsLoadError,
  SettingsLoading,
} from "./settings/SettingsFeedback";
import { SettingsContent } from "./settings/SettingsLayout";
import {
  formatUsageAmount,
  splitUsageByEnforcement,
  type UsageDimension,
} from "@/lib/usage";
import { useConnectivity } from "@/providers/ConnectivityProvider";

function usageBarClass(pct: number): string {
  if (pct >= 100) return "bg-destructive";
  if (pct >= 80) return "bg-(--color-warning)";
  return "bg-(--color-success)";
}

type UsageMeterProps = {
  label: string;
  used: number;
  limit: number;
  pct: number;
  isUnlimited: boolean;
  ariaLabel: string;
  dimension: UsageDimension;
};

/** One labelled usage meter for tokens, calls, or estimated model cost. */
function UsageMeter({
  label,
  used,
  limit,
  pct,
  isUnlimited,
  ariaLabel,
  dimension,
}: UsageMeterProps) {
  const clampedPct = Math.min(Math.max(pct, 0), 100);
  const detail = isUnlimited
    ? `${formatUsageAmount(used, dimension)} used · Unlimited`
    : `${formatUsageAmount(used, dimension)} / ${formatUsageAmount(
        limit,
        dimension
      )}`;
  return (
    <div className="settings-surface p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Gauge
            className="text-primary size-4 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-foreground text-sm font-semibold">
                {label}
              </span>
            </div>
            <div className="text-muted-foreground text-sm tabular-nums">
              {detail}
            </div>
          </div>
        </div>
        {!isUnlimited && (
          <span className="text-foreground font-mono text-sm font-semibold tabular-nums">
            {Math.round(pct)}%
          </span>
        )}
      </div>
      {!isUnlimited && (
        <div
          role="meter"
          aria-label={ariaLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(clampedPct)}
          aria-valuetext={`${Math.round(pct)}% used`}
          className="bg-muted/70 mt-2.5 h-1.5 overflow-hidden rounded-full"
        >
          <MeterFill
            percent={pct}
            className={usageBarClass(pct)}
          />
        </div>
      )}
      {!isUnlimited && pct >= 80 && (
        <div className="mt-2 flex items-center justify-end text-xs">
          <span
            className={
              pct >= 100
                ? "text-destructive font-semibold"
                : "font-semibold text-(--color-warning)"
            }
          >
            {pct >= 100 ? "Limit reached" : "Close to the limit"}
          </span>
        </div>
      )}
    </div>
  );
}

const BUDGET_LABELS: Record<UsageDimension, string> = {
  tokens: "Weekly token budget",
  calls: "Weekly call budget",
  cost: "Weekly cost budget",
};

/** Review weekly model usage and request changes to account limits. */
export function UsageSidebar({ threadId }: { threadId?: string | null } = {}) {
  const { data: usage, isLoading, mutate } = useTokenUsage();
  const {
    personalCopilotActive,
    personalCopilotGithubLogin,
    personalCopilotStatus,
  } = useConnectivity();
  const [usageView, setUsageView] = useState<UsageDimension>("tokens");
  const personalCopilotUsageHeading =
    personalCopilotStatus === "quota_exhausted"
      ? "Copilot quota exhausted"
      : personalCopilotStatus === "auth_error"
        ? "Copilot authorization required"
        : personalCopilotActive
          ? "Using personal GitHub Copilot credit"
          : "Personal Copilot activity";
  const personalCopilotUsageDescription =
    personalCopilotStatus === "quota_exhausted"
      ? "Your personal Copilot quota is exhausted. Organization usage remains separate."
      : personalCopilotStatus === "auth_error"
        ? "Re-authorize your personal Copilot account before agent calls can use it. Organization usage remains separate."
        : personalCopilotActive
          ? `Organization weekly quota is paused for agent calls${personalCopilotGithubLogin ? ` from @${personalCopilotGithubLogin}` : ""}.`
          : "These calls are audited separately from organization weekly limits.";
  const budget = usage
    ? splitUsageByEnforcement(usage, usageView).primary
    : null;

  return (
    <ScrollArea className="h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
      <SettingsContent className="@6xl/panel:max-w-5xl">
        {isLoading ? (
          <SettingsLoading />
        ) : !usage || !budget ? (
          <SettingsLoadError
            message="Couldn’t load your usage."
            onRetry={() => void mutate()}
          />
        ) : (
          <section
            className="space-y-3"
            aria-labelledby="weekly-usage-heading"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  id="weekly-usage-heading"
                  className="text-base font-semibold tracking-tight"
                >
                  Weekly usage
                </h3>
                <p className="text-muted-foreground text-xs">
                  {usage.display_reset && usage.display_reset !== "-"
                    ? `Resets in ${usage.display_reset}`
                    : "Your week starts when you first use a model."}
                </p>
              </div>
              <UsageDimensionToggle
                value={usageView}
                onChange={setUsageView}
              />
            </div>
            <UsageMeter
              label={BUDGET_LABELS[budget.dimension]}
              used={budget.used}
              limit={budget.limit}
              pct={budget.pct}
              isUnlimited={budget.isUnlimited}
              ariaLabel={`${BUDGET_LABELS[budget.dimension]} usage`}
              dimension={budget.dimension}
            />
            {(personalCopilotActive ||
              (usage.personal_copilot_calls ?? 0) > 0 ||
              (usage.personal_copilot_weighted_tokens ?? 0) > 0) && (
              <section
                className="border-primary/25 bg-primary/5 rounded-lg border p-3"
                aria-labelledby="personal-copilot-usage-heading"
              >
                <div className="flex items-start gap-2.5">
                  <GitBranch
                    className="text-primary mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <h4
                      id="personal-copilot-usage-heading"
                      className="text-sm font-semibold"
                    >
                      {personalCopilotUsageHeading}
                    </h4>
                    <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                      {personalCopilotUsageDescription}
                    </p>
                    <dl className="mt-3 grid grid-cols-2 gap-2">
                      <div className="border-border/60 bg-background/70 rounded-md border p-2">
                        <dt className="text-xxs text-muted-foreground font-medium tracking-wide uppercase">
                          Calls
                        </dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                          {(usage.personal_copilot_calls ?? 0).toLocaleString()}
                        </dd>
                      </div>
                      <div className="border-border/60 bg-background/70 rounded-md border p-2">
                        <dt className="text-xxs text-muted-foreground font-medium tracking-wide uppercase">
                          Weighted tokens
                        </dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                          {(
                            usage.personal_copilot_weighted_tokens ?? 0
                          ).toLocaleString()}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </section>
            )}
          </section>
        )}
        <UsageHistory />
        <RequestActions
          location="usage"
          threadId={threadId}
        />
      </SettingsContent>
    </ScrollArea>
  );
}
