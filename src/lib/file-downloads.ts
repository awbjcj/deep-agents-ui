import type { SourceImageRecord } from "./source-images";
import { imageMimeForPath } from "./uploads";

/** Older uploads store bare base64. Explicit FileData always wins. */
export function fileMetadata(
  value: unknown,
  path = "",
  sourceImage?: SourceImageRecord
) {
  const data =
    value && typeof value === "object"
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
      ((sourceImage || uploadMime) && data.encoding === undefined)
        ? ("base64" as const)
        : ("utf-8" as const),
    mimeType:
      typeof data.mime_type === "string"
        ? data.mime_type
        : (sourceImage?.mime_type ?? uploadMime),
    filename: typeof data.filename === "string" ? data.filename : undefined,
  };
}

export function fileBlob(
  content: string,
  encoding: string,
  mimeType?: string
): Blob {
  if (encoding === "base64") {
    const bytes = Uint8Array.from(atob(content), (character) =>
      character.charCodeAt(0)
    );
    return new Blob([bytes], { type: mimeType || "application/octet-stream" });
  }
  return new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.split(/[\\/]/).pop() || "download";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
