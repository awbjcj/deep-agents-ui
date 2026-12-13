"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  CheckCircle,
  Circle,
  Clock,
  Folder,
  ListChecks,
  X,
} from "lucide-react";
import type { TodoItem } from "@/app/types/types";
import { cn } from "@/lib/utils";

const taskGroups = [
  {
    status: "in_progress",
    name: "In progress",
    Icon: Clock,
    tone: "text-aptiv-action",
  },
  {
    status: "pending",
    name: "Pending",
    Icon: Circle,
    tone: "text-muted-foreground",
  },
  {
    status: "completed",
    name: "Completed",
    Icon: CheckCircle,
    tone: "text-success",
  },
] as const;

const trigger =
  "group focus-visible:ring-ring hover:bg-muted/80 aria-expanded:bg-muted flex min-h-touch cursor-pointer items-center gap-2 rounded-xl px-2 text-left text-sm font-medium text-foreground focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset motion-safe:in-data-pointer-input:transition-colors @[26rem]/composer:px-3";
const count =
  "bg-muted text-muted-foreground group-aria-expanded:bg-foreground group-aria-expanded:text-background inline-flex min-h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums";

/** Keep both disclosure buttons mounted so opening the panel preserves focus. */
export function ConversationWorkPanel({
  todos,
  fileCount,
  children,
}: {
  todos: readonly TodoItem[];
  fileCount: number;
  children: ReactNode;
}) {
  const [selection, setSelection] = useState<"tasks" | "files" | null>(null);
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const tasks = useRef<HTMLButtonElement>(null);
  const files = useRef<HTMLButtonElement>(null);
  // Chat streams re-render the composer far more often than the plan changes.
  const groups = useMemo(() => {
    const result: Record<TodoItem["status"], TodoItem[]> = {
      in_progress: [],
      pending: [],
      completed: [],
    };
    for (const todo of todos) result[todo.status]?.push(todo);
    return result;
  }, [todos]);

  const total = todos.length;
  useEffect(() => {
    if (selection === "tasks" && total === 0) setSelection(null);
  }, [selection, total]);

  if (!total && !fileCount) return null;

  // An optimistic last-file deletion may fail. Restore the user's selection
  // when the file returns without showing a blank panel in the meantime.
  const available = selection === "files" ? fileCount : total;
  const open = available ? selection : null;
  const compactIcons =
    open && total > 0 && fileCount > 0 && "@max-[21rem]/composer:hidden";
  const done = groups.completed.length;
  const current = groups.in_progress[0];
  const next = current ?? groups.pending[0];
  const TaskIcon = done === total ? CheckCircle : ListChecks;

  function toggle(section: "tasks" | "files") {
    if (panel.current) panel.current.scrollTop = 0;
    setSelection(open === section ? null : section);
  }

  function close() {
    (open === "tasks" ? tasks : files).current?.focus({ preventScroll: true });
    setSelection(null);
  }

  return (
    <div
      ref={panel}
      className="border-border bg-muted/60 flex max-h-[min(18rem,30dvh)] flex-col overflow-y-auto rounded-t-(--composer-radius) border-b"
      onKeyDown={(event) => {
        if (
          open &&
          event.key === "Escape" &&
          !event.defaultPrevented &&
          event.currentTarget.contains(event.target as Node)
        ) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <div
        className={cn(
          "sticky top-0 z-10 flex shrink-0 items-center gap-1 px-2 py-1",
          open && "bg-card border-border border-b"
        )}
      >
        {total > 0 && (
          <button
            ref={tasks}
            type="button"
            data-accent="agent"
            aria-expanded={open === "tasks"}
            aria-controls={open === "tasks" ? panelId : undefined}
            onClick={() => toggle("tasks")}
            className={cn(
              trigger,
              "min-w-0 flex-1 flex-wrap gap-y-0.5 py-1.5 @[26rem]/composer:flex-nowrap"
            )}
          >
            <TaskIcon
              size={17}
              aria-hidden="true"
              className={cn(
                "text-muted-foreground group-aria-expanded:text-foreground shrink-0",
                compactIcons
              )}
            />
            {done === total && !open ? (
              <span className="min-w-0 flex-1 text-balance">
                All tasks completed
              </span>
            ) : (
              <>
                Tasks
                <span className={count}>
                  {done}/{total}
                  <span className="sr-only"> completed</span>
                </span>
                <span
                  aria-hidden="true"
                  className="bg-primary/15 hidden h-1 w-14 shrink-0 overflow-hidden rounded-full @[26rem]/composer:block"
                >
                  <span
                    className="bg-primary block h-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-200 motion-safe:[transition-timing-function:var(--ease-out)]"
                    style={{ transform: `scaleX(${done / total})` }}
                  />
                </span>
                {!open && next && (
                  <span className="text-muted-foreground min-w-0 basis-full truncate text-xs font-normal @[26rem]/composer:basis-auto @[26rem]/composer:text-sm">
                    {current ? (
                      <span className="sr-only">In progress </span>
                    ) : (
                      "Up next · "
                    )}
                    {next.content}
                  </span>
                )}
              </>
            )}
          </button>
        )}
        {fileCount > 0 && (
          <button
            ref={files}
            type="button"
            data-accent="workspace"
            aria-expanded={open === "files"}
            aria-controls={open === "files" ? panelId : undefined}
            onClick={() => toggle("files")}
            className={cn(trigger, "shrink-0")}
          >
            <Folder
              size={17}
              aria-hidden="true"
              className={cn(
                "text-muted-foreground group-aria-expanded:text-foreground",
                compactIcons
              )}
            />
            Files
            <span className={count}>{fileCount}</span>
          </button>
        )}
        {open && (
          <button
            type="button"
            aria-label="Close panel"
            title="Close panel"
            onClick={close}
            className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-xl focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset motion-safe:in-data-pointer-input:transition-colors"
          >
            <X
              size={16}
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      {open && (
        <div
          id={panelId}
          className="disclosure-reveal px-4 py-3"
        >
          {open === "files"
            ? children
            : taskGroups.map(
                ({ status, name, Icon, tone }) =>
                  groups[status].length > 0 && (
                    <section
                      key={status}
                      className="mb-4 last:mb-0"
                    >
                      <h3 className="text-muted-foreground mb-2 text-xs font-semibold">
                        {name}
                      </h3>
                      <ul className="space-y-2 text-sm">
                        {groups[status].map((todo, index) => (
                          <li
                            key={`${todo.id}-${index}`}
                            className="flex items-start gap-2"
                          >
                            <Icon
                              size={16}
                              aria-hidden="true"
                              className={cn("mt-0.5 shrink-0", tone)}
                            />
                            <span className="min-w-0 wrap-anywhere">
                              {todo.content}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
              )}
        </div>
      )}
    </div>
  );
}
