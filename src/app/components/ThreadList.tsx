"use client";

import type { ThreadItem } from "@/app/hooks/useThreads";
import { useThreads } from "@/app/hooks/useThreads";
import {
  deleteThreadsBatch,
  findNextThreadId,
} from "@/app/utils/threadBatchActions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ThreadRow, ThreadStatus } from "./ThreadRow";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useClient } from "@/providers/ClientProvider";
import {
  Check,
  ListChecks,
  Loader2,
  MessageSquare,
  Minus,
  Trash2,
  X,
} from "lucide-react";
import { useQueryState } from "nuqs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

type StatusFilter = "all" | "idle" | "busy" | "interrupted" | "error";

const GROUP_LABELS = {
  interrupted: "Requiring Attention",
  today: "Today",
  yesterday: "Yesterday",
  week: "This Week",
  older: "Older",
} as const;

function StatusFilterItem({
  status,
  label,
  badge,
}: {
  status: ThreadItem["status"];
  label: string;
  badge?: number;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <ThreadStatus status={status} />
      {label}
      {badge !== undefined && badge > 0 && (
        <span className="bg-destructive text-destructive-foreground ml-1 inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-xs leading-none font-bold">
          {badge}
        </span>
      )}
    </span>
  );
}

function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center">
      <p
        role="alert"
        className="text-destructive text-sm font-medium"
      >
        Failed to load threads
      </p>
      <p className="text-muted-foreground mt-1 text-xs wrap-anywhere">
        {message}
      </p>
      <Button
        size="sm"
        variant="outline"
        className="mt-4"
        onClick={retry}
      >
        Try again
      </Button>
    </div>
  );
}

function LoadingState() {
  return (
    <div
      role="status"
      className="space-y-2 p-4"
    >
      <span className="sr-only">Loading threads</span>
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton
          key={i}
          className="h-16 w-full"
        />
      ))}
    </div>
  );
}

function EmptyState({ clearFilter }: { clearFilter?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center p-8 text-center">
      <MessageSquare
        className="mb-4 size-14 rounded-2xl bg-(--feature-surface) p-3.5 text-(--feature-ink)"
        aria-hidden="true"
      />
      <p
        role="status"
        className="text-sm font-semibold"
      >
        {clearFilter ? "No matching threads" : "No threads yet"}
      </p>
      {clearFilter ? (
        <Button
          variant="link"
          onClick={clearFilter}
        >
          Clear filter
        </Button>
      ) : (
        <p className="text-muted-foreground mt-1 text-sm">
          Your conversations will appear here after you send a message.
        </p>
      )}
    </div>
  );
}

function SelectionControl({
  checked,
  indeterminate = false,
  label,
  onToggle,
  showLabel = false,
}: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  onToggle: () => void;
  showLabel?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className={cn(
        "text-muted-foreground inline-flex min-w-0 items-center gap-2 rounded-md text-xs font-medium outline-none",
        "focus-visible:ring-primary/40 focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2",
        "pointer-press:duration-150 pointer-press:scale-[0.97] transition-[color,scale] duration-100 [transition-timing-function:var(--ease-out)]",
        showLabel && "hover:text-foreground px-1 py-1"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex size-4 shrink-0 items-center justify-center rounded border",
          "transition-[background-color,border-color,color] duration-150",
          checked || indeterminate
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border bg-card text-transparent"
        )}
      >
        {indeterminate ? (
          <Minus className="size-3" />
        ) : (
          <Check className="size-3" />
        )}
      </span>
      {showLabel && <span className="truncate">{label}</span>}
    </button>
  );
}

interface ThreadListProps {
  onThreadSelect: (id: string | null) => void;
  onThreadsDeleted?: (ids: readonly string[]) => void;
  onMutateReady?: (mutate: () => void) => void;
  onClose?: () => void;
  onInterruptCountChange?: (count: number) => void;
  userId?: string;
}

export function ThreadList({
  onThreadSelect,
  onThreadsDeleted,
  onMutateReady,
  onClose,
  onInterruptCountChange,
  userId,
}: ThreadListProps) {
  const client = useClient();
  const [currentThreadId] = useQueryState("threadId");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [isManaging, setIsManaging] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isBatchDeleteOpen, setIsBatchDeleteOpen] = useState(false);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);

  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const threads = useThreads({
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: 20,
    userId,
  });

  const flattened = useMemo(() => threads.data?.flat() ?? [], [threads.data]);
  const selectedThreads = useMemo(
    () => flattened.filter((thread) => selectedIds.has(thread.id)),
    [flattened, selectedIds]
  );
  const allLoadedSelected =
    flattened.length > 0 && selectedThreads.length === flattened.length;
  const someLoadedSelected = selectedThreads.length > 0 && !allLoadedSelected;

  const grouped = useMemo(() => {
    const now = new Date();
    const groups: Record<keyof typeof GROUP_LABELS, ThreadItem[]> = {
      interrupted: [],
      today: [],
      yesterday: [],
      week: [],
      older: [],
    };

    flattened.forEach((thread) => {
      if (thread.status === "interrupted") {
        groups.interrupted.push(thread);
        return;
      }

      const diff = now.getTime() - thread.updatedAt.getTime();
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));

      if (days === 0) {
        groups.today.push(thread);
      } else if (days === 1) {
        groups.yesterday.push(thread);
      } else if (days < 7) {
        groups.week.push(thread);
      } else {
        groups.older.push(thread);
      }
    });

    return groups;
  }, [flattened]);

  const interruptedCount = grouped.interrupted.length;

  const isLoadingMore =
    threads.size > 0 && threads.data?.[threads.size - 1] == null;
  const isEmpty = threads.data?.at(0)?.length === 0;
  const isReachingEnd = isEmpty || (threads.data?.at(-1)?.length ?? 0) < 20;

  // Always keep mutateRef current so callbacks never capture a stale reference.
  const mutateRef = useRef(threads.mutate);
  mutateRef.current = threads.mutate;

  const mutateFn = useCallback(() => mutateRef.current(), []);

  useEffect(() => {
    onMutateReady?.(mutateFn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    onInterruptCountChange?.(interruptedCount);
  }, [interruptedCount, onInterruptCountChange]);

  useEffect(() => {
    setSelectedIds(new Set());
    setIsBatchDeleteOpen(false);
  }, [statusFilter]);

  useEffect(() => {
    const loadedIds = new Set(flattened.map((thread) => thread.id));
    setSelectedIds((previous) => {
      const next = new Set(
        [...previous].filter((threadId) => loadedIds.has(threadId))
      );
      if (next.size === previous.size) return previous;
      return next;
    });
  }, [flattened]);

  const handleToggleManaging = useCallback(() => {
    setIsManaging((current) => {
      if (current) {
        setSelectedIds(new Set());
        setIsBatchDeleteOpen(false);
      }
      return !current;
    });
  }, []);

  const handleToggleThread = useCallback((threadId: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(threadId)) next.delete(threadId);
      else next.add(threadId);
      return next;
    });
  }, []);

  const handleToggleAllLoaded = useCallback(() => {
    setSelectedIds((previous) => {
      const isEverythingSelected =
        flattened.length > 0 &&
        flattened.every((thread) => previous.has(thread.id));
      return isEverythingSelected
        ? new Set()
        : new Set(flattened.map((thread) => thread.id));
    });
  }, [flattened]);

  const handleSaveRename = useCallback(
    async (threadId: string, trimmed: string) => {
      try {
        await client.threads.update(threadId, {
          metadata: { custom_name: trimmed || null },
        });
        mutateRef.current();
      } catch {
        toast.error("Failed to rename thread");
      }
    },
    [client]
  );

  const deleteTarget = useMemo(
    () => flattened.find((t) => t.id === deleteTargetId),
    [flattened, deleteTargetId]
  );

  const refreshAfterDelete = useCallback(
    (confirmedIds: ReadonlySet<string>) => {
      // Offset pagination needs a refill. Publish confirmed removals immediately
      // while SWR reconciles every loaded page with the server.
      void mutateRef
        .current(
          (pages) =>
            pages?.map((page) =>
              page.filter((row) => !confirmedIds.has(row.id))
            ),
          { revalidate: () => true }
        )
        .catch(() => toast.error("Couldn't refresh the thread list"));
    },
    []
  );

  const handleDelete = useCallback(async () => {
    if (!deleteTargetId) return;
    setIsDeleting(true);
    const isCurrentThread = currentThreadId === deleteTargetId;
    const idx = flattened.findIndex((t) => t.id === deleteTargetId);
    const nextThread = flattened[idx + 1] ?? flattened[idx - 1] ?? null;
    try {
      await client.threads.delete(deleteTargetId);
      onThreadsDeleted?.([deleteTargetId]);
      if (isCurrentThread) {
        onThreadSelect(nextThread?.id ?? null);
      }
      refreshAfterDelete(new Set([deleteTargetId]));
      setDeleteTargetId(null);
      toast.success("Thread deleted");
    } catch {
      toast.error("Failed to delete thread");
    } finally {
      setIsDeleting(false);
    }
  }, [
    deleteTargetId,
    currentThreadId,
    flattened,
    client,
    onThreadSelect,
    onThreadsDeleted,
    refreshAfterDelete,
  ]);

  const handleBatchDelete = useCallback(async () => {
    const threadIds = selectedThreads.map((thread) => thread.id);
    if (threadIds.length === 0) return;

    setIsBatchDeleting(true);
    try {
      const result = await deleteThreadsBatch(client, { threadIds });
      if (result.deletedCount === result.requestedCount) {
        onThreadsDeleted?.(result.threadIds);
      }
      if (
        result.deletedCount === result.requestedCount &&
        currentThreadId &&
        selectedIds.has(currentThreadId)
      ) {
        onThreadSelect(
          findNextThreadId(
            flattened.map((thread) => thread.id),
            selectedIds,
            currentThreadId
          )
        );
      }

      refreshAfterDelete(
        result.deletedCount === result.requestedCount ? selectedIds : new Set()
      );
      setSelectedIds(new Set());
      setIsBatchDeleteOpen(false);

      if (result.deletedCount === result.requestedCount) {
        toast.success(
          `${result.deletedCount} ${
            result.deletedCount === 1 ? "thread" : "threads"
          } deleted`
        );
      } else {
        toast.warning(
          `Deleted ${result.deletedCount} of ${result.requestedCount} threads`
        );
      }
    } catch (error) {
      toast.error("Failed to delete selected threads", {
        description: error instanceof Error ? error.message : "Try again.",
      });
    } finally {
      setIsBatchDeleting(false);
    }
  }, [
    client,
    currentThreadId,
    flattened,
    onThreadSelect,
    onThreadsDeleted,
    selectedIds,
    selectedThreads,
    refreshAfterDelete,
  ]);

  return (
    <div
      data-accent="conversation"
      className="thread-list absolute inset-0 flex flex-col"
    >
      {/* Header */}
      <div className="border-border bg-card grid min-w-0 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b px-4 pb-3">
        <h2 className="flex min-h-14 items-center gap-3 text-xl font-bold">
          <span className="section-symbol">
            <MessageSquare
              size={18}
              aria-hidden="true"
            />
          </span>
          Threads
        </h2>
        {onClose && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="size-touch"
            aria-label="Close threads sidebar"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
        <div className="col-span-2 flex min-w-0 items-center gap-2">
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as StatusFilter)}
          >
            <SelectTrigger
              aria-label="Filter threads by status"
              className="min-w-0 flex-1"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">All statuses</SelectItem>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel>Active</SelectLabel>
                <SelectItem value="idle">
                  <StatusFilterItem
                    status="idle"
                    label="Idle"
                  />
                </SelectItem>
                <SelectItem value="busy">
                  <StatusFilterItem
                    status="busy"
                    label="Busy"
                  />
                </SelectItem>
              </SelectGroup>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel>Attention</SelectLabel>
                <SelectItem value="interrupted">
                  <StatusFilterItem
                    status="interrupted"
                    label="Interrupted"
                    badge={interruptedCount}
                  />
                </SelectItem>
                <SelectItem value="error">
                  <StatusFilterItem
                    status="error"
                    label="Error"
                  />
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button
            variant={isManaging ? "secondary" : "ghost"}
            size="sm"
            onClick={handleToggleManaging}
            aria-pressed={isManaging}
            className="pointer-press:duration-150 pointer-press:scale-[0.97] transition-[color,background-color,border-color,scale] duration-100 [transition-timing-function:var(--ease-out)]"
          >
            <ListChecks className="size-4" />
            {isManaging ? "Done" : "Manage"}
          </Button>
        </div>
      </div>

      {isManaging && flattened.length > 0 && (
        <div
          role="toolbar"
          aria-label="Batch thread actions"
          className="border-border bg-muted/35 flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2"
        >
          <SelectionControl
            checked={allLoadedSelected}
            indeterminate={someLoadedSelected}
            label={allLoadedSelected ? "Clear selection" : "Select loaded"}
            onToggle={handleToggleAllLoaded}
            showLabel
          />
          <span className="text-muted-foreground ml-auto text-xs font-medium tabular-nums">
            {selectedThreads.length} selected
          </span>
          <Button
            variant="destructive"
            size="sm"
            disabled={selectedThreads.length === 0}
            onClick={() => setIsBatchDeleteOpen(true)}
            className="pointer-press:duration-150 pointer-press:scale-[0.97] h-7 transition-[background-color,scale] duration-100 [transition-timing-function:var(--ease-out)]"
          >
            <Trash2 className="size-3.5" />
            Delete
          </Button>
        </div>
      )}

      <ScrollArea className="h-0 flex-1">
        {threads.error && (
          <ErrorState
            message={threads.error.message}
            retry={mutateFn}
          />
        )}

        {!threads.error && !threads.data && threads.isLoading && (
          <LoadingState />
        )}

        {!threads.error && !threads.isLoading && isEmpty && (
          <EmptyState
            clearFilter={
              statusFilter === "all" ? undefined : () => setStatusFilter("all")
            }
          />
        )}

        {!threads.error && !isEmpty && (
          <div className="box-border w-full max-w-full overflow-hidden p-2">
            {(
              Object.keys(GROUP_LABELS) as Array<keyof typeof GROUP_LABELS>
            ).map((group) => {
              const groupThreads = grouped[group];
              if (groupThreads.length === 0) return null;

              return (
                <div
                  key={group}
                  className="mb-5 first:mt-1"
                >
                  <div className="mb-1 flex items-center gap-2 px-3">
                    <h3 className="text-muted-foreground m-0 text-xs font-medium tracking-normal">
                      {GROUP_LABELS[group]}
                    </h3>
                    <div
                      aria-hidden="true"
                      className="bg-border/50 h-px flex-1"
                    />
                  </div>
                  <div
                    role="list"
                    className="flex flex-col gap-0.5"
                  >
                    {groupThreads.map((thread) => (
                      <ThreadRow
                        key={thread.id}
                        thread={thread}
                        current={currentThreadId === thread.id}
                        managing={isManaging}
                        selected={selectedIds.has(thread.id)}
                        onActivate={
                          isManaging ? handleToggleThread : onThreadSelect
                        }
                        onRename={handleSaveRename}
                        onDelete={setDeleteTargetId}
                      />
                    ))}
                  </div>
                </div>
              );
            })}

            {!isReachingEnd && (
              <div className="flex justify-center py-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => threads.setSize(threads.size + 1)}
                  disabled={isLoadingMore}
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Loading...
                    </>
                  ) : (
                    "Load More"
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      {/* Delete confirmation dialog */}
      <Dialog
        open={deleteTargetId !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleteTargetId(null);
        }}
      >
        <DialogContent
          className="sm:max-w-sm"
          showCloseButton={false}
        >
          <DialogHeader className="min-w-0 pr-0">
            <DialogTitle>Delete thread?</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              <span className="text-foreground font-medium">
                &ldquo;{deleteTarget?.title}&rdquo;
              </span>{" "}
              will be permanently removed and cannot be recovered.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTargetId(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isBatchDeleteOpen}
        onOpenChange={(open) => {
          if (!isBatchDeleting) setIsBatchDeleteOpen(open);
        }}
      >
        <DialogContent
          className="sm:max-w-md"
          showCloseButton={false}
        >
          <DialogHeader>
            <DialogTitle>
              Delete {selectedThreads.length}{" "}
              {selectedThreads.length === 1 ? "thread" : "threads"}?
            </DialogTitle>
            <DialogDescription>
              These conversation sessions and their complete history will be
              permanently removed. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="border-border bg-muted/35 rounded-md border p-3">
            <ul className="m-0 list-none space-y-1 p-0">
              {selectedThreads.slice(0, 3).map((thread) => (
                <li
                  key={thread.id}
                  className="text-foreground m-0 truncate text-xs font-medium"
                >
                  {thread.title}
                </li>
              ))}
            </ul>
            {selectedThreads.length > 3 && (
              <p className="text-muted-foreground mt-2 text-xs">
                +{selectedThreads.length - 3} more
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsBatchDeleteOpen(false)}
              disabled={isBatchDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleBatchDelete}
              disabled={isBatchDeleting || selectedThreads.length === 0}
              className="pointer-press:duration-150 pointer-press:scale-[0.97] transition-[background-color,scale] duration-100 [transition-timing-function:var(--ease-out)]"
            >
              {isBatchDeleting && <Loader2 className="size-4 animate-spin" />}
              Delete {selectedThreads.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
