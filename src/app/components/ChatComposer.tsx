"use client";

import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Square,
  ArrowUp,
  CornerDownLeft,
  ListPlus,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { ApprovalModeControl } from "./ApprovalModeControl";
import { AttachMenu } from "./AttachMenu";
import { DeliveryModeControl } from "./DeliveryModeControl";
import { ResponseJobs } from "./ResponseJobs";
import { ComposerShortcuts } from "./ComposerShortcuts";
import { MessageQueue } from "./MessageQueue";
import type { useQueuedMessages } from "@/app/hooks/useQueuedMessages";
import type { ApprovalModeState } from "@/app/hooks/useApprovalMode";
import type { MessageDelivery } from "@/lib/message-delivery";
import type { Assistant } from "@langchain/langgraph-sdk";
import { cn } from "@/lib/utils";
import { AttachmentsRow } from "@/app/components/AttachmentsRow";
import { ReferenceFileDialog } from "@/app/components/ReferenceFileDialog";
import { useAttachments } from "@/app/hooks/useAttachments";
import { useConnectivity } from "@/providers/ConnectivityProvider";
import { useQueryState } from "nuqs";
import type { MessageAttachment } from "@/lib/uploads";
import type { SourceImageRecord } from "@/lib/source-images";
import {
  skillAuthoringRequestMatches,
  type SkillAuthoringRequest,
} from "@/lib/skill-authoring-request";
import {
  insertSkillReference,
  matchSkillReferences,
  reconcileSkillReferences,
  submittedSkillReferences,
  type SkillQuery,
  type SkillReference,
} from "@/lib/skill-references";
import {
  fileAttachmentReference,
  fileReferenceEntries,
  insertFileReference,
  reconcileFileReferences,
  type FileQuery,
  type FileReference,
  type FileReferenceEntry,
} from "@/lib/file-references";
import type { SkillCatalogEntry } from "@/lib/skills";
import { useSkillReferenceCatalog } from "@/app/hooks/useSkillReferenceCatalog";
import { ReferenceInput } from "./composer/ReferenceInput";
import { ModelQuickPicker } from "./composer/ModelQuickPicker";

interface MessageDraft {
  text: string;
  references: SkillReference[];
  fileReferences: FileReference[];
}
const EMPTY_DRAFT: MessageDraft = {
  text: "",
  references: [],
  fileReferences: [],
};

interface ChatComposerProps {
  accountId?: string;
  createdThreadId?: string;
  serverQueuedCount?: number;
  messageQueue?: ReturnType<typeof useQueuedMessages>;
  isStopping?: boolean;
  skillAuthoringRequest?: SkillAuthoringRequest | null;
  onSkillAuthoringRequestConsumed?: (id: string) => void;
  /** Text to place in the composer. `replace` swaps out an untouched starter
   * prompt instead of appending to it; typed drafts are always kept. */
  evidenceRequest?: {
    text: string;
    threadId: string | null;
    replace?: boolean;
  } | null;
  onEvidenceConsumed?: () => void;
  assistant: Assistant | null;
  isLoading: boolean;
  isThreadLoading?: boolean;
  approvals?: ApprovalModeState;
  files: Record<string, string>;
  sourceImageAttachments: Record<string, SourceImageRecord>;
  sendMessage: (
    content: string | Array<Record<string, unknown>>,
    additionalKwargs?: Record<string, unknown>,
    delivery?: MessageDelivery
  ) => void | boolean | Promise<boolean>;
  stopStream: () => void;
  ensureThreadId: () => Promise<string | null>;
  /** Re-read thread files after an upload or delete completes server-side. */
  onThreadFilesChanged?: (threadId: string) => void;
}

/**
 * The message composer: textarea, attachment menu, send/stop button, and the
 * reference-file dialog. Split out of `ChatInterface` as a memo'd module so
 * that (1) keystrokes re-render only this subtree instead of the whole chat
 * pane, and (2) streamed tokens — which re-render `ChatInterface` every frame —
 * skip the composer entirely because all of its props are referentially stable
 * across tokens (`isLoading`/`files` change only at run/file boundaries; the
 * callbacks are memoized in `useChat`).
 */
export const ChatComposer = React.memo<ChatComposerProps>(
  ({
    accountId,
    createdThreadId,
    serverQueuedCount = 0,
    messageQueue,
    isStopping = false,
    assistant,
    evidenceRequest,
    onEvidenceConsumed,
    skillAuthoringRequest,
    onSkillAuthoringRequestConsumed,
    isLoading,
    isThreadLoading = false,
    approvals,
    files,
    sourceImageAttachments,
    sendMessage,
    stopStream,
    ensureThreadId,
    onThreadFilesChanged,
  }) => {
    const [threadId] = useQueryState("threadId");
    const [delivery, setDelivery] = useState<MessageDelivery>("queue");
    const [submittingKeys, setSubmittingKeys] = useState(new Set<string>());
    const submissions = useRef(new Set<string>());
    const newThreadKey = `${accountId ?? ""}:new-thread`;
    // Keep unsent text (including selected evidence) with its conversation.
    const [drafts, setDrafts] = useState<Record<string, MessageDraft>>({});
    useLayoutEffect(() => {
      if (!createdThreadId) return;
      const target = `${accountId ?? ""}:${createdThreadId}`;
      setDrafts((previous) => {
        if (!Object.hasOwn(previous, newThreadKey)) return previous;
        const next = {
          ...previous,
          [target]: previous[target] ?? previous[newThreadKey],
        };
        delete next[newThreadKey];
        return next;
      });
    }, [accountId, createdThreadId, newThreadKey]);
    const draftKey = `${accountId ?? ""}:${threadId ?? "new-thread"}`;
    const creatingCurrentThread = !!threadId && threadId === createdThreadId;
    const submitting =
      submittingKeys.has(draftKey) ||
      (creatingCurrentThread && submittingKeys.has(newThreadKey));
    const draft = drafts[draftKey] ?? EMPTY_DRAFT;
    const input = draft.text;
    const skillCatalog = useSkillReferenceCatalog(accountId);
    const setInput = useCallback(
      (value: React.SetStateAction<string>) => {
        setDrafts((previous) => {
          const oldDraft = previous[draftKey] ?? EMPTY_DRAFT;
          const text =
            typeof value === "function" ? value(oldDraft.text) : value;
          if (text === oldDraft.text) return previous;
          return {
            ...previous,
            [draftKey]: {
              text,
              references: reconcileSkillReferences(
                oldDraft.text,
                text,
                oldDraft.references
              ),
              fileReferences: reconcileFileReferences(
                oldDraft.text,
                text,
                oldDraft.fileReferences
              ),
            },
          };
        });
      },
      [draftKey]
    );
    const [isDragging, setIsDragging] = useState(false);
    const fileDragDepth = useRef(0);
    const [referenceDialogOpen, setReferenceDialogOpen] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const focusComposer = useCallback(() => textareaRef.current?.focus(), []);
    const lastEvidenceRef = useRef<typeof evidenceRequest>(null);
    const lastReplaceableRef = useRef<string | null>(null);
    const handledSkillRequests = useRef(new Set<string>());
    const [pendingSkillRequest, setPendingSkillRequest] =
      useState<SkillAuthoringRequest | null>(null);
    const matchingPendingSkill =
      pendingSkillRequest &&
      skillAuthoringRequestMatches(pendingSkillRequest, accountId, threadId)
        ? pendingSkillRequest
        : null;
    useEffect(() => {
      if (
        pendingSkillRequest &&
        !skillAuthoringRequestMatches(pendingSkillRequest, accountId, threadId)
      )
        setPendingSkillRequest(null);
    }, [pendingSkillRequest, threadId, accountId]);
    useEffect(() => {
      if (
        !skillAuthoringRequest ||
        handledSkillRequests.current.has(skillAuthoringRequest.id)
      )
        return;
      handledSkillRequests.current.add(skillAuthoringRequest.id);
      if (
        skillAuthoringRequestMatches(skillAuthoringRequest, accountId, threadId)
      ) {
        if (input) setPendingSkillRequest(skillAuthoringRequest);
        else {
          setInput(skillAuthoringRequest.text);
          textareaRef.current?.focus();
        }
      }
      onSkillAuthoringRequestConsumed?.(skillAuthoringRequest.id);
    }, [
      skillAuthoringRequest,
      onSkillAuthoringRequestConsumed,
      accountId,
      threadId,
      input,
      setInput,
    ]);
    useEffect(() => {
      if (!evidenceRequest || lastEvidenceRef.current === evidenceRequest)
        return;
      lastEvidenceRef.current = evidenceRequest;
      if (evidenceRequest.threadId === threadId) {
        const { text, replace } = evidenceRequest;
        const replaceable = lastReplaceableRef.current;
        setInput((previous) => {
          const untouched = !previous || previous === replaceable;
          if (replace && untouched) return text;
          return previous ? `${previous}\n\n${text}` : text;
        });
        lastReplaceableRef.current = replace ? text : null;
        textareaRef.current?.focus();
      }
      onEvidenceConsumed?.();
    }, [evidenceRequest, onEvidenceConsumed, threadId, setInput]);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    // Attachments are available in every run mode. Proxy mode follows the
    // admin switch, and the server supplies the file size limit.
    const { attachmentsEnabled, uploadMaxMb } = useConnectivity();

    const {
      items: attachments,
      addFiles,
      addReferences,
      remove: removeAttachment,
      prepareAttachments,
      hasUploading,
      accept: acceptAttr,
    } = useAttachments({
      threadId,
      createdThreadId,
      ensureThreadId,
      files,
      uploadMaxMb,
      onFilesChanged: onThreadFilesChanged,
    });

    const fileKeysCount = Object.keys(files).length;

    const submitDisabled =
      isThreadLoading || !assistant || submitting || isStopping;
    const skillsPending = skillCatalog.loading && !!input.trim();
    // Upload maintenance requires an idle thread; existing drafts retain files.
    const attachmentsDisabled =
      submitDisabled || isLoading || !attachmentsEnabled;
    const fileUnavailableReason = !attachmentsEnabled
      ? "Attachments have been disabled by an administrator."
      : isLoading
        ? "Files can be referenced after the current response finishes."
        : submitDisabled
          ? "Files can be referenced once the conversation is ready."
          : null;

    // `@file` mentions stay highlighted only while their file is attached.
    const attachedPaths = useMemo(
      () =>
        new Set(
          attachments.flatMap((item) =>
            item.phase === "reference"
              ? [item.path]
              : item.phase === "ready"
                ? [item.meta.artifact_path, item.meta.state_files_key].filter(
                    (path): path is string => !!path
                  )
                : []
          )
        ),
      [attachments]
    );
    const fileReferences = useMemo(
      () => draft.fileReferences.filter((ref) => attachedPaths.has(ref.path)),
      [draft.fileReferences, attachedPaths]
    );
    const fileCatalog = useMemo(
      () => fileReferenceEntries(files, sourceImageAttachments),
      [files, sourceImageAttachments]
    );
    const skillReferences = useMemo(
      () =>
        matchSkillReferences(
          input,
          skillCatalog.entries,
          draft.references,
          fileReferences
        ),
      [input, skillCatalog.entries, draft.references, fileReferences]
    );
    // Chips attached by an `@` mention follow that mention's lifetime.
    const mentionOwnedPaths = useRef(new Set<string>());
    useEffect(() => {
      for (const path of mentionOwnedPaths.current)
        if (!attachedPaths.has(path)) mentionOwnedPaths.current.delete(path);
    }, [attachedPaths]);
    const releaseMentions = useCallback(
      (paths: Iterable<string>) => {
        for (const path of paths) {
          if (!mentionOwnedPaths.current.delete(path)) continue;
          const chip = attachments.find(
            (item) => item.phase === "reference" && item.path === path
          );
          if (chip) removeAttachment(chip.localId, { quiet: true });
        }
      },
      [attachments, removeAttachment]
    );
    const handleTextChange = useCallback(
      (text: string) => {
        const kept = new Set(
          reconcileFileReferences(draft.text, text, draft.fileReferences).map(
            (ref) => ref.path
          )
        );
        setInput(text);
        releaseMentions(
          draft.fileReferences
            .map((ref) => ref.path)
            .filter((path) => !kept.has(path))
        );
      },
      [draft, setInput, releaseMentions]
    );
    const handleRemoveAttachment = useCallback(
      (localId: string) => {
        const chip = attachments.find((item) => item.localId === localId);
        if (chip?.phase === "reference")
          mentionOwnedPaths.current.delete(chip.path);
        removeAttachment(localId);
      },
      [attachments, removeAttachment]
    );
    const selectSkill = useCallback(
      (entry: SkillCatalogEntry, query: SkillQuery) => {
        const next = insertSkillReference(
          draft.text,
          query,
          entry,
          skillReferences
        );
        setDrafts((previous) => ({
          ...previous,
          [draftKey]: {
            text: next.text,
            references: next.references,
            fileReferences: reconcileFileReferences(
              draft.text,
              next.text,
              draft.fileReferences
            ),
          },
        }));
        return next;
      },
      [draft, draftKey, skillReferences]
    );
    const selectFile = useCallback(
      (entry: FileReferenceEntry, query: FileQuery) => {
        if (fileUnavailableReason) return null;
        const { attached, added } = addReferences([
          fileAttachmentReference(entry, files),
        ]);
        if (!attached.includes(entry.path)) return null;
        added.forEach((path) => mentionOwnedPaths.current.add(path));
        const next = insertFileReference(
          draft.text,
          query,
          entry,
          draft.fileReferences
        );
        setDrafts((previous) => ({
          ...previous,
          [draftKey]: {
            text: next.text,
            references: reconcileSkillReferences(
              draft.text,
              next.text,
              draft.references
            ),
            fileReferences: next.references,
          },
        }));
        return next;
      },
      [fileUnavailableReason, addReferences, files, draft, draftKey]
    );
    const hasDraft =
      !!input.trim() ||
      attachments.some((a) => a.phase === "ready" || a.phase === "reference");
    const hasQueue = (messageQueue?.items.length ?? 0) > 0;
    const showDelivery = (isLoading || hasQueue) && hasDraft;
    const sendDisabled =
      submitDisabled ||
      skillsPending ||
      hasUploading ||
      (!input.trim() &&
        attachments.every(
          (a) => a.phase !== "ready" && a.phase !== "reference"
        ));

    const handleSubmit = useCallback(
      async (e?: FormEvent<HTMLFormElement>, override?: MessageDelivery) => {
        if (e) e.preventDefault();
        if (
          submissions.current.has(draftKey) ||
          (creatingCurrentThread && submissions.current.has(newThreadKey)) ||
          hasUploading ||
          submitDisabled ||
          skillsPending
        )
          return;

        const messageText = input.trim();
        const prepared = prepareAttachments();
        const resolved = prepared.attachments;
        if (!messageText && resolved.length === 0) {
          prepared.release();
          return;
        }

        // Images are embedded inline as image_url blocks so the model can view
        // them. Every attachment (image or document) is also recorded on
        // additional_kwargs.attachments; the backend middleware reads those and
        // injects the artifact paths into the system prompt — no visible note
        // is written into the message text.
        const imageBlocks = resolved
          .filter((r) => r.imageUrl)
          .map((r) => ({
            type: "image_url",
            image_url: { url: r.imageUrl as string },
          }));
        const attachmentsKwarg: MessageAttachment[] = resolved.map((r) => ({
          path: r.path,
          name: r.filename,
          kind: r.kind,
          ...(r.detail ? { detail: r.detail } : {}),
          ...(r.source_image_ref
            ? { source_image_ref: r.source_image_ref }
            : {}),
        }));
        const submittedReferences = submittedSkillReferences(
          input,
          skillReferences
        );
        const additionalKwargs = {
          ...(attachmentsKwarg.length ? { attachments: attachmentsKwarg } : {}),
          ...(submittedReferences.length
            ? { skill_references: submittedReferences }
            : {}),
        };

        submissions.current.add(draftKey);
        setSubmittingKeys(new Set(submissions.current));
        try {
          let accepted;
          if (imageBlocks.length === 0) {
            // Documents-only or text-only. Keep a single space when the user sent
            // attachments without any text so the model still receives a turn.
            const text = messageText || (resolved.length ? " " : "");
            accepted = await sendMessage(
              text,
              additionalKwargs,
              isLoading || hasQueue ? (override ?? delivery) : undefined
            );
          } else {
            accepted = await sendMessage(
              [{ type: "text", text: messageText || " " }, ...imageBlocks],
              additionalKwargs,
              isLoading || hasQueue ? (override ?? delivery) : undefined
            );
          }
          if (accepted !== false) {
            prepared.commit();
            // A new conversation can move this draft while submission is pending.
            // Match the submitted snapshot so edits made in the meantime survive.
            setDrafts((previous) => {
              if (draft === EMPTY_DRAFT) return previous;
              const submitted = Object.keys(previous).find(
                (key) => previous[key] === draft
              );
              if (!submitted) return previous;
              const next = { ...previous };
              delete next[submitted];
              return next;
            });
          }
        } catch (error) {
          toast.error("Message was not sent", {
            description: error instanceof Error ? error.message : "Try again.",
          });
        } finally {
          prepared.release();
          submissions.current.delete(draftKey);
          setSubmittingKeys(new Set(submissions.current));
        }
      },
      [
        input,
        skillReferences,
        hasUploading,
        sendMessage,
        submitDisabled,
        skillsPending,
        prepareAttachments,
        isLoading,
        hasQueue,
        delivery,
        draft,
        draftKey,
        creatingCurrentThread,
        newThreadKey,
      ]
    );

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (submitDisabled || e.nativeEvent.isComposing || e.repeat) return;
        if (e.key === "Enter" && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          void handleSubmit(
            undefined,
            e.ctrlKey || e.metaKey
              ? delivery === "queue"
                ? "steer"
                : "queue"
              : undefined
          );
        }
      },
      [handleSubmit, submitDisabled, delivery]
    );

    return (
      <>
        {messageQueue && (
          <MessageQueue
            queue={messageQueue}
            onFocusComposer={focusComposer}
          />
        )}
        <form
          onSubmit={handleSubmit}
          aria-label="Message composer"
          className="relative flex min-w-0 flex-col rounded-[inherit]"
          onDragEnter={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            // A child receives dragenter before the previous target leaves.
            if (++fileDragDepth.current === 1) setIsDragging(true);
          }}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = attachmentsDisabled ? "none" : "copy";
          }}
          onDragLeave={() => {
            if (fileDragDepth.current && --fileDragDepth.current === 0) {
              setIsDragging(false);
            }
          }}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            fileDragDepth.current = 0;
            setIsDragging(false);
            if (attachmentsDisabled) {
              toast.info(
                fileUnavailableReason ??
                  "Attachments are unavailable right now."
              );
              return;
            }
            const dropped = Array.from(e.dataTransfer.files);
            if (dropped.length) addFiles(dropped);
          }}
        >
          <div
            aria-hidden="true"
            data-active={isDragging && !attachmentsDisabled}
            className="composer-drop-target pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 rounded-[inherit] text-sm font-semibold"
          >
            <Upload className="size-5" />
            Drop files to attach
          </div>
          {matchingPendingSkill && (
            <div
              role="status"
              className="border-border flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm"
            >
              <p className="min-w-0 flex-1">
                Keep your message and append the skill authoring request?
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (
                    !skillAuthoringRequestMatches(
                      matchingPendingSkill,
                      accountId,
                      threadId
                    )
                  )
                    return;
                  setInput((previous) =>
                    previous
                      ? `${previous}\n\n${matchingPendingSkill.text}`
                      : matchingPendingSkill.text
                  );
                  setPendingSkillRequest(null);
                  textareaRef.current?.focus();
                }}
                aria-label="Append skill request"
              >
                Append
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPendingSkillRequest(null)}
                aria-label="Cancel skill request"
              >
                Cancel
              </Button>
            </div>
          )}
          <AttachmentsRow
            items={attachments}
            onRemove={handleRemoveAttachment}
            onFocusComposer={focusComposer}
            disabled={submitting}
          />
          <ReferenceInput
            key={accountId}
            accountId={accountId}
            inputRef={textareaRef}
            value={input}
            isLoading={isLoading}
            submitAction={isLoading || hasQueue ? delivery : "send"}
            skillReferences={skillReferences}
            skillCatalog={skillCatalog.entries}
            skillCatalogLoading={skillCatalog.loading}
            skillCatalogError={skillCatalog.error}
            onRefreshSkills={skillCatalog.refresh}
            fileReferences={fileReferences}
            fileCatalog={fileCatalog}
            fileUnavailableReason={fileUnavailableReason}
            onChange={handleTextChange}
            onSelectSkill={selectSkill}
            onSelectFile={selectFile}
            onKeyDown={handleKeyDown}
          />
          <div className="pointer-coarse:[&_button]:min-h-touch pointer-coarse:[&_button]:min-w-touch flex flex-wrap items-center gap-1 px-2 pt-1 pb-2 sm:gap-2 sm:px-3 sm:pb-3">
            <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={acceptAttr}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    addFiles(Array.from(e.target.files));
                  }
                  e.target.value = "";
                }}
              />
              <AttachMenu
                disabled={attachmentsDisabled}
                disabledReason={fileUnavailableReason ?? undefined}
                fileCount={fileKeysCount}
                onUpload={() => fileInputRef.current?.click()}
                onReference={() => setReferenceDialogOpen(true)}
              />
              {approvals && (
                <ApprovalModeControl
                  key={`${accountId}:${threadId}:${assistant?.assistant_id}`}
                  approvals={approvals}
                  ready={!!threadId && !!assistant && !isThreadLoading}
                  unavailableReason={
                    !assistant
                      ? "Select an agent to choose an approval mode."
                      : !threadId
                        ? "Start a conversation to choose an approval mode."
                        : "Loading conversation…"
                  }
                />
              )}
              <ModelQuickPicker accountId={accountId} />
              <ResponseJobs
                key={`${accountId}:${threadId}`}
                threadId={threadId}
                isRunning={isLoading}
                onEmptyClose={focusComposer}
              />
              {serverQueuedCount > 0 && !messageQueue?.items.length ? (
                <span
                  role="status"
                  className="text-muted-foreground text-xs whitespace-nowrap"
                >
                  {serverQueuedCount} queued
                </span>
              ) : null}
            </div>
            <ComposerShortcuts
              action={isLoading || hasQueue ? delivery : "send"}
            />
            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
              {showDelivery && (
                <>
                  {isLoading && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Stop"
                      title="Stop the response and pause queued messages"
                      onClick={stopStream}
                      disabled={isStopping}
                      className="text-muted-foreground h-9 w-9 rounded-lg transition-none"
                    >
                      <Square
                        size={14}
                        aria-hidden="true"
                      />
                    </Button>
                  )}
                  <DeliveryModeControl
                    value={delivery}
                    onChange={setDelivery}
                  />
                </>
              )}
              <Button
                type={isLoading && !showDelivery ? "button" : "submit"}
                variant={isLoading && !showDelivery ? "destructive" : "default"}
                size="icon"
                onClick={isLoading && !showDelivery ? stopStream : undefined}
                aria-label={
                  showDelivery
                    ? delivery === "queue"
                      ? "Queue message"
                      : "Steer now"
                    : isLoading
                      ? "Stop"
                      : "Send message"
                }
                title={
                  showDelivery
                    ? delivery === "queue"
                      ? "Send after the current run finishes"
                      : "Interrupt the current response and send this user prompt now"
                    : undefined
                }
                className={cn(
                  "size-9 shrink-0 rounded-full font-medium sm:size-10 [&_svg]:size-5",
                  !(isLoading && !showDelivery) &&
                    "bg-foreground text-background hover:bg-foreground/90 active:bg-foreground/85 disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
                )}
                disabled={
                  isStopping || ((!isLoading || showDelivery) && sendDisabled)
                }
              >
                {showDelivery ? (
                  <>
                    <span className="sr-only">
                      {submitting
                        ? "Sending…"
                        : delivery === "queue"
                          ? "Queue"
                          : "Steer"}
                    </span>
                    {delivery === "queue" ? (
                      <ListPlus
                        size={16}
                        aria-hidden="true"
                      />
                    ) : (
                      <CornerDownLeft
                        size={16}
                        aria-hidden="true"
                      />
                    )}
                  </>
                ) : isLoading ? (
                  <>
                    <Square
                      size={14}
                      aria-hidden="true"
                    />
                    <span className="sr-only">
                      {isStopping ? "Stopping…" : "Stop"}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="sr-only">Send</span>
                    <ArrowUp
                      size={16}
                      strokeWidth={2.5}
                      aria-hidden="true"
                    />
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
        <ReferenceFileDialog
          open={referenceDialogOpen}
          onOpenChange={setReferenceDialogOpen}
          files={files}
          sourceImageAttachments={sourceImageAttachments}
          onConfirm={addReferences}
        />
      </>
    );
  }
);

ChatComposer.displayName = "ChatComposer";
