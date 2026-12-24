import { imageMimeForPath } from "@/lib/uploads";
import type { SourceImageRecord } from "./source-images";

/** Older uploads store bare base64. Explicit FileData always wins. */
export function fileMetadata(
  value: unknown,
  path = "",
  sourceImage?: SourceImageRecord
) {
  const hasValue = value !== undefined && value !== null;
  const data =
    hasValue && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  // Outside the upload directory a string may be a user-created text file
  // with any extension. Only saved image records override that default.
  const uploadMime =
    typeof value === "string" && /(?:^|\/)uploads\/[^/]+$/.test(path)
      ? (imageMimeForPath(path) ?? undefined)
      : undefined;
  return {
    encoding:
      data.encoding === "base64" ||
      (hasValue && (sourceImage || uploadMime) && data.encoding === undefined)
        ? ("base64" as const)
        : ("utf-8" as const),
    mimeType:
      typeof data.mime_type === "string"
        ? data.mime_type
        : (sourceImage?.mime_type ?? uploadMime),
    filename: typeof data.filename === "string" ? data.filename : undefined,
  };
}

/**
 * Decide how a conversation file is previewed. The MIME type recorded with
 * the file wins over its extension because agent-saved originals keep a
 * storage-key prefix and are not always named after their real format.
 */
export type FileViewKind =
  | "image"
  | "csv"
  | "tsv"
  | "xlsx"
  | "pdf"
  | "markdown"
  | "json"
  | "text"
  | "binary";

/** Larger files are offered as a download instead of being parsed in the tab. */
export const PREVIEW_MAX_BYTES = 10_000_000;

// SVG is deliberately absent: it can carry script, so it is never previewed.
const IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

const KIND_BY_MIME: Record<string, FileViewKind> = {
  "text/csv": "csv",
  "application/csv": "csv",
  "text/tab-separated-values": "tsv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xlsx",
  "application/vnd.ms-excel.sheet.macroenabled.12": "xlsx",
  "application/pdf": "pdf",
  "text/markdown": "markdown",
  "text/x-markdown": "markdown",
  "application/json": "json",
};

const KIND_BY_EXTENSION: Record<string, FileViewKind> = {
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  csv: "csv",
  tsv: "tsv",
  xlsx: "xlsx",
  xls: "xlsx",
  xlsm: "xlsx",
  pdf: "pdf",
  md: "markdown",
  markdown: "markdown",
  json: "json",
};

export function fileViewKind(
  path: string,
  mimeType?: string,
  encoding?: string
): FileViewKind {
  const allowImage = encoding !== "utf-8";
  const mime = (mimeType || "").split(";")[0]!.trim().toLowerCase();
  if (mime) {
    if (allowImage && IMAGE_MIMES.has(mime)) return "image";
    if (Object.hasOwn(KIND_BY_MIME, mime)) return KIND_BY_MIME[mime];
  }
  const base = path.split("/").pop() || "";
  const dot = base.lastIndexOf(".");
  const extension = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
  if (Object.hasOwn(KIND_BY_EXTENSION, extension)) {
    const kind = KIND_BY_EXTENSION[extension];
    if (kind !== "image" || allowImage) return kind;
  }
  return encoding === "base64" ? "binary" : "text";
}

/**
 * Return a safe raster image MIME type for previewing base64-encoded image
 * data, preferring an explicit MIME type and falling back to the extension
 * when the MIME type is missing or generic `application/octet-stream`.
 */
export function resolvedImageMime(
  path: string,
  mimeType?: string,
  encoding?: string
): string | null {
  if (encoding !== "base64") return null;
  const mime = (mimeType || "").split(";")[0]!.trim().toLowerCase();
  if (IMAGE_MIMES.has(mime)) return mime;
  if (mime && mime !== "application/octet-stream") return null;
  return imageMimeForPath(path);
}

/** Inspect stored file metadata, image MIME, and preview kind in one pass. */
export function inspectFile(
  path: string,
  value: unknown,
  source?: SourceImageRecord
) {
  const metadata = fileMetadata(value, path, source);
  const effectivePath = metadata.filename || path;
  const imageMime = resolvedImageMime(
    effectivePath,
    metadata.mimeType,
    metadata.encoding
  );
  const hasValue = value !== undefined && value !== null;
  const kind = fileViewKind(
    path,
    metadata.mimeType,
    hasValue ? metadata.encoding : undefined
  );
  return { ...metadata, imageMime, kind };
}

/** Decoded size of stored file content, without decoding it. */
export function contentByteSize(content: string, encoding?: string): number {
  if (encoding === "base64") {
    const compact = content.replace(/\s/g, "");
    const padding = compact.endsWith("==") ? 2 : compact.endsWith("=") ? 1 : 0;
    return Math.max(0, Math.floor((compact.length * 3) / 4) - padding);
  }
  return new TextEncoder().encode(content).length;
}
