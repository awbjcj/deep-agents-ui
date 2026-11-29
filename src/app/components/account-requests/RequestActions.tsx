"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  History,
  Plus,
} from "lucide-react";
import useSWR, { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  getAccountRequestOptions,
  requestGroups,
  requestLabels,
  type AccountRequestOption,
  type AccountRequestType,
} from "@/lib/account-requests";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/utils";
import { RequestDialogHeader } from "./RequestDialogHeader";
import { RequestForm } from "./RequestForm";
import { RequestHistory } from "./RequestHistory";

const actions: Record<
  AccountRequestType,
  { title: string; description: string; pending?: string }
> = {
  usage_reset: {
    title: "Request a usage reset",
    pending: "View pending reset",
    description:
      "An admin can reset this week's weighted tokens, model calls, and estimated model cost.",
  },
  token_limit_increase: {
    title: "Request a higher token limit",
    pending: "View pending limit increase",
    description:
      "An admin can increase your weighted-token limit until the end of this usage cycle. Model-call and cost limits still apply.",
  },
  call_limit_increase: {
    title: "Request a higher call limit",
    description:
      "An admin can increase your weekly model-call limit until the end of this usage cycle.",
  },
  cost_limit_increase: {
    title: "Request a higher cost limit",
    description:
      "An admin can increase your weekly estimated model-cost limit until the end of this usage cycle.",
  },
  developer_access: {
    title: "Request developer access",
    pending: "View pending access request",
    description:
      "Tell the admin which tools or workflows you need for your work.",
  },
  scope_access: {
    title: "Request knowledge scope access",
    description: "Choose the knowledge scope and access level you need.",
  },
  model_access: {
    title: "Request another model",
    description: "Choose a model and tell the admin why you need it.",
  },
  tool_access: {
    title: "Request tool access",
    description: "Choose a tool and tell the admin why you need it.",
  },
  usage_discrepancy_report: {
    title: "Report incorrect usage",
    description:
      "Your current usage totals will be included for the admin to review.",
  },
  missing_data_source_report: {
    title: "Report a missing data source",
    description:
      "Identify the source you expected to find and describe what is missing.",
  },
  account_deletion: {
    title: "Request account deletion",
    pending: "View pending deletion request",
    description:
      "Your account stays active until an admin deletes it. Account records and saved connection credentials covered by the app's deletion process are removed. Shared project records and content in connected services are retained.",
  },
};

const usageTypes = [
  ...requestGroups.Quotas,
  "usage_discrepancy_report",
] as const;
const actionClassName =
  "h-auto min-h-touch w-full min-w-0 justify-start gap-2 px-2.5 py-2 text-left leading-snug whitespace-normal";

interface RequestActionsProps {
  location: "usage" | "account" | "model" | "tool";
  focusRequestId?: string;
  onFocusConsumed?: () => void;
  toolId?: string;
  toolLabel?: string;
  developerTool?: boolean;
  threadId?: string | null;
}

export function RequestActions({
  location,
  focusRequestId,
  onFocusConsumed,
  toolId,
  toolLabel,
  developerTool,
  threadId,
}: RequestActionsProps) {
  const { user } = useAuth();
  const headingId = useId();
  const userId = user?.user_id;
  const isAccount = location === "account";
  const isUsage = location === "usage";
  const isTool = location === "tool";
  const { data, error, mutate } = useSWR(
    userId ? ["account-request-options", userId] : null,
    getAccountRequestOptions
  );
  const { mutate: mutateCache } = useSWRConfig();
  const [panel, setPanel] = useState<
    AccountRequestType | "history" | "hub" | undefined
  >(focusRequestId ? "history" : undefined);
  const [requestId, setRequestId] = useState(focusRequestId);
  const [submitted, setSubmitted] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialogHeading = useRef<HTMLHeadingElement>(null);
  const active = data?.find((item) => item.type === panel);
  const details = active ? actions[active.type] : undefined;
  const types: readonly AccountRequestType[] = isUsage
    ? usageTypes
    : location === "model"
      ? ["model_access"]
      : [developerTool ? "developer_access" : "tool_access"];

  useEffect(() => {
    if (focusRequestId) {
      setPanel("history");
      setRequestId(focusRequestId);
      setSubmitted(false);
      onFocusConsumed?.();
    }
  }, [focusRequestId, onFocusConsumed]);

  function showHistory(id?: string, wasSubmitted = false) {
    setRequestId(id);
    setSubmitted(wasSubmitted);
    setPanel("history");
    if (wasSubmitted) {
      void mutate();
      void mutateCache(["my-account-requests", userId]);
    }
    requestAnimationFrame(() => dialogHeading.current?.focus());
  }

  function openRequest(option: AccountRequestOption) {
    if (option.pending_request_id) showHistory(option.pending_request_id);
    else {
      setPanel(option.type);
      requestAnimationFrame(() => dialogHeading.current?.focus());
    }
  }

  function actionButton(option: AccountRequestOption, fromHub = false) {
    const action = actions[option.type];
    const pending = option.pending_request_id;
    const capReached =
      option.pending_cap != null &&
      (option.pending_count ?? 0) >= option.pending_cap;
    const canOpen = option.available || pending || capReached;
    return (
      <Button
        key={option.type}
        size="sm"
        variant={fromHub ? "ghost" : isTool ? "link" : "outline"}
        type="button"
        aria-label={
          toolLabel && !fromHub
            ? developerTool
              ? "Request developer access for " + toolLabel
              : "Request access to " + toolLabel
            : undefined
        }
        disabled={!canOpen}
        className={
          isTool
            ? "min-h-touch h-auto justify-start justify-self-start px-0 text-left"
            : actionClassName
        }
        onClick={(event) => {
          if (!fromHub) trigger.current = event.currentTarget;
          openRequest(option);
        }}
      >
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className="block">
            {pending
              ? (action.pending ??
                "View pending " + requestLabels[option.type].toLowerCase())
              : location === "tool" && !developerTool
                ? "Request access"
                : action.title}
          </span>
          {fromHub && !canOpen && option.disabled_reason && (
            <span className="text-muted-foreground block text-xs font-normal">
              {option.disabled_reason}
            </span>
          )}
          {fromHub &&
            option.pending_count != null &&
            option.pending_count > 0 && (
              <span className="text-muted-foreground block text-xs font-normal">
                {option.pending_count}
                {option.pending_cap != null
                  ? " of " + option.pending_cap
                  : ""}{" "}
                pending
              </span>
            )}
        </span>
        {!isTool && (
          <ChevronRight
            className="text-muted-foreground size-4"
            aria-hidden="true"
          />
        )}
      </Button>
    );
  }

  if (!userId) return null;

  const options =
    data?.filter(
      (option) =>
        types.includes(option.type) &&
        (option.available ||
          option.pending_request_id ||
          (option.pending_cap != null &&
            option.pending_count === option.pending_cap))
    ) ?? [];
  if (!isAccount && !options.length && !(isUsage && error)) return null;

  return (
    <>
      <section
        aria-labelledby={isUsage || isAccount ? headingId : undefined}
        className={cn(
          "min-w-0 space-y-3",
          isAccount && "settings-surface p-3",
          isUsage && "border-border/70 border-t pt-3"
        )}
      >
        {(isUsage || isAccount) && (
          <h3
            id={headingId}
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <ClipboardList
              className="text-primary size-4 shrink-0"
              aria-hidden="true"
            />
            {isAccount ? "Account requests" : "Usage requests"}
          </h3>
        )}
        {error && (
          <p
            role="alert"
            className="text-muted-foreground text-xs"
          >
            Could not load request options.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void mutate()}
            >
              Try again
            </button>
          </p>
        )}
        <div
          ref={controls}
          className="grid gap-1.5"
        >
          {isAccount ? (
            <>
              <Button
                size="sm"
                type="button"
                variant="outline"
                className={actionClassName}
                onClick={(event) => {
                  trigger.current = event.currentTarget;
                  setPanel("hub");
                }}
              >
                <Plus
                  className="text-primary size-4"
                  aria-hidden="true"
                />
                <span className="flex-1">New request</span>
                <ChevronRight
                  className="text-muted-foreground size-4"
                  aria-hidden="true"
                />
              </Button>
              <Button
                size="sm"
                type="button"
                variant="outline"
                className={actionClassName}
                onClick={(event) => {
                  trigger.current = event.currentTarget;
                  showHistory();
                }}
              >
                <History
                  className="text-primary size-4"
                  aria-hidden="true"
                />
                <span className="flex-1">My requests</span>
                <ChevronRight
                  className="text-muted-foreground size-4"
                  aria-hidden="true"
                />
              </Button>
            </>
          ) : (
            options.map((option) => actionButton(option))
          )}
        </div>
      </section>

      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setPanel(undefined);
        }}
      >
        <DialogContent
          className="grid-cols-[minmax(0,1fr)]"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            dialogHeading.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (trigger.current?.isConnected) trigger.current.focus();
            else
              controls.current
                ?.querySelector<HTMLButtonElement>("button:enabled")
                ?.focus();
          }}
        >
          <RequestDialogHeader
            title={
              details?.title ??
              (panel === "hub" ? "New request" : "My requests")
            }
            titleRef={dialogHeading}
            description={
              details?.description ??
              (panel === "hub"
                ? "Choose what you would like an administrator to review."
                : "Track your requests and withdraw ones awaiting review.")
            }
          />
          {panel === "hub" && (
            <div className="grid gap-3 sm:grid-cols-2 sm:items-start">
              {!data && !error && (
                <p
                  role="status"
                  className="text-muted-foreground text-sm"
                >
                  Loading request options…
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="text-destructive text-sm"
                >
                  Could not load request options.{" "}
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => void mutate()}
                  >
                    Try again
                  </Button>
                </p>
              )}
              {data &&
                Object.entries(requestGroups).map(([group, groupTypes]) => {
                  const groupOptions = groupTypes.flatMap(
                    (type) => data.find((option) => option.type === type) ?? []
                  );
                  if (!groupOptions.length) return null;
                  return (
                    <section
                      key={group}
                      aria-label={group}
                      className="border-border/70 bg-muted/30 min-w-0 rounded-lg border p-1.5"
                    >
                      <h3 className="text-muted-foreground px-2.5 pt-1.5 pb-1 text-xs font-semibold">
                        {group}
                      </h3>
                      <div className="grid">
                        {groupOptions.map((option) =>
                          actionButton(option, true)
                        )}
                      </div>
                    </section>
                  );
                })}
            </div>
          )}
          {panel === "history" && (
            <>
              {submitted && (
                <p
                  role="status"
                  className="bg-primary/10 text-primary rounded-lg px-3 py-2 text-sm font-medium"
                >
                  Request sent to the admins.
                </p>
              )}
              <RequestHistory
                key={requestId ?? "all"}
                userId={userId}
                requestId={requestId}
                onChange={() => void mutate()}
              />
            </>
          )}
          {active && (
            <>
              {isAccount && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="justify-self-start"
                  onClick={() => {
                    setPanel("hub");
                    requestAnimationFrame(() => dialogHeading.current?.focus());
                  }}
                >
                  <ArrowLeft aria-hidden="true" /> Back to request types
                </Button>
              )}
              {active.type === "developer_access" &&
                !!active.developer_capabilities?.length && (
                  <ul className="bg-muted/50 list-inside list-disc rounded-lg px-3 py-2 text-sm wrap-anywhere">
                    {active.developer_capabilities.map((capability) => (
                      <li key={capability}>{capability}</li>
                    ))}
                  </ul>
                )}
              <RequestForm
                key={active.type}
                option={active}
                userId={userId}
                toolId={toolId}
                threadId={threadId}
                onSubmitted={(id) => showHistory(id, true)}
                onView={showHistory}
                onDeveloperAccess={() => {
                  const option = data?.find(
                    ({ type }) => type === "developer_access"
                  );
                  if (option && (option.available || option.pending_request_id))
                    openRequest(option);
                }}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
