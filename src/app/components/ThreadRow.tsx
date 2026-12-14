import { useRef, useState } from "react";
import { format } from "date-fns";
import {
  Check,
  CircleAlert,
  CircleCheck,
  CirclePause,
  Clock,
  Pencil,
  Trash2,
} from "lucide-react";
import type { ThreadItem } from "@/app/hooks/useThreads";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function formatTime(date: Date, now = new Date()): string {
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) return format(date, "HH:mm");
  if (days === 1) return "Yesterday";
  if (days < 7) return format(date, "EEEE");
  return format(date, "MM/dd");
}

const STATUS = {
  idle: { Icon: CircleCheck, color: "text-muted-foreground" },
  busy: { Icon: Clock, color: "text-aptiv-action" },
  interrupted: { Icon: CirclePause, color: "text-warning" },
  error: { Icon: CircleAlert, color: "text-error" },
} as const;

export function ThreadStatus({ status }: { status: ThreadItem["status"] }) {
  const { Icon, color } = STATUS[status] ?? STATUS.idle;
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-4 shrink-0", color)}
    />
  );
}

interface ThreadRowProps {
  thread: ThreadItem;
  current: boolean;
  managing: boolean;
  selected: boolean;
  onActivate: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}

export function ThreadRow({
  thread,
  current,
  managing,
  selected,
  onActivate,
  onRename,
  onDelete,
}: ThreadRowProps) {
  const [editing, setEditing] = useState(false);
  const restoreFocus = useRef(false);
  const cancelled = useRef(false);
  const { id, title, status, updatedAt } = thread;

  return (
    <div
      role="listitem"
      className={cn(
        "relative min-w-0 rounded-md transition-colors duration-100 motion-reduce:transition-none",
        current || selected
          ? "text-foreground bg-muted font-medium"
          : "hover:bg-muted/60"
      )}
    >
      {editing ? (
        <div className="p-2">
          <Input
            autoFocus
            aria-label="Thread title"
            defaultValue={title}
            onBlur={(event) => {
              const field = event.currentTarget;
              const value = field.value.trim();
              setEditing(false);
              if (!cancelled.current && value !== field.defaultValue)
                onRename(id, value);
            }}
            onKeyDown={(event) => {
              if (
                event.nativeEvent.isComposing ||
                (event.key !== "Enter" && event.key !== "Escape")
              )
                return;
              event.preventDefault();
              event.stopPropagation();
              const field = event.currentTarget;
              cancelled.current = event.key === "Escape";
              restoreFocus.current = true;
              field.blur();
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          role={managing ? "checkbox" : undefined}
          aria-checked={managing ? selected : undefined}
          aria-current={current ? "page" : undefined}
          aria-label={
            managing ? (selected ? "Deselect " : "Select ") + title : title
          }
          aria-description={status}
          onClick={() => onActivate(id)}
          className="focus-visible:outline-ring flex w-full min-w-0 items-start gap-2 rounded-md px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2"
        >
          <span
            className="mt-0.5"
            title={status}
          >
            {managing ? (
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-4 items-center justify-center rounded border",
                  selected
                    ? "bg-primary border-primary text-primary-foreground"
                    : "border-border bg-card"
                )}
              >
                {selected && <Check className="size-3" />}
              </span>
            ) : (
              <ThreadStatus status={status} />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-start gap-2">
              <span
                className="min-w-0 flex-1 text-sm leading-snug font-semibold wrap-anywhere"
                title={title}
              >
                {title}
              </span>
              <time
                className="text-muted-foreground pt-0.5 text-xs tabular-nums"
                dateTime={updatedAt.toISOString()}
              >
                {formatTime(updatedAt)}
              </time>
            </span>
            <span
              className={cn(
                "text-muted-foreground mt-1 block text-xs leading-relaxed wrap-anywhere",
                !managing &&
                  "pointer-coarse:min-h-touch min-h-7 pr-16 pointer-coarse:pr-22"
              )}
            >
              {thread.description || "No response yet"}
            </span>
          </span>
        </button>
      )}
      {!managing && !editing && (
        <div className="thread-row-actions absolute right-1.5 bottom-2 flex">
          <Button
            ref={(node) => {
              if (node && restoreFocus.current) {
                restoreFocus.current = false;
                node.focus();
              }
            }}
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:bg-background hover:text-foreground pointer-coarse:size-touch size-8"
            aria-label="Rename thread"
            aria-description={title}
            onClick={() => {
              cancelled.current = false;
              setEditing(true);
            }}
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:bg-background hover:text-destructive pointer-coarse:size-touch size-8"
            aria-label="Delete thread"
            aria-description={title}
            onClick={() => onDelete(id)}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
