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
