"use client";

import { useCallback, useId, useState } from "react";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToolApprovalInterrupt } from "@/app/components/ToolApprovalInterrupt";
import { cn } from "@/lib/utils";
import type {
  ActionRequest,
  HumanDecision,
  ResumeInterruptValue,
  ReviewConfig,
} from "@/app/types/types";

interface BatchToolApprovalInterruptProps {
  actionRequests: ActionRequest[];
  coveredReads?: readonly boolean[];
  reviewConfigs?: Array<ReviewConfig | undefined>;
  onResume: (value: ResumeInterruptValue) => void;
  isLoading?: boolean;
}

const isHumanDecision = (
  decision: HumanDecision | null
): decision is HumanDecision => decision !== null;

export function BatchToolApprovalInterrupt({
  actionRequests,
  coveredReads,
  reviewConfigs,
  onResume,
  isLoading,
}: BatchToolApprovalInterruptProps) {
  const [manualDecisions, setDecisions] = useState<Array<HumanDecision | null>>(
    () => actionRequests.map(() => null)
  );
  // Derive defaults so switching back to Interactive withdraws only automatic decisions.
  const decisions = manualDecisions.map(
    (decision, index) =>
      decision ?? (coveredReads?.[index] ? { type: "approve" as const } : null)
  );
  const reviewedDecisions = decisions.filter(isHumanDecision);
  const reviewedCount = reviewedDecisions.length;
  const canSubmit =
    actionRequests.length > 0 && reviewedCount === actionRequests.length;

  const handleDecisionChange = useCallback(
    (index: number, decision: HumanDecision) => {
      setDecisions((prev) => {
        const next = [...prev];
        next[index] = decision;
        return next;
      });
    },
    []
  );

  // The mode hook owns dispatch and checkpoint validation for all-read batches.
  const automatic = canSubmit && manualDecisions.every((decision) => !decision);
  const handleSubmit = () => {
    if (!canSubmit || isLoading) {
      return;
    }

    onResume({ decisions: reviewedDecisions });
  };

  const remaining = actionRequests.length - reviewedCount;
  const hintId = useId();

  // A fully covered batch has no choices left to make. Keep only the status
  // until the server accepts the resume, even during a slow checkpoint read.
  if (automatic) {
    return (
      <p
        role="status"
        className="text-muted-foreground mt-4 text-sm"
      >
        Approving reads automatically
      </p>
    );
  }

  return (
    <section
      aria-labelledby={`${hintId}-title`}
      className="border-warning bg-card text-foreground mt-4 flex w-full min-w-0 flex-col gap-3 rounded-xl border p-2 sm:p-4"
    >
      <header className="flex flex-wrap items-start justify-between gap-2 px-1 pt-1 sm:px-0 sm:pt-0">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            aria-hidden="true"
            className="bg-warning-primary text-warning mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md"
          >
            <ShieldAlert
              size={15}
              strokeWidth={2.25}
            />
          </span>
          <div className="min-w-0">
            <h3
              id={`${hintId}-title`}
              className="text-sm leading-5 font-semibold tracking-tight"
            >
              Review pending actions
            </h3>
            <p className="text-muted-foreground text-xs">
              Choose what to do with each action, then select Continue.
            </p>
          </div>
        </div>
        <span
          role="status"
          aria-atomic="true"
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums",
            canSubmit
              ? "border-success bg-success-primary text-success"
              : "border-warning bg-warning-primary text-warning"
          )}
        >
          {canSubmit && (
            <CheckCircle2
              aria-hidden="true"
              size={13}
            />
          )}
          {reviewedCount} of {actionRequests.length} reviewed
        </span>
      </header>

      <ol className="space-y-2">
        {actionRequests.map((actionRequest, index) => (
          <li key={`${actionRequest.name}-${index}`}>
            <ToolApprovalInterrupt
              actionRequest={actionRequest}
              reviewConfig={reviewConfigs?.[index]}
              onDecisionChange={(decision) =>
                handleDecisionChange(index, decision)
              }
              currentDecision={decisions[index] ?? undefined}
              isLoading={isLoading}
              embedded
            />
          </li>
        ))}
      </ol>

      <footer className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 px-1 pb-1 sm:px-0 sm:pb-0">
        {!canSubmit && (
          <p
            id={`${hintId}-hint`}
            className="text-muted-foreground text-xs"
          >
            {remaining} {remaining === 1 ? "action needs" : "actions need"} a
            decision
          </p>
        )}
        <Button
          onClick={handleSubmit}
          disabled={isLoading || !canSubmit}
          aria-describedby={canSubmit ? undefined : `${hintId}-hint`}
        >
          {isLoading ? "Continuing..." : "Continue"}
        </Button>
      </footer>
    </section>
  );
}
