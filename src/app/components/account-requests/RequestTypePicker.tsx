import { useId } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  requestGroups,
  requestLabels,
  type AccountRequestOption,
} from "@/lib/account-requests";

export function RequestTypePicker({
  options,
  canOpen,
  onChoose,
}: {
  options: AccountRequestOption[];
  canOpen: (option: AccountRequestOption) => boolean;
  onChoose: (option: AccountRequestOption) => void;
}) {
  const id = useId();

  return (
    <div className="grid items-start gap-3 @lg:grid-cols-2 @lg:gap-4">
      {Object.entries(requestGroups).map(([group, types]) => {
        const groupOptions = types.flatMap(
          (type) => options.find((option) => option.type === type) ?? []
        );
        if (!groupOptions.length) return null;

        const headingId = `${id}-${group}`;
        return (
          <section
            key={group}
            aria-labelledby={headingId}
            className="border-border/70 bg-card min-w-0 rounded-lg border"
          >
            <h3
              id={headingId}
              className="border-border/70 bg-muted/50 text-muted-foreground rounded-t-lg border-b px-3 py-2 text-xs font-semibold"
            >
              {group}
            </h3>
            <ul
              role="list"
              className="divide-border/60 m-0 list-none divide-y p-0"
            >
              {groupOptions.map((option) => {
                const enabled = canOpen(option);
                const pendingCount = option.pending_count ?? 0;
                const pendingLabel =
                  pendingCount > 0
                    ? option.pending_cap == null
                      ? `${pendingCount} pending`
                      : `${pendingCount} of ${option.pending_cap} pending`
                    : option.pending_request_id
                      ? "Pending"
                      : null;

                return (
                  <li
                    key={option.type}
                    className="m-0 px-0.5"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={!enabled}
                      className="min-h-touch disabled:text-muted-foreground h-auto w-full min-w-0 justify-between rounded-md px-2.5 py-2 text-left leading-snug whitespace-normal focus-visible:ring-inset disabled:opacity-100"
                      onClick={() => onChoose(option)}
                    >
                      <span className="min-w-0 space-y-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="min-w-0 wrap-anywhere">
                            {requestLabels[option.type]}
                          </span>
                          {pendingLabel && (
                            <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap">
                              {pendingLabel}
                            </span>
                          )}
                        </span>
                        {!enabled && option.disabled_reason && (
                          <span className="block text-xs font-normal wrap-anywhere">
                            {option.disabled_reason}
                          </span>
                        )}
                      </span>
                      {enabled && (
                        <ChevronRight
                          className="text-muted-foreground size-4"
                          aria-hidden="true"
                        />
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
