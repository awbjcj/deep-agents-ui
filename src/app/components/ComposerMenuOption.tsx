import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Icon tile, label, and one-line summary used by every composer menu row. */
export function ComposerMenuOption({
  icon: Icon,
  label,
  summary,
  tileClassName,
}: {
  icon: LucideIcon;
  label: string;
  summary: string;
  tileClassName: string;
}) {
  return (
    <span className="flex min-w-0 items-start gap-3">
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 motion-reduce:transition-none",
          tileClassName
        )}
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 pt-px">
        <span className="text-foreground block text-sm leading-5 font-medium">
          {label}
        </span>
        <span className="text-muted-foreground block text-xs leading-4.5">
          {summary}
        </span>
      </span>
    </span>
  );
}
