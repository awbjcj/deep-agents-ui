"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarClock, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScheduledTaskEditor } from "./ScheduledTaskEditor";
import { TaskRow } from "./scheduled-tasks/TaskRow";
import { TaskHistory } from "./scheduled-tasks/TaskHistory";
import { TaskDeleteDialog } from "./scheduled-tasks/TaskDeleteDialog";
import type { ScheduledTask } from "@/lib/scheduled-tasks";
import { useScheduledTasks } from "./scheduled-tasks/useScheduledTasks";

type Panel =
  | { kind: "edit"; task: ScheduledTask | null }
  | { kind: "history" | "delete"; task: ScheduledTask };

export function ScheduledTasks({
  accountId,
  role,
}: {
  accountId: string;
  role: string;
}) {
  const {
    offset,
    setOffset,
    data,
    loadError,
    isLoading,
    mutate,
    refresh,
    refreshing,
    busy,
    error,
    notice,
    setNotice,
    action,
  } = useScheduledTasks(accountId);
  const [panel, setPanel] = useState<Panel | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const newTask = useRef<HTMLButtonElement>(null);

  function open(value: Panel) {
    opener.current = document.activeElement as HTMLElement;
    setPanel(value);
  }
  function returnFocus() {
    if (opener.current?.isConnected) opener.current.focus();
    else newTask.current?.focus();
  }
  const currentTask = panel?.task
    ? (data?.items.find((item) => item.id === panel.task?.id) ?? panel.task)
    : null;

  return (
    <main
      data-accent="schedule"
      className="task-page bg-background text-foreground min-h-dvh [&_button:focus-visible]:transform-none [&_button:focus-visible]:transition-none"
    >
      <header className="border-border bg-card border-b">
        <div className="mx-auto max-w-5xl px-4 pt-2 pb-5 sm:px-8 sm:pb-6">
          <Link
            href="/"
            className="text-aptiv-action focus-visible:outline-ring inline-flex min-h-11 items-center gap-2 text-sm underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2"
          >
            <ArrowLeft
              className="h-4 w-4"
              aria-hidden="true"
            />
            Back to chat
          </Link>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-4xl">
              <span className="section-symbol size-11 rounded-lg">
                <CalendarClock
                  size={22}
                  aria-hidden="true"
                />
              </span>
              Scheduled tasks
            </h1>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Button
                variant="ghost"
                className="size-11 shrink-0 aria-disabled:pointer-events-none aria-disabled:opacity-50"
                aria-label="Refresh tasks"
                aria-busy={refreshing}
                aria-disabled={refreshing || undefined}
                onClick={() => {
                  if (!refreshing) void refresh();
                }}
              >
                <RefreshCw
                  className={
                    refreshing ? "h-4 w-4 motion-safe:animate-spin" : "h-4 w-4"
                  }
                  aria-hidden="true"
                />
              </Button>
              <Button
                ref={newTask}
                className="min-h-11 flex-1 sm:flex-none"
                onClick={() => open({ kind: "edit", task: null })}
              >
                <Plus
                  className="h-4 w-4"
                  aria-hidden="true"
                />
                New task
              </Button>
            </div>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-8">
        {data?.scheduler_enabled === false && (
          <p
            role="status"
            className="border-border bg-muted rounded-md border p-4 text-sm"
          >
            An admin turned off scheduling. You can save tasks now. They’ll run
            once scheduling is back on.
          </p>
        )}
        {(loadError || error) && (
          <div className="border-destructive/30 bg-destructive/5 rounded-md border p-4">
            <p
              role="alert"
              className="text-sm text-(--text-error)"
            >
              {error || loadError.message}
            </p>
            {loadError && (
              <Button
                className="mt-3 min-h-11"
                variant="outline"
                onClick={() => void mutate()}
              >
                Retry loading tasks
              </Button>
            )}
          </div>
        )}
        <p
          role="status"
          className={notice ? "text-muted-foreground text-sm" : "sr-only"}
        >
          {notice}
        </p>
        {isLoading && (
          <div
            role="status"
            aria-busy="true"
            className="space-y-3 py-4"
          >
            <span className="sr-only">Loading scheduled tasks…</span>
            {[0, 1, 2].map((key) => (
              <div
                key={key}
                className="bg-muted/50 h-24 rounded-md"
              />
            ))}
          </div>
        )}
        {data?.items.length === 0 && (
          <div className="text-muted-foreground bg-card border-border flex flex-col items-center gap-3 rounded-xl border px-6 py-12 text-center shadow-sm">
            <CalendarClock
              className="size-14 rounded-2xl bg-(--feature-surface) p-3.5 text-(--feature-ink)"
              aria-hidden="true"
            />
            <p className="text-foreground m-0 text-base font-semibold">
              {offset ? "No tasks on this page" : "No scheduled tasks yet"}
            </p>
            <p className="m-0 max-w-sm text-sm leading-relaxed">
              {offset
                ? "Go back to the previous page to see your tasks."
                : "Select New task to choose what the agent should do, when to run it, and which chat to use."}
            </p>
          </div>
        )}
        {!!data?.items.length && (
          <div className="border-border bg-card overflow-hidden rounded-xl border shadow-sm">
            {data.items.map((item) => (
              <TaskRow
                key={item.id}
                task={item}
                busy={busy !== null}
                onAction={(name, occurrence) =>
                  void action(item.id, name, occurrence)
                }
                onEdit={() => open({ kind: "edit", task: item })}
                onHistory={() => open({ kind: "history", task: item })}
                onDelete={() => open({ kind: "delete", task: item })}
              />
            ))}
          </div>
        )}
        {(offset > 0 || data?.next_offset != null) && (
          <nav
            aria-label="Task pages"
            className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3"
          >
            <Button
              className="min-h-11 justify-self-start px-2 text-xs sm:px-4 sm:text-sm"
              variant="outline"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - 20))}
            >
              Previous tasks
            </Button>
            <span className="text-muted-foreground text-sm tabular-nums">
              Page {Math.floor(offset / 20) + 1}
            </span>
            <Button
              className="min-h-11 justify-self-end px-2 text-xs sm:px-4 sm:text-sm"
              variant="outline"
              disabled={data?.next_offset == null}
              onClick={() => {
                if (data?.next_offset != null) setOffset(data.next_offset);
              }}
            >
              Next tasks
            </Button>
          </nav>
        )}
      </div>
      {panel?.kind === "edit" && (
        <ScheduledTaskEditor
          task={panel.task}
          role={role}
          returnFocus={returnFocus}
          onClose={() => setPanel(null)}
          onSaved={() => {
            setPanel(null);
            setNotice("Task saved.");
            void mutate();
          }}
        />
      )}
      {panel?.kind === "history" && currentTask && (
        <TaskHistory
          task={currentTask}
          accountId={accountId}
          onClose={() => setPanel(null)}
          returnFocus={returnFocus}
          onChanged={(message) => {
            setNotice(message);
            void mutate();
          }}
        />
      )}
      {panel?.kind === "delete" && currentTask && (
        <TaskDeleteDialog
          task={currentTask}
          onClose={() => setPanel(null)}
          returnFocus={returnFocus}
          onDeleted={() => {
            opener.current = newTask.current;
            setPanel(null);
            setNotice("Task deleted.");
            void mutate();
          }}
        />
      )}
    </main>
  );
}
