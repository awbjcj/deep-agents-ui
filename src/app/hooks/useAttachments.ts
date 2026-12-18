"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { v4 as uuidv4 } from "uuid";
import { toast } from "sonner";
import {
  ACCEPT_ATTR,
  LOG_UPLOAD_EXTS,
  UPLOAD_MAX_MB,
  UPLOAD_MAX_PER_SEND,
  deleteUpload,
  uploadFile,
  type UploadKind,
  type UploadResponse,
} from "@/lib/uploads";
import {
  serializeAttachment,
  type SourceImageRef,
  type SourceImageSource,
} from "@/lib/source-images";

export type AttachmentState =
  | { phase: "uploading"; localId: string; file: File }
  | { phase: "ready"; localId: string; meta: UploadResponse; threadId: string }
  | {
      phase: "reference";
      localId: string;
      path: string;
      filename: string;
      kind: UploadKind;
      thumb?: string;
      source_image_ref?: SourceImageRef;
      source?: SourceImageSource;
    }
  | { phase: "error"; localId: string; file: File; error: string };

/**
 * A new file the user wants to reference instead of uploading. `thumb` is a
 * ready-to-render data URL for image references. Source-image thumbnails are
 * transient previews; their durable message metadata is `source_image_ref`.
 */
export interface AttachmentReference {
  path: string;
  filename: string;
  kind: UploadKind;
  thumb?: string;
  source_image_ref?: SourceImageRef;
  source?: SourceImageSource;
}

/**
 * Normalized attachment ready to be sent. Covers both freshly uploaded files
 * and references to existing thread files. `imageUrl` is the data URL to embed
 * inline for multimodal viewing (null for documents); `detail` is a short
 * human hint surfaced to the agent via the message's `additional_kwargs`.
 */
export interface ResolvedAttachment {
  path: string;
  filename: string;
  kind: UploadKind;
  detail?: string;
  imageUrl: string | null;
  source_image_ref?: SourceImageRef;
}

interface PreparedAttachments {
  attachments: ResolvedAttachment[];
  commit: () => void;
  release: () => void;
}

interface UseAttachmentsOpts {
  threadId: string | null;
  createdThreadId?: string;
  ensureThreadId: () => Promise<string | null>;
  files: Record<string, string>;
  uploadMaxMb?: number;
  /**
   * Called after an upload or delete lands in the thread. Those writes run
   * outside the chat stream, so the Files list must re-read thread state.
   */
  onFilesChanged?: (threadId: string) => void;
}

const ALL_EXTS = new Set(ACCEPT_ATTR.split(",").map((ext) => ext.slice(1)));

function extOf(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

/** Best display name for an attachment chip regardless of its phase. */
function attachmentName(item: AttachmentState): string {
  switch (item.phase) {
    case "ready":
      return item.meta.filename;
    case "reference":
      return item.filename;
    default:
      return item.file.name; // uploading | error
  }
}

/** Manage attachment uploads and reservations for the active conversation. */
export function useAttachments({
  threadId,
  createdThreadId,
  ensureThreadId,
  files,
  uploadMaxMb = UPLOAD_MAX_MB,
  onFilesChanged,
}: UseAttachmentsOpts) {
  const [items, setItems] = useState<AttachmentState[]>([]);
  const aborters = useRef(new Map<string, AbortController>());
  const previousThreadId = useRef(threadId);
  const draftCreationBaseline = useRef(createdThreadId);
  const itemsRef = useRef<AttachmentState[]>([]);
  const reserved = useRef(new Set<string>());
  const pendingRemovals = useRef(new Set<string>());
  const uploadQueue = useRef<Promise<void>>(Promise.resolve());

  // Upload callbacks and composer events can run before React commits a render.
  const updateItems = useCallback(
    (update: (current: AttachmentState[]) => AttachmentState[]) => {
      const next = update(itemsRef.current);
      itemsRef.current = next;
      setItems(next);
    },
    []
  );

  // Keep draft uploads only when that draft became the new conversation.
  useLayoutEffect(() => {
    const previous = previousThreadId.current;
    const openedDraftConversation =
      previous === null &&
      threadId === createdThreadId &&
      createdThreadId !== draftCreationBaseline.current;
    if (previous !== threadId && !openedDraftConversation) {
      const readyItems = itemsRef.current.filter(
        (item): item is Extract<AttachmentState, { phase: "ready" }> =>
          item.phase === "ready" && !reserved.current.has(item.localId)
      );
      readyItems.forEach((item) => {
        if (!item.meta.state_files_key) return;
        void deleteUpload(item.threadId, item.meta.state_files_key).catch(
          () => {
            // Best-effort cleanup; user already moved on.
          }
        );
      });
      aborters.current.forEach((c) => c.abort());
      aborters.current.clear();
      pendingRemovals.current.clear();
      updateItems(() => []);
    }
    if (threadId === null && previous !== null)
      draftCreationBaseline.current = createdThreadId;
    previousThreadId.current = threadId;
  }, [createdThreadId, threadId, updateItems]);

  useEffect(() => {
    const stale = itemsRef.current.filter(
      (item) =>
        item.phase === "reference" &&
        item.source_image_ref !== undefined &&
        !(item.source_image_ref.artifact_path in files)
    );
    if (stale.length === 0) return;
    const staleIds = new Set(stale.map((item) => item.localId));
    updateItems((items) => items.filter((item) => !staleIds.has(item.localId)));
    toast.warning(
      stale.length === 1
        ? `Removed unavailable source image "${attachmentName(stale[0]!)}"`
        : `Removed ${stale.length} unavailable source image references`
    );
  }, [files, updateItems]);

  // Abort in-flight uploads on unmount
  useEffect(() => {
    const uploads = aborters.current;
    const removals = pendingRemovals.current;
    return () => {
      uploads.forEach((c) => c.abort());
      removals.clear();
    };
  }, []);

  const update = useCallback(
    (localId: string, next: AttachmentState | null) => {
      updateItems((items) =>
        next === null
          ? items.filter((item) => item.localId !== localId)
          : items.map((item) => (item.localId === localId ? next : item))
      );
    },
    [updateItems]
  );

  const beginUpload = useCallback(
    async (item: { localId: string; file: File }) => {
      const controller = new AbortController();
      aborters.current.set(item.localId, controller);
      // Each upload stores through an exclusive thread maintenance run.
      // Register cancellation before waiting so queued chips remain removable.
      const previous = uploadQueue.current;
      let release!: () => void;
      uploadQueue.current = new Promise<void>((resolve) => {
        release = resolve;
      });
      try {
        await previous;
        if (controller.signal.aborted) return;
        const uploadThreadId = threadId ?? (await ensureThreadId());
        if (controller.signal.aborted) return;
        if (!uploadThreadId) {
          throw new Error("Create a thread before uploading files.");
        }
        const meta = await uploadFile(
          uploadThreadId,
          item.file,
          controller.signal
        );
        if (controller.signal.aborted) {
          if (meta.state_files_key)
            await deleteUpload(uploadThreadId, meta.state_files_key);
          return;
        }
        if (!meta.artifact_path && !meta.state_files_key)
          throw new Error(
            "The upload response did not include a stored file path."
          );
        update(item.localId, {
          phase: "ready",
          localId: item.localId,
          meta,
          threadId: uploadThreadId,
        });
        onFilesChanged?.(uploadThreadId);
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : "Upload failed";
        update(item.localId, {
          phase: "error",
          localId: item.localId,
          file: item.file,
          error: msg,
        });
        toast.error(`Upload failed: ${item.file.name}`, { description: msg });
      } finally {
        aborters.current.delete(item.localId);
        release();
      }
    },
    [ensureThreadId, onFilesChanged, threadId, update]
  );

  const addFiles = useCallback(
    (incoming: File[]) => {
      // Every addition uses the current batch size, including queued removals.
      const remaining =
        UPLOAD_MAX_PER_SEND -
        itemsRef.current.length -
        pendingRemovals.current.size;
      if (remaining <= 0) {
        toast.warning(`Max ${UPLOAD_MAX_PER_SEND} attachments per message.`);
        return;
      }

      const accepted: Array<{ state: AttachmentState; file: File }> = [];
      for (const file of incoming) {
        if (accepted.length >= remaining) {
          toast.warning(`Max ${UPLOAD_MAX_PER_SEND} attachments per message.`);
          break;
        }
        const ext = extOf(file.name);
        if (!ALL_EXTS.has(ext)) {
          if (ext === "mf4" || ext === "log") {
            toast.error(`Unsupported chat upload: ${file.name}`, {
              description:
                "Analyze MF4 and LOG recordings via an Aspera Shares link or Jira ticket.",
            });
          } else {
            toast.error(`Unsupported file type: ${file.name}`);
          }
          continue;
        }
        if (file.size === 0) {
          toast.error(`Empty file cannot be uploaded: ${file.name}`);
          continue;
        }
        if (file.size > uploadMaxMb * 1_000_000) {
          toast.error(
            `Too large (>${uploadMaxMb} MB): ${file.name}`,
            LOG_UPLOAD_EXTS.includes(ext)
              ? {
                  description:
                    "For larger files, paste an Aspera Shares link or attach via Jira.",
                }
              : undefined
          );
          continue;
        }
        const localId = uuidv4();
        accepted.push({
          state: { phase: "uploading", localId, file },
          file,
        });
      }

      if (accepted.length === 0) return;

      const states = accepted.map((a) => a.state);
      updateItems((items) => [...items, ...states]);
      accepted.forEach((a) => {
        void beginUpload({ localId: a.state.localId, file: a.file });
      });
    },
    [beginUpload, updateItems, uploadMaxMb]
  );

  /**
   * Attach existing thread files. Returns the requested paths that are now
   * attached (newly added or already present) and the subset newly added.
   */
  const addReferences = useCallback(
    (refs: AttachmentReference[]): { attached: string[]; added: string[] } => {
      const existingPaths = new Set(
        itemsRef.current.flatMap((it) =>
          it.phase === "reference"
            ? [it.path]
            : it.phase === "ready"
              ? [it.meta.artifact_path, it.meta.state_files_key].filter(
                  (path): path is string => !!path
                )
              : []
        )
      );
      const attached = refs
        .map((ref) => ref.path)
        .filter((path) => existingPaths.has(path));
      const added: string[] = [];
      const remaining =
        UPLOAD_MAX_PER_SEND -
        itemsRef.current.length -
        pendingRemovals.current.size;

      const accepted: AttachmentState[] = [];
      for (const ref of refs) {
        if (existingPaths.has(ref.path)) continue;
        if (accepted.length >= remaining) {
          toast.warning(`Max ${UPLOAD_MAX_PER_SEND} attachments per message.`);
          break;
        }
        existingPaths.add(ref.path);
        attached.push(ref.path);
        added.push(ref.path);
        accepted.push({
          phase: "reference",
          localId: uuidv4(),
          path: ref.path,
          filename: ref.filename,
          kind: ref.kind,
          thumb: ref.thumb,
          source_image_ref: ref.source_image_ref,
          source: ref.source,
        });
      }

      if (accepted.length > 0) updateItems((items) => [...items, ...accepted]);
      return { attached, added };
    },
    [updateItems]
  );

  const remove = useCallback(
    (localId: string, options?: { quiet?: boolean }) => {
      if (reserved.current.has(localId)) return;
      const targetIndex = itemsRef.current.findIndex(
        (it) => it.localId === localId
      );
      const target = itemsRef.current[targetIndex];
      if (!target) return;
      aborters.current.get(localId)?.abort();
      aborters.current.delete(localId);
      update(localId, null);

      const name = attachmentName(target);

      if (target.phase === "ready" && target.meta.state_files_key) {
        // Already uploaded to the thread — delete it server-side and report the
        // outcome so the user knows the file left the conversation.
        const stateFilesKey = target.meta.state_files_key;
        const cleanupThreadId = target.threadId;
        // Keep this slot available for rollback until the server confirms deletion.
        pendingRemovals.current.add(localId);
        void (async () => {
          try {
            await deleteUpload(cleanupThreadId, stateFilesKey);
            pendingRemovals.current.delete(localId);
            onFilesChanged?.(cleanupThreadId);
            toast.success(`Removed "${name}" from thread`);
          } catch (err) {
            // The server still owns the artifact, so put the chip back instead
            // of leaving the composer in a falsely-clean state. Do not restore
            // it after the user has moved to another conversation.
            if (pendingRemovals.current.delete(localId)) {
              updateItems((items) => {
                const restored = [...items];
                restored.splice(
                  Math.min(targetIndex, restored.length),
                  0,
                  target
                );
                return restored;
              });
            }
            toast.error(`Couldn't remove "${name}" from thread`, {
              description: err instanceof Error ? err.message : undefined,
            });
          }
        })();
      } else if (target.phase === "uploading") {
        toast.info(`Canceled upload "${name}"`);
      } else if (!options?.quiet) {
        // A reference chip or a failed upload — nothing is stored on the thread.
        toast.success(`Removed "${name}"`);
      }
    },
    [onFilesChanged, update, updateItems]
  );

  const clear = useCallback(() => {
    aborters.current.forEach((c) => c.abort());
    aborters.current.clear();
    pendingRemovals.current.clear();
    updateItems(() => []);
  }, [updateItems]);

  const prepareAttachments = useCallback((): PreparedAttachments => {
    const current = itemsRef.current;
    const candidates = current.filter(
      (it) => it.phase === "ready" || it.phase === "reference"
    );

    const staleSourceReferences = candidates.filter(
      (item) =>
        item.phase === "reference" &&
        item.source_image_ref !== undefined &&
        !(item.source_image_ref.artifact_path in files)
    );
    const sendable = candidates.filter(
      (item) => !staleSourceReferences.includes(item)
    );

    const reservedIds = new Set(sendable.map((it) => it.localId));
    reservedIds.forEach((id) => reserved.current.add(id));
    const release = () =>
      reservedIds.forEach((id) => reserved.current.delete(id));

    if (staleSourceReferences.length > 0) {
      toast.warning(
        staleSourceReferences.length === 1
          ? `Source image "${attachmentName(
              staleSourceReferences[0]!
            )}" is no longer available`
          : `${staleSourceReferences.length} source images are no longer available`
      );
    }

    const attachments = sendable.map((it): ResolvedAttachment => {
      if (it.phase === "ready") {
        const meta = it.meta;
        const path =
          meta.artifact_path ?? meta.state_files_key ?? meta.filename;
        const ext = extOf(meta.filename);
        const detail =
          meta.kind === "image"
            ? undefined
            : LOG_UPLOAD_EXTS.includes(ext)
              ? `${ext.toUpperCase()} ${ext === "mat" ? "recording" : "file"}, ${meta.byte_size} bytes`
              : `${meta.markdown_chars} chars` +
                (meta.engine ? `, engine=${meta.engine}` : "");
        const imageUrl =
          meta.kind === "image" && meta.image
            ? `data:${meta.image.media_type};base64,${meta.image.data_b64}`
            : null;
        return serializeAttachment({
          path,
          filename: meta.filename,
          kind: meta.kind,
          detail,
          imageUrl,
        });
      }
      return serializeAttachment({
        path: it.path,
        filename: it.filename,
        kind: it.kind,
        detail: undefined,
        imageUrl: it.kind === "image" ? (it.thumb ?? null) : null,
        source_image_ref: it.source_image_ref,
      });
    });
    return {
      attachments,
      release,
      commit: () => {
        release();
        updateItems((items) =>
          items.filter((item) => !reservedIds.has(item.localId))
        );
      },
    };
  }, [files, updateItems]);

  const hasUploading = items.some((it) => it.phase === "uploading");

  return {
    items,
    addFiles,
    addReferences,
    remove,
    clear,
    prepareAttachments,
    hasUploading,
    accept: ACCEPT_ATTR,
  };
}
