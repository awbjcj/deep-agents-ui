"use client";

import React, { useId, useMemo, useState } from "react";
import { SubAgentRun } from "@/app/components/SubAgentRun";
import { ToolCallBox } from "@/app/components/ToolCallBox";
import { reasoningSummary } from "@/lib/reasoning-summary";
import { ReasoningSummary } from "./ReasoningSummary";
import { ResponseDetails } from "@/app/components/ResponseDetails";
import { ResponseRatingBar } from "@/app/components/ResponseRatingBar";
import type { ThreadRatings } from "@/app/hooks/useThreadRatings";
import {
  generatedResponseFiles,
  responsesDetails,
} from "@/lib/responses-details";
import { MarkdownContent } from "@/app/components/MarkdownContent";
import { ContextSummaryCard } from "@/app/components/ContextSummaryCard";
import { SkillReferenceText } from "./skills/SkillReferenceText";
import { parseSkillReferences } from "@/lib/skill-references";
import { contextSummary } from "@/lib/context-summary";
import {
  isRubricRevisionMessage,
  isTaskStatusMessage,
} from "@/lib/task-outcome";
import {
  RubricRevisionCard,
  TaskStatusNotice,
} from "@/app/components/TaskOutcomeStatus";
import type { SubAgent, ToolCall } from "@/app/types/types";
import type { Message } from "@langchain/langgraph-sdk";
import type { SubagentStream } from "@langchain/langgraph-sdk/react";
import {
  extractStringFromMessageContent,
  extractImageUrlsFromMessage,
} from "@/app/utils/utils";
import {
  fileContentToText,
  inlineImageToFile,
  type MessageAttachment,
} from "@/lib/uploads";
import { fileMetadata } from "@/lib/file-downloads";
import { resolvedImageMime } from "@/lib/file-kind";
import { FileViewDialog } from "@/app/components/FileViewDialog";
import type { FileItem } from "@/app/types/types";
import {
  ChevronDown,
  ExternalLink,
  FileText,
  ImageOff,
  Maximize2,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  omitSourceImagePayloads,
  safeSourcePageUrl,
  SOURCE_IMAGE_LABELS,
  type SourceImageRecord,
} from "@/lib/source-images";

const ACTIVE_RESPONSE_STATUSES = new Set([
  "in_progress",
  "streaming",
  "pending",
]);

function ToolCallGroup({
  toolCalls,
  onUseEvidence,
  graphId,
  isLoading,
  files,
}: {
  toolCalls: ToolCall[];
  onUseEvidence?: (text: string) => void;
  graphId?: string;
  isLoading?: boolean;
  files: Record<string, string>;
}) {
  const activeCount = toolCalls.filter((c) => c.status === "pending").length;
  const errorCount = toolCalls.filter((c) => c.status === "error").length;
  const needsAttention =
    activeCount > 0 ||
    errorCount > 0 ||
    toolCalls.some((c) => c.status === "interrupted");
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const contentId = useId();
  const expanded = userExpanded ?? needsAttention;
  const names = useMemo(
    () => [...new Set(toolCalls.map((c) => c.name || "tool"))],
    [toolCalls]
  );
  const summary =
    activeCount > 0
      ? `Running ${activeCount} of ${toolCalls.length} tools`
      : errorCount > 0
        ? `Used ${toolCalls.length} tools · ${errorCount} failed`
        : `Used ${toolCalls.length} tools`;

  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-lg border transition-colors duration-150 motion-reduce:transition-none",
        expanded
          ? "border-border bg-card/60"
          : "hover:border-border/80 hover:bg-card/50 border-border/60"
      )}
    >
      <button
        type="button"
        onClick={() => setUserExpanded(!expanded)}
        aria-expanded={expanded}
        aria-controls={expanded ? contentId : undefined}
        className="pointer-coarse:min-h-touch focus-visible:ring-ring flex min-h-9 w-full items-center justify-between gap-2.5 px-2.5 py-1.5 text-left text-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      >
        <span className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
              errorCount > 0
                ? "bg-destructive/10 text-destructive"
                : activeCount > 0
                  ? "bg-primary/12 text-(--color-primary)"
                  : "bg-muted text-muted-foreground"
            )}
          >
            <Wrench className="size-3.5" />
          </span>
          <span className="text-foreground shrink-0 font-medium">
            {summary}
          </span>
          <span className="text-muted-foreground hidden min-w-0 truncate font-mono text-xs sm:inline">
            {names.join(", ")}
          </span>
        </span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={cn(
            "text-muted-foreground disclosure-motion shrink-0",
            expanded && "rotate-180"
          )}
        />
      </button>
      {expanded && (
        <div
          id={contentId}
          className="disclosure-reveal border-border/70 flex flex-col gap-0.5 border-t p-1"
        >
          {toolCalls.map((toolCall) => (
            <ToolCallBox
              showAnalysisJob={false}
              onUseEvidence={onUseEvidence}
              key={toolCall.id}
              toolCall={toolCall}
              graphId={graphId}
              isLoading={isLoading}
              files={files}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface ChatMessageProps {
  onUseEvidence?: (text: string) => void;
  message: Message;
  toolCalls: ToolCall[];
  subagentStreams?: ReadonlyMap<string, SubagentStream>;
  isLoading?: boolean;
  isStreaming?: boolean;
  ui?: any[];
  stream?: any;
  graphId?: string;
  threadRatings?: ThreadRatings | null;
  ratingToolContext?: string;
  files: Record<string, string>;
  sourceImageAttachments: Record<string, SourceImageRecord>;
  /** 1-based grader pass number for runtime revision requests. */
  rubricCheckNumber?: number;
}

export const ChatMessage = React.memo<ChatMessageProps>(
  ({
    message,
    onUseEvidence,
    toolCalls,
    subagentStreams,
    isLoading,
    isStreaming,
    ui,
    stream,
    graphId,
    threadRatings,
    ratingToolContext,
    files,
    sourceImageAttachments,
    rubricCheckNumber,
  }) => {
    // Runtime grader requests arrive as human messages but are not the user's
    // words; they render as a card, never as a user bubble.
    const isRubricRevision = isRubricRevisionMessage(message);
    const isTaskStatus = isTaskStatusMessage(message);
    const isUser = message.type === "human" && !isRubricRevision;
    const isToolResult = message.type === "tool";
    const messageContent = isToolResult
      ? ""
      : extractStringFromMessageContent(message);
    const skillReferences = useMemo(
      () =>
        isUser
          ? parseSkillReferences(
              message.additional_kwargs?.skill_references,
              messageContent
            )
          : [],
      [isUser, message, messageContent]
    );
    const summary = useMemo(
      () => contextSummary(message, messageContent),
      [message, messageContent]
    );
    const reasoning = useMemo(() => reasoningSummary(message), [message]);
    const hasContent = messageContent && messageContent.trim() !== "";
    const hasToolCalls = toolCalls.length > 0;
    const ratingTools = useMemo(
      () => ratingToolContext?.split("\n"),
      [ratingToolContext]
    );
    const responseStatus = message.response_metadata?.status;
    const ratingTargetId =
      threadRatings &&
      message.type === "ai" &&
      !isStreaming &&
      !summary &&
      !ACTIVE_RESPONSE_STATUSES.has(
        typeof responseStatus === "string" ? responseStatus : ""
      ) &&
      (hasContent ||
        generatedResponseFiles(message).length > 0 ||
        responsesDetails(message).refusals.some((refusal) => refusal.trim()))
        ? message.id
        : undefined;

    // Human messages can carry attachments: images are embedded inline as
    // image_url content blocks (for multimodal viewing) and documents are
    // recorded on additional_kwargs.attachments. Surface both as a compact
    // strip above the bubble so the user sees what they sent.
    const messageAttachments = useMemo(() => {
      if (!isUser) return [] as MessageAttachment[];
      const raw = (message as { additional_kwargs?: Record<string, unknown> })
        .additional_kwargs?.attachments;
      if (!Array.isArray(raw)) return [] as MessageAttachment[];
      return raw.filter(
        (a): a is MessageAttachment =>
          typeof a === "object" &&
          a !== null &&
          typeof (a as MessageAttachment).path === "string"
      );
    }, [isUser, message]);
    const attachmentImageUrls = useMemo(
      () =>
        isUser
          ? omitSourceImagePayloads(
              extractImageUrlsFromMessage(message),
              messageAttachments
            )
          : [],
      [isUser, message, messageAttachments]
    );
    const docAttachments = useMemo(
      () =>
        messageAttachments.filter((attachment) => attachment.kind !== "image"),
      [messageAttachments]
    );
    const sourceImageMessageAttachments = useMemo(
      () =>
        messageAttachments.filter((attachment) => {
          const ref = attachment.source_image_ref;
          return (
            attachment.kind === "image" &&
            typeof ref?.attachment_id === "string" &&
            typeof ref.artifact_path === "string"
          );
        }),
      [messageAttachments]
    );
    const hasAttachments =
      attachmentImageUrls.length > 0 ||
      docAttachments.length > 0 ||
      sourceImageMessageAttachments.length > 0;

    // Build a tool_call_id → ui-component index once instead of calling
    // ui?.find(...) inside the toolCalls.map below. Streaming re-renders this
    // component every token, so the previous O(toolCalls × ui_items) lookup
    // was paid per frame even when no ui components were emitted.
    const uiByToolCallId = useMemo(() => {
      const m = new Map<string, any>();
      if (!ui) return m;
      for (const u of ui) {
        const id = (u as any)?.metadata?.tool_call_id;
        if (id && !m.has(id)) m.set(id, u);
      }
      return m;
    }, [ui]);

    const subAgents = useMemo(() => {
      return toolCalls
        .filter((toolCall: ToolCall) => {
          return (
            toolCall.name === "task" &&
            toolCall.args["subagent_type"] &&
            toolCall.args["subagent_type"] !== "" &&
            toolCall.args["subagent_type"] !== null
          );
        })
        .map((toolCall: ToolCall): SubAgent => {
          const subagentType = (toolCall.args as Record<string, unknown>)[
            "subagent_type"
          ] as string;
          return {
            id: toolCall.id,
            name: toolCall.name,
            subAgentName: subagentType,
            input: toolCall.args,
            output: toolCall.result ? { result: toolCall.result } : undefined,
            status: toolCall.status,
          };
        });
    }, [toolCalls]);

    // Attachments open in the same viewer as workspace files, so an attached
    // screenshot gets the full-size view and download the file list already
    // provides rather than a second, parallel lightbox.
    const [viewedAttachment, setViewedAttachment] = useState<FileItem | null>(
      null
    );

    if (isRubricRevision)
      return (
        <RubricRevisionCard
          content={messageContent}
          checkNumber={rubricCheckNumber}
        />
      );
    if (isTaskStatus) return <TaskStatusNotice content={messageContent} />;

    return (
      <div
        className={cn(
          "flex w-full max-w-full",
          isUser && !summary && "flex-row-reverse overflow-x-hidden"
        )}
      >
        <div
          className={cn(
            "max-w-full min-w-0",
            isUser && !summary ? "max-w-[76%]" : "w-full"
          )}
        >
          {hasAttachments && (
            <div
              className={cn(
                "mt-4 flex flex-wrap gap-2",
                isUser && "justify-end"
              )}
            >
              {attachmentImageUrls.map((url, idx) => {
                const label = `Attached image ${idx + 1}`;
                const asFile = inlineImageToFile(url, label);
                const thumbnail = (
                  <img
                    src={url}
                    alt={label}
                    // object-contain, not object-cover: a centre-cropped
                    // square of a screenshot usually hides the part the user
                    // is asking about. Fixed height keeps the row aligned
                    // while widths follow each image's real aspect ratio.
                    className="h-24 w-auto max-w-[220px] object-contain"
                  />
                );
                // A remote image has no base64 body to hand the viewer, so it
                // stays a plain thumbnail rather than advertising an action
                // that would open an empty dialog.
                if (!asFile) {
                  return (
                    <span
                      key={`img-${idx}`}
                      className="border-border bg-muted inline-flex overflow-hidden rounded-xl border shadow-sm"
                    >
                      {thumbnail}
                    </span>
                  );
                }
                return (
                  <button
                    key={`img-${idx}`}
                    type="button"
                    onClick={() => setViewedAttachment(asFile)}
                    aria-label={`View ${label} full size`}
                    className="hover:border-primary/50 group border-border bg-muted focus-visible:ring-primary/50 relative inline-flex overflow-hidden rounded-xl border shadow-sm transition-colors focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none"
                  >
                    {thumbnail}
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-focus-visible:transition-none motion-reduce:transition-none"
                    >
                      <Maximize2 className="h-4 w-4 text-white" />
                    </span>
                  </button>
                );
              })}
              {sourceImageMessageAttachments.map((attachment) => {
                const ref = attachment.source_image_ref!;
                const record = sourceImageAttachments[ref.attachment_id];
                const isMatchingRecord =
                  record?.artifact_path === ref.artifact_path;
                const rawFile = files[ref.artifact_path];
                const fileContent = isMatchingRecord
                  ? fileContentToText(rawFile)
                  : "";
                const metadata = fileMetadata(
                  rawFile,
                  ref.artifact_path,
                  record
                );
                const mime = resolvedImageMime(
                  metadata.filename || ref.artifact_path,
                  metadata.mimeType,
                  metadata.encoding
                );
                const sourceUrl = record
                  ? safeSourcePageUrl(record.source_page_url)
                  : null;

                if (!fileContent || !record || !mime) {
                  return (
                    <span
                      key={ref.attachment_id}
                      className="border-border/80 bg-card/55 text-muted-foreground inline-flex max-w-[280px] items-center gap-2.5 rounded-xl border border-dashed px-3 py-2.5 text-xs"
                    >
                      <span className="bg-muted/70 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
                        <ImageOff
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="min-w-0">
                        <span className="text-foreground/80 block truncate font-medium">
                          {attachment.name}
                        </span>
                        <span className="mt-0.5 block text-xs">
                          Source image unavailable
                        </span>
                      </span>
                    </span>
                  );
                }

                return (
                  <span
                    key={ref.attachment_id}
                    className="border-border/75 bg-card inline-flex max-w-[280px] items-center gap-2.5 rounded-xl border p-2.5 shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setViewedAttachment({
                          path: ref.artifact_path,
                          content: fileContent,
                          ...metadata,
                          sourceImage: record,
                        })
                      }
                      aria-label={`View ${attachment.name} full size`}
                      className="group/preview focus-visible:ring-primary/50 relative shrink-0 overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <img
                        src={`data:${mime};base64,${fileContent}`}
                        alt={attachment.name}
                        className="h-14 w-14 object-cover transition-opacity duration-150 group-hover/preview:opacity-85 motion-reduce:transition-none"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity duration-150 group-hover/preview:opacity-100 group-focus-visible/preview:opacity-100 group-focus-visible/preview:transition-none motion-reduce:transition-none">
                        <Maximize2
                          className="h-4 w-4 text-white"
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                    <span className="min-w-0">
                      <span className="text-foreground block truncate text-xs font-medium">
                        {attachment.name}
                      </span>
                      <span className="bg-primary/8 mt-0.5 inline-flex rounded-full px-1.5 py-0.5 text-xs font-semibold text-(--color-primary)">
                        {SOURCE_IMAGE_LABELS[record.source]} source image
                      </span>
                      {sourceUrl && (
                        <a
                          href={sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring mt-0.5 inline-flex items-center gap-1 text-xs focus-visible:ring-2 focus-visible:outline-none"
                        >
                          Open source
                          <ExternalLink
                            aria-hidden="true"
                            className="h-2.5 w-2.5"
                          />
                        </a>
                      )}
                    </span>
                  </span>
                );
              })}
              {docAttachments.map((doc, idx) => (
                <span
                  key={`doc-${idx}`}
                  title={doc.path}
                  className="border-border/80 bg-card inline-flex max-w-[220px] items-center gap-2 rounded-lg border px-3 py-2 text-xs shadow-sm"
                >
                  <span className="bg-primary/10 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-(--color-primary)">
                    <FileText className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate font-medium">{doc.name}</span>
                </span>
              ))}
            </div>
          )}
          {reasoning && (
            <ReasoningSummary
              content={reasoning}
              isStreaming={isStreaming}
            />
          )}
          {summary && <ContextSummaryCard summary={summary} />}
          {hasContent && !summary && (
            <div className={cn("relative flex items-end gap-0")}>
              <div
                className={cn(
                  "mt-4 max-w-full min-w-0 text-base leading-[165%] wrap-break-word",
                  isUser
                    ? "text-foreground rounded-2xl rounded-br-sm bg-(--color-user-message-bg) px-5 py-3"
                    : "text-foreground w-full font-normal"
                )}
              >
                {isUser ? (
                  <p className="m-0 text-base leading-relaxed wrap-break-word whitespace-pre-wrap">
                    <SkillReferenceText
                      text={messageContent}
                      references={skillReferences}
                    />
                  </p>
                ) : hasContent ? (
                  <MarkdownContent
                    content={messageContent}
                    files={files}
                    isStreaming={isStreaming}
                  />
                ) : null}
              </div>
            </div>
          )}
          {!isUser && !isToolResult && (
            <ResponseDetails
              message={message}
              files={files}
            />
          )}
          {threadRatings && ratingTargetId && (
            <ResponseRatingBar
              className="mt-3"
              ratings={threadRatings}
              targetType="agent_message"
              targetId={ratingTargetId}
              domain={graphId}
              tools={ratingTools}
            />
          )}
          {viewedAttachment && (
            <FileViewDialog
              file={viewedAttachment}
              onSaveFile={async () => {}}
              onClose={() => setViewedAttachment(null)}
              editDisabled
            />
          )}
          {hasToolCalls &&
            (() => {
              const directCalls = toolCalls.filter(
                (tc: ToolCall) => !subAgents.some((agent) => agent.id === tc.id)
              );
              if (directCalls.length === 0) return null;
              const canGroup =
                directCalls.length >= 2 &&
                directCalls.every((tc: ToolCall) => !uiByToolCallId.has(tc.id));
              return (
                <div className="mt-3 flex w-full flex-col gap-1">
                  {canGroup ? (
                    <ToolCallGroup
                      toolCalls={directCalls}
                      onUseEvidence={onUseEvidence}
                      graphId={graphId}
                      isLoading={isLoading}
                      files={files}
                    />
                  ) : (
                    directCalls.map((toolCall: ToolCall) => {
                      const toolCallGenUiComponent = uiByToolCallId.get(
                        toolCall.id
                      );
                      return (
                        <ToolCallBox
                          showAnalysisJob={false}
                          onUseEvidence={onUseEvidence}
                          key={toolCall.id}
                          toolCall={toolCall}
                          uiComponent={toolCallGenUiComponent}
                          stream={toolCallGenUiComponent ? stream : undefined}
                          graphId={graphId}
                          isLoading={isLoading}
                          files={files}
                        />
                      );
                    })
                  )}
                </div>
              );
            })()}
          {!isUser && subAgents.length > 0 && (
            <div className="mt-2 flex min-w-0 flex-col gap-3">
              {subAgents.map((subAgent) => (
                <SubAgentRun
                  key={subAgent.id}
                  subAgent={subAgent}
                  execution={subagentStreams?.get(subAgent.id)}
                  threadRatings={threadRatings}
                  files={files}
                  onUseEvidence={onUseEvidence}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);

ChatMessage.displayName = "ChatMessage";
