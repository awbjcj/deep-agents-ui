"use client";
import React, { useState, useRef, useMemo, useCallback, Fragment } from "react";
import {
  ArrowDown,
  CheckCircle,
  Clock,
  Circle,
  FileIcon,
  X,
} from "lucide-react";
import { ChatMessage } from "@/app/components/ChatMessage";
import { NotificationBanner } from "@/app/components/NotificationBanner";
import { PendingToolApprovals } from "@/app/components/PendingToolApproval";
import type { TodoItem } from "@/app/types/types";
import { Assistant } from "@langchain/langgraph-sdk";
import { useChatContext } from "@/providers/ChatProvider";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/utils";
import { canUseCodeAnalyzer, CODE_ANALYZER_AGENT_ID } from "@/lib/agent-access";
import { useStickToBottom } from "use-stick-to-bottom";
import { FilesPopover } from "@/app/components/TasksFilesSidebar";
import { FileOpenerProvider } from "@/app/components/FileOpener";
import { ChatComposer } from "@/app/components/ChatComposer";
import type { SkillAuthoringRequest } from "@/lib/skill-authoring-request";
import { useReducedMotion } from "@/app/hooks/useReducedMotion";
import { useThreadRatings } from "@/app/hooks/useThreadRatings";
import { agentActivity } from "@/lib/agent-activity";
import { AgentActivity } from "./AgentActivity";
import { Button } from "@/components/ui/button";
import { WelcomeState } from "./WelcomeState";
import { TaskOutcomeStatus } from "./TaskOutcomeStatus";
import { CodeAnalysisJobs } from "./CodeAnalysisJobs";
import { useCodeAnalysisJobs } from "@/app/hooks/useCodeAnalysisJobs";
import { shouldPoll } from "@/lib/code-analysis";
import {
  EMPTY_JOB_GROUPS,
  groupAnalysisJobs,
} from "@/lib/code-analysis-timeline";
import { RepositoryWorkspace } from "./RepositoryWorkspace";
import {
  isLatestTaskOutcome,
  isRubricRevisionMessage,
  isTaskOutcomeNotice,
  rubricCheckNumbers,
} from "@/lib/task-outcome";

/** Placeholder shaped like a conversation turn while saved history loads. */
function ConversationSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex flex-col gap-5 py-6"
    >
      <span className="sr-only">Loading conversation</span>
      <div className="bg-muted ml-auto h-12 w-[min(60%,26rem)] rounded-2xl rounded-br-sm motion-safe:animate-pulse" />
      <div className="flex flex-col gap-2.5">
        <div className="bg-muted h-4 w-[72%] rounded motion-safe:animate-pulse" />
        <div className="bg-muted h-4 w-[88%] rounded motion-safe:animate-pulse" />
        <div className="bg-muted h-4 w-[54%] rounded motion-safe:animate-pulse" />
      </div>
      <div className="bg-muted/70 h-10 w-full rounded-lg motion-safe:animate-pulse" />
    </div>
  );
}

const TRANSCRIPT_WINDOW = 60;

/** Mount the latest transcript rows first and reveal older rows on request. */
function ConversationHistory({
  count,
  renderRows,
  stopFollowing,
}: {
  count: number;
  renderRows: (start: number) => React.ReactNode;
  stopFollowing: () => void;
}) {
  const [hidden, setHidden] = useState(() =>
    Math.max(0, count - TRANSCRIPT_WINDOW)
  );
  const start = Math.min(hidden, Math.max(0, count - TRANSCRIPT_WINDOW));
  const marker = useRef<HTMLDivElement>(null);
  const priorBottom = useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const viewport = marker.current?.closest("#conversation");
    if (viewport && priorBottom.current !== null) {
      viewport.scrollTop += viewport.scrollHeight - priorBottom.current;
      priorBottom.current = null;
    }
  }, [hidden]);
  return (
    <>
      <div ref={marker}>
        {start > 0 && (
          <Button
            variant="ghost"
            onClick={() => {
              stopFollowing();
              priorBottom.current =
                marker.current?.closest("#conversation")?.scrollHeight ?? null;
              setHidden(Math.max(0, start - TRANSCRIPT_WINDOW));
            }}
          >
            Show earlier messages ({start})
          </Button>
        )}
      </div>
      {renderRows(start)}
    </>
  );
}

interface ChatInterfaceProps {
  assistant: Assistant | null;
  userId?: string;
  skillAuthoringRequest?: SkillAuthoringRequest | null;
  onSkillAuthoringRequestConsumed?: (id: string) => void;
}

const getStatusIcon = (status: TodoItem["status"], className?: string) => {
  switch (status) {
    case "completed":
      return (
        <CheckCircle
          size={16}
          className={cn("text-success/80", className)}
        />
      );
    case "in_progress":
      return (
        <Clock
          size={16}
          className={cn("text-warning/80", className)}
        />
      );
    default:
      return (
        <Circle
          size={16}
          className={cn("text-tertiary/70", className)}
        />
      );
  }
};

export const ChatInterface = React.memo<ChatInterfaceProps>(
  ({
    assistant,
    userId,
    skillAuthoringRequest,
    onSkillAuthoringRequestConsumed,
  }) => {
    const { threadId } = useChatContext();
    const { user } = useAuth();
    const threadRatings = useThreadRatings(threadId, user?.user_id);
    const showRepositoryWorkspace =
      canUseCodeAnalyzer(user) &&
      assistant?.graph_id === CODE_ANALYZER_AGENT_ID;
    const [workspaceOpen, setWorkspaceOpen] = useState(false);
    const openWorkspace = useCallback(() => setWorkspaceOpen(true), []);
    const [workspaceRelease, setWorkspaceRelease] = useState<{
      threadId: string;
      available: boolean;
    } | null>(null);
    const updateWorkspaceRelease = useCallback(
      (threadId: string, available: boolean) =>
        setWorkspaceRelease({ threadId, available }),
      []
    );
    const [analysisRefresh, setAnalysisRefresh] = useState(0);
    const refreshAnalysis = useCallback(
      () => setAnalysisRefresh((revision) => revision + 1),
      []
    );
    const [evidenceRequest, setEvidenceRequest] = useState<{
      text: string;
      threadId: string | null;
      replace?: boolean;
    } | null>(null);
    const addEvidence = useCallback(
      (text: string) => setEvidenceRequest({ text, threadId }),
      [threadId]
    );
    const consumeEvidence = useCallback(() => setEvidenceRequest(null), []);
    const insertStarterPrompt = useCallback(
      (text: string) => setEvidenceRequest({ text, threadId, replace: true }),
      [threadId]
    );
    const [metaOpen, setMetaOpen] = useState<"tasks" | "files" | null>(null);
    const tasksContainerRef = useRef<HTMLDivElement | null>(null);

    const reducedMotion = useReducedMotion();
    const {
      scrollRef,
      contentRef,
      isAtBottom,
      scrollToBottom,
      stopScroll,
      state,
    } = useStickToBottom({
      initial: "instant",
      resize: reducedMotion ? "instant" : "smooth",
    });

    React.useEffect(() => {
      if (
        !reducedMotion ||
        !state.animation ||
        state.animation.behavior === "instant"
      )
        return;
      const wasFollowing = state.isAtBottom;
      stopScroll();
      // Let the existing spring observe cancellation before resuming instantly.
      const frame = requestAnimationFrame(() => {
        if (wasFollowing) void scrollToBottom("instant");
      });
      return () => cancelAnimationFrame(frame);
    }, [reducedMotion, state, stopScroll, scrollToBottom]);

    const {
      stream,
      subagents,
      processedMessages,
      messages,
      todos,
      files,
      pendingFilePaths,
      sourceImageAttachments,
      sourceAttachmentRecords,
      ui,
      setFiles,
      refreshFiles,
      removeSourceImage,
      isLoading,
      approvalSubmittingIds = [],
      approvalQueuedIds = [],
      isThreadLoading,
      historyError,
      retryHistory,
      interrupts = [],
      sendMessage,
      ensureThreadId,
      stopStream,
      resumeInterrupts,
      approvals,
      createdThreadId,
      serverQueuedCount,
      messageQueue,
      isStopping,
      taskVerification,
    } = useChatContext();
    const hasPendingApproval = interrupts.length > 0;
    // Once the latest answer is being checked or has an outcome, the status
    // card reports progress; an earlier answer's outcome never silences a new
    // turn's activity.
    const activity = agentActivity(
      processedMessages,
      isLoading &&
        !isThreadLoading &&
        !isLatestTaskOutcome(taskVerification?.outcome, messages),
      hasPendingApproval
    );
    const checkNumbers = useMemo(
      () => rubricCheckNumbers(processedMessages),
      [processedMessages]
    );
    const ratingToolsByMessage = useMemo(() => {
      const contexts = new Map<string, string>();
      if (!threadRatings) return contexts;
      const tools = new Set<string>();
      let context = "";
      for (const { message, stableKey, toolCalls } of processedMessages) {
        if (message.type === "human" && !isRubricRevisionMessage(message)) {
          tools.clear();
          context = "";
        }
        const previousCount = tools.size;
        for (const { name, args } of toolCalls) {
          tools.add(name);
          if (name === "task" && typeof args.subagent_type === "string") {
            tools.add(args.subagent_type);
          }
        }
        // Use a value prop so historical rows retain memoization on stream updates.
        if (tools.size !== previousCount) context = [...tools].join("\n");
        if (message.type === "ai" && context) contexts.set(stableKey, context);
      }
      return contexts;
    }, [processedMessages, threadRatings]);
    // Attach the current run's completion status to the answer it judges. The
    // run's own persisted notice would repeat it, so that row is skipped.
    const candidateId = taskVerification?.outcome.candidate_message_id;
    const candidateIndex = candidateId
      ? processedMessages.findIndex((data) => data.message.id === candidateId)
      : -1;
    const outcomeStatus = taskVerification && (
      <TaskOutcomeStatus
        key={taskVerification.outcome.execution_id}
        verification={taskVerification}
      />
    );
    // Wait for the assistant so the welcome never flashes another agent's copy.
    // createdThreadId also records past creations for draft migration. Only
    // the active route may own background jobs and repository resources.
    const analysisThreadId = threadId;
    const {
      jobs,
      anchors,
      error: analysisError,
      retrying: analysisRetrying,
    } = useCodeAnalysisJobs(
      canUseCodeAnalyzer(user) && !isThreadLoading && !historyError
        ? threadId
        : null,
      isLoading,
      analysisRefresh,
      processedMessages.at(-1)?.stableKey
    );
    const jobsByRowRef =
      useRef<ReadonlyMap<string, typeof jobs>>(EMPTY_JOB_GROUPS);
    const jobsByRow = useMemo(() => {
      const next = groupAnalysisJobs(processedMessages, jobs, anchors);
      if (next.size === 0) {
        jobsByRowRef.current = EMPTY_JOB_GROUPS;
        return EMPTY_JOB_GROUPS;
      }
      const prev = jobsByRowRef.current;
      const stabilized = new Map<string, typeof jobs>();
      let allSame = next.size === prev.size;
      for (const [rowKey, group] of next) {
        const prevGroup = prev.get(rowKey);
        if (
          prevGroup &&
          prevGroup.length === group.length &&
          prevGroup.every((job, index) => job === group[index])
        ) {
          stabilized.set(rowKey, prevGroup);
        } else {
          stabilized.set(rowKey, group);
          allSame = false;
        }
      }
      if (allSame) return prev;
      jobsByRowRef.current = stabilized;
      return stabilized;
    }, [processedMessages, jobs, anchors]);
    function renderJobs(key: string) {
      const group = jobsByRow.get(key);
      if (!group) return null;
      return (
        <CodeAnalysisJobs
          key={`jobs:${key}`}
          jobs={jobs}
          visibleJobs={group}
          existingFiles={files}
          allowRelease={
            !showRepositoryWorkspace ||
            workspaceRelease?.threadId !== threadId ||
            !workspaceRelease?.available
          }
          onManageWorkspace={
            showRepositoryWorkspace ? openWorkspace : undefined
          }
        />
      );
    }
    const showWelcome =
      assistant !== null &&
      !isThreadLoading &&
      !historyError &&
      !isLoading &&
      !hasPendingApproval &&
      processedMessages.length === 0 &&
      jobs.length === 0;

    // Single-pass bucket instead of three .filter() calls per render.
    // ChatInterface re-renders on every stream token; the old form
    // walked `todos` three times each frame.
    const groupedTodos = useMemo(() => {
      const groups: Record<TodoItem["status"], TodoItem[]> = {
        in_progress: [],
        pending: [],
        completed: [],
      };
      for (const t of todos) {
        const bucket = groups[t.status];
        if (bucket) bucket.push(t);
      }
      return groups;
    }, [todos]);

    const hasTasks = todos.length > 0;
    const fileKeysCount = Object.keys(files).length;
    const hasFiles = fileKeysCount > 0;

    React.useEffect(() => setMetaOpen(null), [threadId]);
    React.useEffect(() => {
      if (metaOpen === "tasks" && !hasTasks) setMetaOpen(null);
      // Keep the Files selection through a temporarily empty optimistic
      // deletion so a failed deletion restores the visible list.
    }, [metaOpen, hasTasks]);

    // Build the message-id → ui[] index once per render instead of running
    // `ui?.filter(...)` inside every `processedMessages.map` iteration
    // (which was O(messages × ui_items) every streamed token).
    const uiByMessageId = useMemo(() => {
      const m = new Map<string, any[]>();
      if (!ui) return m;
      for (const u of ui) {
        const id = (u as any)?.metadata?.message_id;
        if (!id) continue;
        const arr = m.get(id);
        if (arr) arr.push(u);
        else m.set(id, [u]);
      }
      return m;
    }, [ui]);

    return (
      <div
        className={cn(
          "relative grid min-h-0 min-w-0 flex-1 overflow-hidden",
          // In empty chats, equal spacers center the prompts and composer together.
          // Only the prompt row shrinks and scrolls when the keyboard opens.
          showWelcome
            ? "welcome-canvas grid-rows-[fit-content(28%)_1fr_minmax(0,max-content)_auto_1fr] [@media(max-height:480px)]:grid-rows-[auto_0_minmax(0,1fr)_auto_0]"
            : "grid-rows-[fit-content(28%)_minmax(0,1fr)_auto] [@media(max-height:480px)]:grid-rows-[auto_minmax(0,1fr)_auto]"
        )}
      >
        <NotificationBanner />
        {/* use-stick-to-bottom owns the scroll position. Browser scroll
            anchoring can nudge scrollTop up a pixel on re-render, which the
            hook reads as the user scrolling away, so following stops. */}
        {/* Only the transcript follows new messages. Welcome prompts start at the top. */}
        <div
          key={showWelcome ? "welcome" : "transcript"}
          className={cn(
            "focus-visible:ring-ring min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain [overflow-anchor:none] focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
            showWelcome ? "row-start-3" : "row-start-2"
          )}
          id="conversation"
          role="region"
          tabIndex={0}
          aria-label="Conversation"
          ref={showWelcome ? undefined : scrollRef}
          onWheel={(event) => {
            // Mixed x/y overflow prevents the hook's wheel ancestor lookup
            // from recognizing this viewport while a resize is in flight.
            if (!showWelcome && event.deltaY < 0) stopScroll();
          }}
        >
          <div
            className={cn(
              "mx-auto w-full px-3 pt-3 sm:pt-4",
              showWelcome
                ? "max-w-[calc(var(--chat-max-width)+2rem)] pb-4 sm:px-4 sm:pb-6"
                : "max-w-[calc(var(--chat-max-width)+2rem)] pb-6 sm:px-6"
            )}
            ref={showWelcome ? undefined : contentRef}
          >
            {historyError && (
              <div
                role="alert"
                className="border-border rounded-lg border p-4 text-sm"
              >
                <p>Couldn’t load the latest conversation content.</p>
                <button
                  type="button"
                  onClick={retryHistory}
                  className="focus-visible:ring-ring mt-2 underline focus-visible:ring-2 focus-visible:outline-none"
                >
                  Retry loading conversation
                </button>
              </div>
            )}
            {isThreadLoading &&
            processedMessages.length === 0 &&
            !historyError ? (
              <ConversationSkeleton />
            ) : showWelcome ? (
              <WelcomeState
                key={assistant?.graph_id}
                graphId={assistant?.graph_id}
                onSelectPrompt={insertStarterPrompt}
              />
            ) : (
              <FileOpenerProvider
                key={`files:${threadId}`}
                files={files}
                sourceImageAttachments={sourceImageAttachments}
                sourceAttachmentRecords={sourceAttachmentRecords}
              >
                {renderJobs("")}
                {processedMessages.length > 0 && (
                  <ConversationHistory
                    key={threadId}
                    count={processedMessages.length}
                    stopFollowing={stopScroll}
                    renderRows={(start) =>
                      processedMessages.map((data, index) => {
                        const hidden =
                          index < start ||
                          isTaskOutcomeNotice(data.message, taskVerification);
                        if (hidden && !jobsByRow.has(data.stableKey)) {
                          return null;
                        }
                        const messageUi =
                          !hidden && data.message.id
                            ? uiByMessageId.get(data.message.id)
                            : undefined;
                        return (
                          <Fragment key={data.stableKey}>
                            {!hidden && (
                              <ChatMessage
                                onUseEvidence={addEvidence}
                                message={data.message}
                                toolCalls={data.toolCalls}
                                subagentStreams={
                                  data.toolCalls.some(
                                    (call) => call.name === "task"
                                  )
                                    ? subagents
                                    : undefined
                                }
                                isLoading={isLoading}
                                isStreaming={
                                  isLoading &&
                                  index === processedMessages.length - 1
                                }
                                ui={messageUi}
                                stream={messageUi?.length ? stream : undefined}
                                graphId={assistant?.graph_id}
                                threadRatings={threadRatings}
                                ratingToolContext={ratingToolsByMessage.get(
                                  data.stableKey
                                )}
                                files={files}
                                sourceImageAttachments={sourceImageAttachments}
                                rubricCheckNumber={checkNumbers.get(
                                  data.stableKey
                                )}
                              />
                            )}
                            {!hidden &&
                              index === candidateIndex &&
                              outcomeStatus}
                            {renderJobs(data.stableKey)}
                          </Fragment>
                        );
                      })
                    }
                  />
                )}
                {candidateIndex === -1 && outcomeStatus}
                <PendingToolApprovals
                  readTools={approvals?.readTools}
                  interrupts={interrupts}
                  onSubmit={resumeInterrupts}
                  submittingIds={approvalSubmittingIds}
                  queuedIds={approvalQueuedIds}
                />
                <AgentActivity
                  label={
                    taskVerification?.checking
                      ? "Checking completion"
                      : activity
                  }
                  visuallyHidden={taskVerification?.checking}
                />
              </FileOpenerProvider>
            )}
            {analysisError && (
              <div className="flex flex-wrap items-center gap-2">
                <p
                  role="status"
                  className="text-muted-foreground text-sm"
                >
                  Analysis progress is unavailable.
                  {analysisRetrying && " Retrying automatically."}
                </p>
                {!analysisRetrying && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="pointer-coarse:min-h-touch"
                    onClick={refreshAnalysis}
                  >
                    Refresh analysis jobs
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        <div
          className={cn(
            "pointer-events-none relative min-w-0",
            showWelcome ? "row-start-4" : "row-start-3"
          )}
        >
          {!isAtBottom && processedMessages.length > 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-full z-10 flex justify-center pb-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="bg-background pointer-events-auto gap-1.5 rounded-full shadow-md"
                onClick={(event) => {
                  void scrollToBottom({
                    animation:
                      reducedMotion || event.detail === 0
                        ? "instant"
                        : "smooth",
                  });
                }}
              >
                <ArrowDown
                  size={14}
                  aria-hidden="true"
                />
                Jump to latest
              </Button>
            </div>
          )}
          <div className="composer-surface bg-card @container/composer pointer-events-auto mx-auto mb-3 flex w-[calc(100%-24px)] max-w-(--chat-max-width) min-w-0 flex-col sm:mb-5 sm:w-[calc(100%-32px)] [@media(max-height:480px)]:mb-2">
            {(hasTasks || hasFiles) && (
              <div className="border-border bg-muted/60 flex max-h-[min(18rem,30dvh)] flex-col overflow-y-auto rounded-t-(--composer-radius) border-b empty:hidden">
                {!metaOpen && (
                  <>
                    {(() => {
                      const activeTask = todos.find(
                        (t) => t.status === "in_progress"
                      );

                      const totalTasks = todos.length;
                      const isCompleted =
                        totalTasks === groupedTodos.completed.length;

                      const tasksTrigger = (() => {
                        if (!hasTasks) return null;
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setMetaOpen((prev) =>
                                prev === "tasks" ? null : "tasks"
                              )
                            }
                            className="hover:bg-muted/50 focus-visible:ring-ring grid min-w-0 flex-1 cursor-pointer grid-cols-[auto_minmax(0,auto)_minmax(0,1fr)] items-center gap-2 rounded-tl-2xl px-4 py-3 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                            aria-expanded={metaOpen === "tasks"}
                          >
                            {(() => {
                              if (isCompleted) {
                                return [
                                  <CheckCircle
                                    key="icon"
                                    size={16}
                                    className="text-success/80"
                                  />,
                                  <span
                                    key="label"
                                    className="ml-px min-w-0 truncate text-sm"
                                  >
                                    All tasks completed
                                  </span>,
                                ];
                              }

                              if (activeTask != null) {
                                return [
                                  <div key="icon">
                                    {getStatusIcon(activeTask.status)}
                                  </div>,
                                  <span
                                    key="label"
                                    className="ml-px min-w-0 truncate text-sm"
                                  >
                                    Task{" "}
                                    {totalTasks - groupedTodos.pending.length}{" "}
                                    of {totalTasks}
                                  </span>,
                                  <span
                                    key="content"
                                    className="text-muted-foreground min-w-0 gap-2 truncate text-sm"
                                  >
                                    {activeTask.content}
                                  </span>,
                                ];
                              }

                              return [
                                <Circle
                                  key="icon"
                                  size={16}
                                  className="text-tertiary/70"
                                />,
                                <span
                                  key="label"
                                  className="ml-px min-w-0 truncate text-sm"
                                >
                                  Task{" "}
                                  {totalTasks - groupedTodos.pending.length} of{" "}
                                  {totalTasks}
                                </span>,
                              ];
                            })()}
                          </button>
                        );
                      })();

                      const filesTrigger = (() => {
                        if (!hasFiles) return null;
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setMetaOpen((prev) =>
                                prev === "files" ? null : "files"
                              )
                            }
                            className="text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-ring flex shrink-0 cursor-pointer items-center gap-2 rounded-tr-2xl px-4 py-3 text-left text-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                            aria-expanded={metaOpen === "files"}
                          >
                            <FileIcon
                              size={16}
                              aria-hidden="true"
                            />
                            Files
                            <span className="bg-primary text-primary-foreground inline-flex min-h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-medium">
                              {fileKeysCount}
                            </span>
                          </button>
                        );
                      })();

                      return (
                        <div className="flex min-w-0 items-center justify-between">
                          {tasksTrigger}
                          {filesTrigger}
                        </div>
                      );
                    })()}
                  </>
                )}

                {metaOpen && (
                  <>
                    <div className="border-border bg-sidebar sticky top-0 z-10 flex shrink-0 items-center border-b text-sm">
                      {hasTasks && (
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring aria-expanded:bg-muted/50 aria-expanded:text-foreground px-4 py-3 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset aria-expanded:font-semibold"
                          onClick={() =>
                            setMetaOpen((prev) =>
                              prev === "tasks" ? null : "tasks"
                            )
                          }
                          aria-expanded={metaOpen === "tasks"}
                        >
                          Tasks
                        </button>
                      )}
                      {hasFiles && (
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring aria-expanded:bg-muted/50 aria-expanded:text-foreground inline-flex items-center gap-2 px-4 py-3 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset aria-expanded:font-semibold"
                          onClick={() =>
                            setMetaOpen((prev) =>
                              prev === "files" ? null : "files"
                            )
                          }
                          aria-expanded={metaOpen === "files"}
                        >
                          Files
                          <span className="bg-primary text-primary-foreground inline-flex min-h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-medium">
                            {fileKeysCount}
                          </span>
                        </button>
                      )}
                      <div
                        className="flex-1"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        aria-label="Close panel"
                        title="Close panel"
                        onClick={() => setMetaOpen(null)}
                        className="text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:ring-ring mr-3 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div
                      ref={tasksContainerRef}
                      className="px-4 pt-3"
                    >
                      {metaOpen === "tasks" &&
                        Object.entries(groupedTodos)
                          .filter(([_, todos]) => todos.length > 0)
                          .map(([status, todos]) => (
                            <div
                              key={status}
                              className="mb-4"
                            >
                              <h3 className="text-tertiary mb-1 text-xs font-semibold tracking-wider uppercase">
                                {
                                  {
                                    pending: "Pending",
                                    in_progress: "In Progress",
                                    completed: "Completed",
                                  }[status]
                                }
                              </h3>
                              <div className="grid grid-cols-[auto_1fr] gap-3 rounded-sm p-1 pl-0 text-sm">
                                {todos.map((todo, index) => (
                                  <Fragment
                                    key={`${status}_${todo.id}_${index}`}
                                  >
                                    {getStatusIcon(todo.status, "mt-0.5")}
                                    <span className="wrap-break-word text-inherit">
                                      {todo.content}
                                    </span>
                                  </Fragment>
                                ))}
                              </div>
                            </div>
                          ))}

                      {metaOpen === "files" && (
                        <div className="mb-6">
                          <FilesPopover
                            files={files}
                            pendingFilePaths={pendingFilePaths}
                            setFiles={setFiles}
                            sourceImageAttachments={sourceImageAttachments}
                            sourceAttachmentRecords={sourceAttachmentRecords}
                            removeSourceImage={removeSourceImage}
                            editDisabled={
                              isLoading === true || hasPendingApproval
                            }
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            {showRepositoryWorkspace && (
              <div className="border-border flex items-center border-b px-2 sm:px-3">
                <RepositoryWorkspace
                  key={user?.user_id}
                  accountId={user?.user_id ?? ""}
                  threadId={analysisThreadId}
                  ensureThreadId={ensureThreadId}
                  chatBusy={isLoading || isThreadLoading || hasPendingApproval}
                  analysisRunning={jobs.some((job) => shouldPoll(job.status))}
                  open={workspaceOpen}
                  onOpenChange={setWorkspaceOpen}
                  onJobSubmitted={refreshAnalysis}
                  onReleaseAvailabilityChange={updateWorkspaceRelease}
                />
              </div>
            )}
            <ChatComposer
              accountId={userId}
              createdThreadId={createdThreadId}
              skillAuthoringRequest={skillAuthoringRequest}
              onSkillAuthoringRequestConsumed={onSkillAuthoringRequestConsumed}
              evidenceRequest={evidenceRequest}
              onEvidenceConsumed={consumeEvidence}
              assistant={assistant}
              approvals={approvals}
              isThreadLoading={isThreadLoading}
              serverQueuedCount={serverQueuedCount}
              messageQueue={messageQueue}
              isStopping={isStopping}
              isLoading={isLoading}
              files={files}
              sourceImageAttachments={sourceImageAttachments}
              sendMessage={sendMessage}
              stopStream={stopStream}
              ensureThreadId={ensureThreadId}
              onThreadFilesChanged={refreshFiles}
            />
          </div>
        </div>
      </div>
    );
  }
);

ChatInterface.displayName = "ChatInterface";
