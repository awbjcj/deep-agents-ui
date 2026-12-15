"use client";

import React, { useMemo, useCallback, useState } from "react";
import {
  Download,
  Edit,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Save,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { CopyFeedback } from "@/components/ui/copy-feedback";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useCopyFeedback } from "@/app/hooks/useCopyFeedback";
import { FileContentView } from "@/app/components/FileContentView";
import { ImagePreview } from "@/app/components/ImagePreview";
import { PdfView } from "@/app/components/PdfView";
import { SpreadsheetView } from "@/app/components/SpreadsheetView";
import type { FileItem } from "@/app/types/types";
import { cn } from "@/lib/utils";
import { attachmentDisplayName } from "@/lib/uploads";
import { fileBlob, saveBlob } from "@/lib/file-downloads";
import { safeSourcePageUrl, SOURCE_IMAGE_LABELS } from "@/lib/source-images";
import {
  contentByteSize,
  fileViewKind,
  PREVIEW_MAX_BYTES,
  resolvedImageMime,
} from "@/lib/file-kind";

interface FileViewDialogProps {
  file: FileItem | null;
  onSaveFile: (fileName: string, content: string) => Promise<void>;
  onClose: () => void;
  editDisabled: boolean;
}

export const FileViewDialog = React.memo(function FileViewDialog(
  props: FileViewDialogProps
) {
  return (
    <FileViewDialogSession
      key={props.file?.path ?? "new-file"}
      {...props}
    />
  );
});

function FileViewDialogSession({
  file,
  onSaveFile,
  onClose,
  editDisabled,
}: FileViewDialogProps) {
  const [isEditingMode, setIsEditingMode] = useState(file === null);
  const [fileName, setFileName] = useState(String(file?.path || ""));
  const [fileContent, setFileContent] = useState(String(file?.content || ""));

  const [isSaving, setIsSaving] = useState(false);
  // Read directly from the current graph snapshot; only edits need a draft.
  const displayedContent = isEditingMode
    ? fileContent
    : (file?.content ?? fileContent);

  const imageMime = useMemo<string | null>(
    () =>
      resolvedImageMime(
        file?.filename || fileName,
        file?.mimeType,
        file?.encoding
      ),
    [file?.filename, fileName, file?.mimeType, file?.encoding]
  );
  const isImage = imageMime !== null;
  const isBinary = file?.encoding === "base64";
  const kind = fileViewKind(fileName, file?.mimeType, file?.encoding);
  const isSpreadsheet = kind === "csv" || kind === "tsv" || kind === "xlsx";
  const isPdf = kind === "pdf";
  // Large spreadsheets and PDFs are not parsed in the tab; they download.
  const isTooLarge = useMemo(
    () =>
      (isSpreadsheet || isPdf) &&
      contentByteSize(displayedContent, file?.encoding) > PREVIEW_MAX_BYTES,
    [isSpreadsheet, isPdf, displayedContent, file?.encoding]
  );
  const showViewer =
    !isEditingMode &&
    file !== null &&
    Boolean(displayedContent) &&
    (isSpreadsheet || isPdf) &&
    !isTooLarge;
  const sourceImage = file?.sourceImage;
  const displayName =
    sourceImage?.filename ||
    file?.filename ||
    (file?.path ? attachmentDisplayName(file.path) : "New File");
  // The stored path carries the directory and storage key; show it whenever
  // the readable name above it hides part of it.
  const fullPath = file?.path && file.path !== displayName ? file.path : null;
  const sourcePageUrl = sourceImage
    ? safeSourcePageUrl(sourceImage.source_page_url)
    : null;
  // Files opened from chat carry their record's link for the header action.
  const sourceLink = file?.source
    ? { url: safeSourcePageUrl(file.source.url), label: file.source.label }
    : null;

  const { copied, copy: handleCopy } = useCopyFeedback(
    displayedContent,
    "Could not copy the file. Try downloading it instead."
  );

  const handleDownload = useCallback(() => {
    try {
      saveBlob(
        fileBlob(
          displayedContent,
          isBinary || isImage ? "base64" : "utf-8",
          file?.mimeType || imageMime || undefined
        ),
        displayName
      );
    } catch {
      toast.error("This file could not be decoded for download.");
    }
  }, [
    displayName,
    displayedContent,
    isImage,
    isBinary,
    imageMime,
    file?.mimeType,
  ]);

  const handleEdit = useCallback(() => {
    setFileContent(file?.content ?? "");
    setIsEditingMode(true);
  }, [file?.content]);

  const handleCancel = useCallback(() => {
    if (file === null) {
      onClose();
    } else {
      setFileName(String(file.path));
      setFileContent(String(file.content));
      setIsEditingMode(false);
    }
  }, [file, onClose]);

  const fileNameIsValid = useMemo(() => {
    return (
      file !== null ||
      (fileName.trim() !== "" &&
        !fileName.includes("/") &&
        !fileName.includes("\\") &&
        !fileName.includes(" "))
    );
  }, [file, fileName]);

  const handleSave = async () => {
    if (isSaving || editDisabled || !fileNameIsValid) return;
    setIsSaving(true);
    try {
      await onSaveFile(fileName, fileContent);
      setIsEditingMode(false);
    } catch (error) {
      toast.error(`Failed to save file: ${error}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={true}
      onOpenChange={(open) => {
        if (!open && !isSaving) onClose();
      }}
    >
      <DialogContent
        motion={!isImage && !(showViewer && (isPdf || isSpreadsheet))}
        className={cn(
          "flex h-[min(80dvh,760px)] max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-5xl min-w-0 flex-col p-4 sm:min-w-[60vw] sm:p-6",
          isSpreadsheet && showViewer && "max-w-none sm:max-w-none",
          (isImage || (isPdf && showViewer)) &&
            "h-[calc(100dvh-1.5rem)] max-w-none gap-3 sm:max-w-none"
        )}
      >
        <DialogTitle className="sr-only">{displayName}</DialogTitle>
        <DialogDescription className="sr-only">
          {file
            ? sourceImage || isImage
              ? `View or download ${displayName}.`
              : isBinary
                ? `Download ${displayName}.`
                : `View, copy, download, or edit ${file.path}.`
            : "Create a new file by entering a file name and content."}
        </DialogDescription>
        <div className="border-border mb-4 flex shrink-0 flex-col gap-3 border-b pb-4 min-[520px]:flex-row min-[520px]:items-center min-[520px]:justify-between min-[520px]:pr-10">
          <div className="flex min-w-0 items-center gap-2.5 pr-10 min-[520px]:pr-0">
            <span className="bg-primary/10 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-(--color-primary)">
              {isImage ? (
                <ImageIcon
                  className="h-4 w-4"
                  aria-hidden="true"
                />
              ) : (
                <FileText
                  className="h-4 w-4"
                  aria-hidden="true"
                />
              )}
            </span>
            {isEditingMode && file === null ? (
              <Input
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="Enter filename..."
                className="text-base font-medium"
                aria-invalid={!fileNameIsValid}
                aria-label="File name"
                disabled={isSaving}
              />
            ) : (
              <div className="min-w-0">
                <span
                  className="text-primary block text-base font-medium wrap-anywhere wrap-break-word"
                  data-testid="file-view-title"
                >
                  {displayName}
                </span>
                {fullPath && (
                  <span
                    className="text-muted-foreground mt-0.5 block font-mono text-xs break-all"
                    data-testid="file-view-path"
                  >
                    {fullPath}
                  </span>
                )}
                {sourceImage && (
                  <span className="text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="bg-primary/8 rounded-full px-1.5 py-0.5 font-semibold text-(--color-primary)">
                      {SOURCE_IMAGE_LABELS[sourceImage.source]} source image
                    </span>
                    <span className="bg-muted rounded-full px-1.5 py-0.5">
                      {sourceImage.embedded ? "Embedded" : "Attachment"}
                    </span>
                    {sourceImage.optimized_copy && (
                      <span className="bg-muted rounded-full px-1.5 py-0.5">
                        Optimized for model
                      </span>
                    )}
                    {sourcePageUrl && !sourceLink?.url && (
                      <a
                        href={sourcePageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:bg-muted hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1 rounded px-1 py-0.5 font-medium focus-visible:ring-2 focus-visible:outline-none"
                      >
                        Open source
                        <ExternalLink
                          aria-hidden="true"
                          className="h-2.5 w-2.5"
                        />
                      </a>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1 self-end min-[520px]:max-w-[60%] min-[520px]:self-auto">
            {!isEditingMode && (
              <>
                {!isImage && !isBinary && (
                  <Button
                    onClick={handleEdit}
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2"
                    disabled={editDisabled}
                  >
                    <Edit
                      size={16}
                      className="mr-1"
                      aria-hidden="true"
                    />
                    Edit
                  </Button>
                )}
                {!isImage && !isBinary && (
                  <Button
                    onClick={() => void handleCopy()}
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2"
                  >
                    <CopyFeedback copied={copied} />
                  </Button>
                )}
                {sourceLink?.url && (
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2"
                  >
                    <a
                      href={sourceLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink
                        size={16}
                        className="mr-1"
                        aria-hidden="true"
                      />
                      Open in {sourceLink.label}
                    </a>
                  </Button>
                )}
                <Button
                  onClick={handleDownload}
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2"
                >
                  <Download
                    size={16}
                    className="mr-1"
                    aria-hidden="true"
                  />
                  Download
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          {isEditingMode ? (
            <Textarea
              value={fileContent}
              onChange={(e) => setFileContent(e.target.value)}
              placeholder="Enter file content..."
              aria-label="File content"
              readOnly={isSaving}
              className="h-full min-h-0 resize-none font-mono text-sm"
            />
          ) : displayedContent && isImage && imageMime ? (
            <ImagePreview
              src={`data:${imageMime};base64,${displayedContent}`}
              alt={displayName}
            />
          ) : showViewer && file ? (
            <div className="h-full min-h-0">
              {isPdf ? (
                <PdfView
                  content={displayedContent}
                  title={displayName}
                />
              ) : (
                <SpreadsheetView
                  file={{ ...file, path: fileName, content: displayedContent }}
                />
              )}
            </div>
          ) : (
            <ScrollArea className="border-border/60 bg-muted/20 h-full rounded-xl border [&_[data-slot=scroll-area-viewport]>div]:block!">
              <div className="p-4">
                {displayedContent ? (
                  isTooLarge ? (
                    <p className="text-muted-foreground text-sm">
                      This file is larger than 10 MB, so it is not previewed.
                      Download it to open it.
                    </p>
                  ) : isBinary ? (
                    <p className="text-muted-foreground text-sm">
                      This file is ready to download. A text preview is not
                      available.
                    </p>
                  ) : (
                    <FileContentView
                      content={displayedContent}
                      path={fileName}
                    />
                  )
                ) : (
                  <div className="flex items-center justify-center p-12">
                    <p className="text-muted-foreground text-sm">
                      File is empty
                    </p>
                  </div>
                )}
              </div>
            </ScrollArea>
          )}
        </div>
        {isEditingMode && (
          <div className="border-border mt-4 flex justify-end gap-2 border-t pt-4">
            <Button
              onClick={handleCancel}
              variant="outline"
              size="sm"
              disabled={isSaving}
            >
              <X
                size={16}
                className="mr-1"
                aria-hidden="true"
              />
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              size="sm"
              disabled={isSaving || editDisabled || !fileNameIsValid}
            >
              {isSaving ? (
                <Loader2
                  size={16}
                  className="mr-1 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Save
                  size={16}
                  className="mr-1"
                  aria-hidden="true"
                />
              )}
              Save
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

FileViewDialog.displayName = "FileViewDialog";
