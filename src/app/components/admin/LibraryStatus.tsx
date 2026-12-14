import { AlertCircle, CheckCircle2, CircleDashed, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

export type LibraryStatusTone =
  "healthy" | "warning" | "critical" | "neutral" | "active";

const toneClasses: Record<LibraryStatusTone, string> = {
  healthy: "border-success/40 bg-success-primary text-success",
  warning: "border-warning/40 bg-warning-primary text-warning",
  critical: "border-destructive/30 bg-destructive/10 text-destructive",
  neutral: "border-border bg-muted/50 text-muted-foreground",
  active: "border-brand-subtle bg-accent text-aptiv-action",
};

const toneIcons: Record<LibraryStatusTone, typeof AlertCircle> = {
  healthy: CheckCircle2,
  warning: AlertCircle,
  critical: AlertCircle,
  neutral: CircleDashed,
  active: Loader2,
};

export function LibraryStatus({
  label,
  tone,
}: {
  label: string;
  tone: LibraryStatusTone;
}) {
  const Icon = toneIcons[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold tracking-widest uppercase",
        toneClasses[tone]
      )}
    >
      <Icon
        className={cn("h-3 w-3", tone === "active" && "animate-spin")}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}
