"use client";

import { useId } from "react";
import type { Message } from "@langchain/langgraph-sdk";
import {
  generatedResponseFiles,
  responsesDetails,
} from "@/lib/responses-details";
import { fileBlob, saveBlob } from "@/lib/file-downloads";
import { fileMetadata } from "@/lib/file-kind";
import { fileContentToText } from "@/lib/uploads";
import { toast } from "sonner";
import { CircleAlert, Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponseActivity } from "./ResponseActivity";
import { ResponseSources } from "./ResponseSources";

/** Show citations, hosted tool activity, refusals and incomplete response status. */
export function ResponseDetails({
  message,
  files = {},
}: {
  message: Message;
  files?: Record<string, unknown>;
}) {
  const sourceListId = useId();
  const { sources, refusals, activity, notice } = responsesDetails(message);
  const metadata = message.response_metadata as
    Record<string, unknown> | undefined;
  const generated = generatedResponseFiles(message);
  const errors = Array.isArray(metadata?.generated_file_errors)
    ? metadata.generated_file_errors
        .filter((item): item is string => typeof item === "string")
        .slice(0, 10)
    : [];
  if (
    !sources.length &&
    !refusals.length &&
    !activity.length &&
    !notice &&
    !generated.length &&
    !errors.length
  )
    return null;
  return (
    <div className="mt-4 flex min-w-0 flex-col gap-3 text-sm">
      {notice && (
        <div
          role="status"
          className="text-foreground border-warning bg-warning-primary flex items-start gap-2.5 rounded-xl border p-3"
        >
          <CircleAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-(--text-warning)"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold">
              {metadata?.status === "failed"
                ? "Response interrupted"
                : "Response incomplete"}
            </p>
            <p className="text-xs leading-relaxed">{notice}</p>
          </div>
        </div>
      )}
      {generated.length > 0 && (
        <section
          aria-label="Generated files"
          className="space-y-2"
        >
          <p className="text-muted-foreground text-xs font-medium">
            Generated files{" "}
            <span className="ml-1 tabular-nums">{generated.length}</span>
          </p>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {generated.map((item, index) => {
              const available =
                files[item.path] !== undefined && files[item.path] !== null;
              return (
                <Button
                  key={item.path}
                  type="button"
                  disabled={!available}
                  aria-label={`Download ${item.filename}`}
                  aria-describedby={`${sourceListId}-file-${index}`}
                  variant="outline"
                  className="h-auto min-h-16 max-w-full min-w-0 justify-start gap-3 rounded-xl p-3 text-left whitespace-normal disabled:opacity-70"
                  onClick={() => {
                    try {
                      const value = files[item.path];
                      const meta = fileMetadata(value, item.path);
                      saveBlob(
                        fileBlob(
                          fileContentToText(value),
                          meta.encoding,
                          meta.mimeType
                        ),
                        item.filename
                      );
                    } catch {
                      toast.error(
                        "The generated file could not be downloaded."
                      );
                    }
                  }}
                >
                  <FileText
                    className="text-muted-foreground h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium break-all">
                      {item.filename}
                    </span>
                    <span
                      id={`${sourceListId}-file-${index}`}
                      className="text-muted-foreground mt-1 block text-xs font-normal"
                    >
                      {available
                        ? "Ready to download"
                        : "File unavailable in this conversation"}
                    </span>
                  </span>
                  <Download
                    className="text-muted-foreground h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                </Button>
              );
            })}
          </div>
        </section>
      )}
      {errors.map((error, index) => (
        <p
          key={index}
          role="status"
          className="border-border bg-muted/20 text-muted-foreground rounded-lg border px-3 py-2 text-xs leading-relaxed"
        >
          {error}
        </p>
      ))}
      {refusals.map((refusal, index) => (
        <p
          key={index}
          className="text-foreground whitespace-pre-wrap"
        >
          {refusal}
        </p>
      ))}
      <ResponseActivity activity={activity} />
      <ResponseSources sources={sources} />
    </div>
  );
}
