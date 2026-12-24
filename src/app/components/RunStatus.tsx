import {
  AlertCircle,
  CircleCheck,
  Clock,
  Loader2,
  StopCircle,
} from "lucide-react";
import type { SubAgent } from "@/app/types/types";
import { cn } from "@/lib/utils";

const STATUS = {
  pending: { label: "Preparing", Icon: Clock, color: "text-muted-foreground" },
  running: { label: "Running", Icon: Loader2, color: "text-(--color-primary)" },
  approval: {
    label: "Waiting for approval",
    Icon: Clock,
    color: "text-warning",
  },
  cancelled: {
    label: "Cancelled",
    Icon: StopCircle,
    color: "text-muted-foreground",
  },
  active: { label: "Running", Icon: Loader2, color: "text-(--color-primary)" },
  waiting: { label: "Waiting", Icon: Clock, color: "text-muted-foreground" },
  completed: {
    label: "Completed",
    Icon: CircleCheck,
    color: "text-muted-foreground",
  },
  error: { label: "Failed", Icon: AlertCircle, color: "text-destructive" },
  interrupted: {
    label: "Interrupted",
    Icon: StopCircle,
    color: "text-warning",
  },
} as const;

/** Keep tool and delegation states readable when animation is disabled. */
export function RunStatus({
  status,
  id,
}: {
  status: SubAgent["status"];
  id?: string;
}) {
  const { label, Icon, color } = STATUS[status];
  return (
    <span
      id={id}
      data-run-status={status}
      className="text-muted-foreground inline-flex shrink-0 items-center gap-1.5 text-xs font-normal tracking-normal whitespace-nowrap"
    >
      <Icon
        size={14}
        aria-hidden="true"
        className={cn(
          "shrink-0",
          color,
          (status === "running" || status === "active") &&
            "motion-safe:animate-spin"
        )}
      />
      {label}
    </span>
  );
}
