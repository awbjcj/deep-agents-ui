"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { BatchToolApprovalInterrupt } from "@/app/components/BatchToolApprovalInterrupt";
import { ToolApprovalInterrupt } from "@/app/components/ToolApprovalInterrupt";
import type {
  ApprovalDecisions,
  ApprovalInterrupt,
} from "@/app/utils/interruptResume";
import type {
  ReviewConfig,
  ToolApprovalInterruptData,
} from "@/app/types/types";

function reviewGroup(interrupt: ApprovalInterrupt) {
  const value = interrupt.value as
    Partial<ToolApprovalInterruptData> | undefined;
  if (
    !interrupt.id ||
    !Array.isArray(value?.action_requests) ||
    !value.action_requests.length
  ) {
    return null;
  }
  const configs = new Map<string, ReviewConfig>();
  if (Array.isArray(value.review_configs)) {
    for (const config of value.review_configs) {
      const actionName = config?.actionName ?? config?.action_name;
      if (actionName) {
        configs.set(actionName, {
          actionName,
          allowedDecisions: config.allowedDecisions ?? config.allowed_decisions,
        });
      }
    }
  }
  return {
    id: interrupt.id,
    interrupt,
    actions: value.action_requests,
    configs: value.action_requests.map((action) => configs.get(action.name)),
  };
}

type ReviewGroup = NonNullable<ReturnType<typeof reviewGroup>>;
type SubmitReview = (
  resume: ApprovalDecisions,
  reviewed: readonly ApprovalInterrupt[]
) => void;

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
  submittingIds,
  onSubmit,
}: {
  interrupts: readonly ApprovalInterrupt[];
  submittingIds: readonly string[];
  onSubmit: SubmitReview;
}) {
  const [reviewTogether, setReviewTogether] = useState(false);
  const groups = interrupts.map(reviewGroup).filter((group) => group !== null);
  const canReviewTogether =
    groups.length > 1 &&
    new Set(groups.map((group) => group.id)).size === groups.length;
  const separate = groups.map((group) => (
    <ReviewPanel
      key={JSON.stringify([group.id, group.interrupt.value])}
      group={group}
      isLoading={submittingIds.includes(group.id)}
      onSubmit={onSubmit}
    />
  ));
  if (!canReviewTogether) return separate;
  return (
    <>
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
        <BatchToolApprovalInterrupt
          key={JSON.stringify(
            groups.map(({ id, interrupt }) => [id, interrupt.value])
          )}
          actionRequests={groups.flatMap((group) => group.actions)}
          reviewConfigs={groups.flatMap((group) => group.configs)}
          isLoading={groups.some((group) => submittingIds.includes(group.id))}
          onResume={({ decisions }) => {
            let offset = 0;
            const resume: ApprovalDecisions = {};
            for (const group of groups) {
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
              groups.map((group) => group.interrupt)
            );
          }}
        />
      ) : (
        separate
      )}
    </>
  );
}
