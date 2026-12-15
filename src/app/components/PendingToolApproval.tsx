"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Clock3 } from "lucide-react";
import { actionApprovalPermissions } from "@/lib/autopilot";
import { Button } from "@/components/ui/button";
import { BatchToolApprovalInterrupt } from "@/app/components/BatchToolApprovalInterrupt";
import { ToolApprovalInterrupt } from "@/app/components/ToolApprovalInterrupt";
import {
  approvalReviewKey,
  type ApprovalDecisions,
  type ApprovalInterrupt,
} from "@/app/utils/interruptResume";
import type {
  ReviewConfig,
  ToolApprovalInterruptData,
} from "@/app/types/types";

function reviewGroup(
  interrupt: ApprovalInterrupt,
  readTools?: ReadonlySet<string>
) {
  const value = interrupt.value as
    Partial<ToolApprovalInterruptData> | undefined;
  if (
    !interrupt.id ||
    !Array.isArray(value?.action_requests) ||
    !value.action_requests.length ||
    value.action_requests.some(
      (action) =>
        typeof action?.name !== "string" ||
        !action.name.trim() ||
        !action.args ||
        typeof action.args !== "object" ||
        Array.isArray(action.args) ||
        (action.description != null && typeof action.description !== "string")
    ) ||
    (value.review_configs !== undefined && !Array.isArray(value.review_configs))
  ) {
    return null;
  }
  const parsedConfigs: ReviewConfig[] = [];
  if (Array.isArray(value.review_configs)) {
    for (const config of value.review_configs) {
      const actionName = config?.actionName ?? config?.action_name;
      if (actionName) {
        const allowedDecisions =
          config.allowedDecisions ?? config.allowed_decisions;
        if (
          allowedDecisions !== undefined &&
          (!Array.isArray(allowedDecisions) ||
            !allowedDecisions.some(
              (decision) =>
                decision === "approve" ||
                decision === "reject" ||
                decision === "edit"
            ))
        )
          return null;
        parsedConfigs.push({
          actionName,
          allowedDecisions,
        });
      }
    }
  }
  const positional =
    parsedConfigs.length === value.action_requests.length &&
    parsedConfigs.every(
      (config, index) =>
        config.actionName === value.action_requests[index]!.name
    );
  const configsByName = new Map<string, ReviewConfig>();
  if (!positional) {
    const allDecisions: ("approve" | "reject" | "edit")[] = [
      "approve",
      "reject",
      "edit",
    ];
    for (const config of parsedConfigs) {
      const previous = configsByName.get(config.actionName);
      if (!previous) {
        configsByName.set(config.actionName, config);
        continue;
      }
      const prevSet = new Set(previous.allowedDecisions ?? allDecisions);
      const nextList = config.allowedDecisions ?? allDecisions;
      configsByName.set(config.actionName, {
        actionName: config.actionName,
        allowedDecisions: nextList.filter((decision) => prevSet.has(decision)),
      });
    }
  }
  let coveredReads = value.action_requests.map(() => false);
  if (readTools) {
    try {
      coveredReads = actionApprovalPermissions(interrupt).map(
        ({ name, canApprove }) => canApprove && readTools.has(name)
      );
    } catch {
      // A review outside the automatic approval contract stays manual.
    }
  }
  return {
    coveredReads,
    id: interrupt.id,
    key: approvalReviewKey(interrupt),
    interrupt,
    actions: value.action_requests,
    configs: value.action_requests.map((action, index) =>
      positional ? parsedConfigs[index] : configsByName.get(action.name)
    ),
  };
}

type ReviewGroup = NonNullable<ReturnType<typeof reviewGroup>>;
type SubmitReview = (
  resume: ApprovalDecisions,
  reviewed: readonly ApprovalInterrupt[]
) => void;

function queuedActionNames(
  actions: ToolApprovalInterruptData["action_requests"]
) {
  const counts = new Map<string, number>();
  for (const { name } of actions) counts.set(name, (counts.get(name) ?? 0) + 1);
  return Array.from(counts, ([name, count]) =>
    count > 1 ? `${name} ×${count}` : name
  ).join(", ");
}

function QueueAge() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span
      aria-hidden="true"
      className="shrink-0 tabular-nums"
    >
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

/** Keep a batch's reviewed choices mounted while its request waits in the queue. */
function QueuedReview({
  queued,
  submitting,
  actions,
  children,
}: {
  queued: boolean;
  submitting: boolean;
  actions: ToolApprovalInterruptData["action_requests"];
  children: ReactNode;
}) {
  const statusRef = useRef<HTMLParagraphElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const wasQueued = useRef(queued);
  // Hiding the panel would drop keyboard focus to <body>; hand it to the
  // queued status, and back to the panel once neither queued nor submitting.
  useLayoutEffect(() => {
    const active = document.activeElement;
    const lost = !active || active === document.body;
    if (wasQueued.current !== queued) {
      wasQueued.current = queued;
      if (queued && (lost || panelRef.current?.contains(active))) {
        statusRef.current?.focus();
        restoreFocus.current = true;
      }
    }
    if (!queued && !submitting && restoreFocus.current) {
      restoreFocus.current = false;
      if (lost) {
        panelRef.current
          ?.querySelector<HTMLElement>("button:not(:disabled), textarea, input")
          ?.focus();
      }
    }
  }, [queued, submitting]);
  return (
    <>
      {queued && (
        <p
          ref={statusRef}
          tabIndex={-1}
          role="status"
          className="text-muted-foreground mt-4 flex items-start gap-2 text-sm outline-none"
        >
          <Clock3
            size={16}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <span className="min-w-0">
            Decision queued for{" "}
            <code className="wrap-anywhere">{queuedActionNames(actions)}</code>.
            Waiting for the current run to pause or finish.
          </span>
          <QueueAge />
        </p>
      )}
      <div
        ref={panelRef}
        hidden={queued}
      >
        {children}
      </div>
    </>
  );
}

function ReviewPanel({
  group,
  onSubmit,
  isLoading,
}: {
  group: ReviewGroup;
  onSubmit: SubmitReview;
  isLoading: boolean;
}) {
  const { id, interrupt, actions, configs } = group;
  const onResume = (value: ApprovalDecisions[string]) =>
    onSubmit({ [id]: value }, [interrupt]);
  if (actions.length > 1) {
    return (
      <BatchToolApprovalInterrupt
        actionRequests={actions}
        coveredReads={group.coveredReads}
        reviewConfigs={configs}
        onResume={onResume}
        isLoading={isLoading}
      />
    );
  }

  return (
    <div className="mt-4 flex w-full flex-col gap-3">
      <ToolApprovalInterrupt
        actionRequest={actions[0]}
        reviewConfig={configs[0]}
        onResume={onResume}
        isLoading={isLoading}
      />
    </div>
  );
}

/** Render concurrent reviews with controls bound to their own interrupt IDs. */
export function PendingToolApprovals({
  interrupts,
  readTools,
  submittingIds,
  queuedIds = [],
  onSubmit,
}: {
  interrupts: readonly ApprovalInterrupt[];
  readTools?: ReadonlySet<string>;
  submittingIds: readonly string[];
  queuedIds?: readonly string[];
  onSubmit: SubmitReview;
}) {
  const [reviewTogether, setReviewTogether] = useState(false);
  const groups = interrupts
    .map((item) => reviewGroup(item, readTools))
    .filter((group) => group !== null);
  const inFlightGroups = groups.filter(
    (group) => submittingIds.includes(group.id) || queuedIds.includes(group.id)
  );
  const idleGroups = groups.filter(
    (group) =>
      !submittingIds.includes(group.id) && !queuedIds.includes(group.id)
  );
  const canReviewTogether =
    idleGroups.length > 1 &&
    new Set(idleGroups.map((group) => group.id)).size === idleGroups.length;
  const unavailable = groups.length < interrupts.length && (
    <p
      role="alert"
      className="text-destructive mt-4 text-sm"
    >
      An approval could not be displayed. Refresh the conversation to try again.
    </p>
  );
  const renderSeparateGroup = (group: ReviewGroup) => {
    const submitting = submittingIds.includes(group.id);
    return (
      <QueuedReview
        key={group.key}
        actions={group.actions}
        queued={queuedIds.includes(group.id)}
        submitting={submitting}
      >
        <ReviewPanel
          group={group}
          isLoading={submitting}
          onSubmit={onSubmit}
        />
      </QueuedReview>
    );
  };
  if (!canReviewTogether)
    return (
      <>
        {unavailable}
        {groups.map(renderSeparateGroup)}
      </>
    );
  const idleActions = idleGroups.flatMap((group) => group.actions);
  return (
    <>
      {unavailable}
      {inFlightGroups.map(renderSeparateGroup)}
      <div className="mt-4 flex justify-end">
        <Button
          variant="outline"
          aria-pressed={reviewTogether}
          onClick={() => setReviewTogether((previous) => !previous)}
        >
          {reviewTogether ? "Review separately" : "Review together"}
        </Button>
      </div>
      {reviewTogether ? (
        <QueuedReview
          queued={false}
          submitting={false}
          actions={idleActions}
        >
          <BatchToolApprovalInterrupt
            key={JSON.stringify(idleGroups.map(({ key }) => key))}
            coveredReads={idleGroups.flatMap((group) => group.coveredReads)}
            actionRequests={idleActions}
            reviewConfigs={idleGroups.flatMap((group) => group.configs)}
            isLoading={false}
            onResume={({ decisions }) => {
              let offset = 0;
              const resume: ApprovalDecisions = {};
              for (const group of idleGroups) {
                resume[group.id] = {
                  decisions: decisions.slice(
                    offset,
                    offset + group.actions.length
                  ),
                };
                offset += group.actions.length;
              }
              onSubmit(
                resume,
                idleGroups.map((group) => group.interrupt)
              );
            }}
          />
        </QueuedReview>
      ) : (
        idleGroups.map(renderSeparateGroup)
      )}
    </>
  );
}
