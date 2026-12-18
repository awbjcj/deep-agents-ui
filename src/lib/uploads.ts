import { getDeploymentUrl } from "@/lib/config";
import { getAuthUser } from "@/lib/auth";
import type { SourceImageRef } from "@/lib/source-images";

export type UploadKind = "image" | "document";

export interface UploadImagePayload {
  media_type: string;
  data_b64: string;
}

export interface UploadResponse {
  file_id: string;
  filename: string;
  kind: UploadKind;
  content_type: string;
  byte_size: number;
  artifact_path: string | null;
  state_files_key: string | null;
  markdown_chars: number;
  engine: string | null;
  image: UploadImagePayload | null;
  warning: string | null;
}

/**
 * Lightweight descriptor attached to a human message's `additional_kwargs`
 * so the agent (and the UI) know which thread files the turn refers to.
 * `detail` is an optional human-readable hint such as "1200 chars, engine=docintel".
 */
export interface MessageAttachment {
  path: string;
  name: string;
  kind: UploadKind;
  detail?: string;
  source_image_ref?: SourceImageRef;
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

/** Return the image MIME type for a path, or null when it is not an image. */
export function imageMimeForPath(path: string): string | null {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_MIME_BY_EXT[ext] ?? null;
}

/**
 * Reverse of `imageMimeForPath`: the canonical extension for an image MIME
 * type, or null when the type is not one we render.
 */
export function imageExtForMime(mime: string): string | null {
  const normalized = mime.trim().toLowerCase();
  for (const [ext, value] of Object.entries(IMAGE_MIME_BY_EXT)) {
    // jpg is the canonical extension for image/jpeg; jpeg maps to the same
    // MIME, so take the first match and stop.
    if (value === normalized) return ext;
  }
  return null;
}

/**
 * Adapts an inline `data:` image (how attachments ride along on a message) to
 * the `{ path, content }` shape the file viewer reads, so an attached image
 * opens in the same viewer as a workspace file instead of needing a second
 * lightbox implementation. `path` carries a real extension because the viewer
 * infers the MIME from it; `content` is the bare base64 payload, matching how
 * thread image files are stored.
 *
 * Returns null for anything that is not a base64 `data:image/*` URL — remote
 * http(s) images have no base64 body to hand the viewer.
 */
export function inlineImageToFile(
  url: string,
  displayName: string
): { path: string; content: string } | null {
  const match = /^data:(image\/[a-z+]+);base64,([\s\S]+)$/i.exec(url.trim());
  if (!match) return null;
  const ext = imageExtForMime(match[1]!);
  if (!ext) return null;
  return { path: `${displayName}.${ext}`, content: match[2]! };
}

/** Classify a thread file path as an image or a document by extension. */
export function attachmentKindForPath(path: string): UploadKind {
  return imageMimeForPath(path) ? "image" : "document";
}

/** Friendly label for a file key: basename with the upload id prefix stripped. */
export function attachmentDisplayName(path: string): string {
  const base = path.split("/").pop() || path;
  const sep = base.indexOf("__");
  return sep >= 0 ? base.slice(sep + 2) : base;
}

/**
 * Normalize a `state.files` value to plain text. Thread files can be stored
 * either as a raw string or as a `FileData` dict (`{ content: string[] }`);
 * this collapses both shapes to a single string for previews and downloads.
 */
export function fileContentToText(rawContent: unknown): string {
  if (
    typeof rawContent === "object" &&
    rawContent !== null &&
    "content" in rawContent
  ) {
    const contentArray = (rawContent as { content: unknown }).content;
    if (Array.isArray(contentArray)) {
      return contentArray.join("\n");
    }
    return String(contentArray || "");
  }
  return String(rawContent || "");
}

export const UPLOAD_MAX_MB = 30;
export const UPLOAD_MAX_PER_SEND = 5;

export const SUPPORTED_DOC_EXTS = [
  "pdf",
  "docx",
  "pptx",
  "xlsx",
  "csv",
  "html",
  "htm",
  "txt",
  "md",
  "msg",
] as const;
export const SUPPORTED_IMAGE_EXTS = [
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
] as const;

// Preserve original bytes for the managed worker, outside document conversion.
export const LOG_UPLOAD_EXTS = ["mat", "asc", "blf", "dbc", "zip", "7z"];

export const ACCEPT_ATTR = [
  ...LOG_UPLOAD_EXTS.map((e) => `.${e}`),
  ...SUPPORTED_DOC_EXTS.map((e) => `.${e}`),
  ...SUPPORTED_IMAGE_EXTS.map((e) => `.${e}`),
].join(",");

function deploymentBase(): string {
  const url = getDeploymentUrl();
  if (!url) {
    throw new Error("Deployment URL is not configured");
  }
  return url.replace(/\/+$/, "");
}

function authHeaders(): Record<string, string> {
  const user = getAuthUser();
  if (!user?.access_token) return {};
  return { Authorization: `Bearer ${user.access_token}` };
}

export async function uploadFile(
  threadId: string,
  file: File,
  signal?: AbortSignal
): Promise<UploadResponse> {
  const form = new FormData();
  form.append("file", file);
  const resp = await fetch(
    `${deploymentBase()}/api/threads/${encodeURIComponent(threadId)}/uploads`,
    {
      method: "POST",
      body: form,
      headers: { ...authHeaders() },
      signal,
    }
  );
  if (!resp.ok) {
    const detail =
      (await resp
        .json()
        .then((d) => d?.detail)
        .catch(() => undefined)) ?? `Upload failed (${resp.status})`;
    throw new Error(detail);
  }
  return (await resp.json()) as UploadResponse;
}

export async function deleteUpload(
  threadId: string,
  stateFilesKey: string
): Promise<void> {
  const resp = await fetch(
    `${deploymentBase()}/api/threads/${encodeURIComponent(
      threadId
    )}/uploads/${encodeURIComponent(stateFilesKey)}`,
    { method: "DELETE", headers: authHeaders() }
  );
  if (!resp.ok) {
    const detail =
      (await resp
        .json()
        .then((d) => d?.detail)
        .catch(() => undefined)) ?? `Delete failed (${resp.status})`;
    throw new Error(detail);
  }
}
