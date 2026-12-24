"use client";

import React, { useState, useMemo, useCallback, useId } from "react";
import { ChevronDown, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ToolCall } from "@/app/types/types";
import { cn } from "@/lib/utils";
import { LoadExternalComponent } from "@langchain/langgraph-sdk/react-ui";
import { CodeAnalysisJob } from "@/app/components/CodeAnalysisJob";

import { parseToolEvidence } from "@/lib/tool-evidence";
import { ToolEvidenceCards } from "./ToolEvidenceCards";
import { parseLlmWikiPage } from "@/lib/llm-wiki-page";
import { LlmWikiPagePreview } from "./LlmWikiPagePreview";
import { parsePresentation } from "@/lib/ui-presentation";
import { StructuredToolResult } from "./StructuredToolResult";
import { RunStatus } from "./RunStatus";
import { codeAnalysisJobId } from "@/lib/code-analysis-timeline";
import { readableToolResult } from "@/lib/tool-result";
import { LOG_TOOL_LABELS } from "@/lib/log-tool-labels";
import { hasToolResultStatus } from "@/lib/tool-progress";
import { ToolDataView } from "./ToolDataView";
import { RawToolResult, ReadableToolResult } from "./ReadableToolResult";

interface ToolCallBoxProps {
  onUseEvidence?: (text: string) => void;
  toolCall: ToolCall;
  uiComponent?: any;
  stream?: any;
  graphId?: string;
  isLoading?: boolean;
  /** Conversation files, so saved source images render without a request. */
  files?: Record<string, unknown>;
  /** The conversation panel owns job cards when this tool is shown in chat. */
  showAnalysisJob?: boolean;
}

export const ToolCallBox = React.memo<ToolCallBoxProps>(
  ({
    toolCall,
    onUseEvidence,
    uiComponent,
    stream,
    graphId,
    isLoading,
    files,
    showAnalysisJob = true,
  }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const contentId = useId();
    const { name, args, result, status } = useMemo(() => {
      return {
        name: toolCall.name || "Unknown Tool",
        // Proposed arguments are not validated yet. An interrupted call keeps
        // them so the user can see what was in flight.
        args: toolCall.status === "pending" ? {} : toolCall.args || {},
        result: toolCall.result,
        status: toolCall.status,
      };
    }, [toolCall]);

    const logLabel = LOG_TOOL_LABELS.get(name);

    // Stable meta for the generative-UI artifact: a fresh object literal each
    // render would re-render LoadExternalComponent even when nothing changed.
    const meta = useMemo(
      () => ({ status, args, result: result ?? "No Result Yet" }),
      [status, args, result]
    );

    const toggleExpanded = useCallback(() => {
      setIsExpanded((prev) => !prev);
    }, []);

    const evidence = useMemo(
      () => (status === "completed" ? parseToolEvidence(name, result) : []),
      [name, result, status]
    );
    const wikiPage = useMemo(
      () => (status === "completed" ? parseLlmWikiPage(name, result) : null),
      [name, result, status]
    );
    const presentation = useMemo(
      () => (status === "completed" ? parsePresentation(name, result) : null),
      [name, result, status]
    );
    const readableResult = useMemo(
      () =>
        hasToolResultStatus(status) &&
        !evidence.length &&
        !presentation &&
        !wikiPage
          ? readableToolResult(name, result)
          : null,
      [name, result, status, evidence.length, presentation, wikiPage]
    );
    const hasExternalComponent = !!(uiComponent && stream && graphId);
    const hasContent =
      hasExternalComponent || result != null || Object.keys(args).length > 0;
    const analysisJobId = useMemo(
      () => codeAnalysisJobId(name, result, args),
      [name, result, args]
    );
    const imageUrls = toolCall.imageUrls;

    const resultView = (
      <>
        {evidence.length > 0 && (
          <ToolEvidenceCards
            key={toolCall.id}
            items={evidence}
            onUseEvidence={onUseEvidence}
            disabled={isLoading}
          />
        )}
        {wikiPage && (
          <LlmWikiPagePreview
            page={wikiPage}
            files={files}
          />
        )}
        {readableResult && (
          <div className="pt-3">
            <ReadableToolResult
              result={readableResult}
              compact={!!logLabel}
              files={files}
            />
          </div>
        )}
        {imageUrls?.map((url, index) => (
          <a
            key={url}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary mt-2 block w-fit text-sm underline"
          >
            Open image result
            {imageUrls.length > 1 ? ` ${index + 1}` : ""}
          </a>
        ))}
      </>
    );

    return (
      <div
        className={cn(
          "@container/tool w-full min-w-0 overflow-hidden rounded-xl border transition-colors duration-150 motion-reduce:transition-none",
          isExpanded && hasContent
            ? "border-border bg-card/80"
            : "hover:border-border/70 hover:bg-card/50 border-transparent"
        )}
      >
        <Button
          variant="ghost"
          size="sm"
          onClick={toggleExpanded}
          className={cn(
            "pointer-coarse:min-h-touch focus-visible:ring-ring grid h-auto min-h-10 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 rounded-lg border-none px-2.5 py-1.5 text-left whitespace-normal shadow-none outline-none hover:bg-transparent focus-visible:ring-2 focus-visible:outline-offset-[-2px] focus-visible:ring-inset disabled:cursor-default disabled:opacity-100 @[26rem]/tool:flex @[26rem]/tool:justify-between dark:hover:bg-transparent"
          )}
          aria-expanded={isExpanded}
          aria-label={logLabel ?? name}
          title={logLabel ? name : undefined}
          aria-describedby={`${contentId}-status`}
          aria-controls={isExpanded && hasContent ? contentId : undefined}
          disabled={!hasContent}
        >
          <span className="contents min-w-0 flex-1 items-center gap-2.5 @[26rem]/tool:flex">
            <span
              aria-hidden="true"
              className={cn(
                "row-span-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
                status === "error"
                  ? "bg-destructive/10 text-destructive"
                  : status === "running"
                    ? "bg-primary/12 text-(--color-primary)"
                    : "bg-muted text-muted-foreground"
              )}
            >
              <Wrench className="size-3.5" />
            </span>
            <span
              className={cn(
                "text-foreground min-w-0 text-sm font-medium wrap-anywhere",
                !logLabel && "font-mono"
              )}
            >
              {logLabel ?? name}
            </span>
          </span>
          <span className="col-start-2 row-start-2 flex">
            {analysisJobId ? (
              <Badge
                id={`${contentId}-status`}
                variant="outline"
              >
                Background job
              </Badge>
            ) : (
              <RunStatus
                id={`${contentId}-status`}
                status={status}
              />
            )}
          </span>
          {hasContent && (
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={cn(
                "text-muted-foreground disclosure-motion col-start-3 row-span-2 row-start-1 shrink-0",
                isExpanded && "rotate-180"
              )}
            />
          )}
        </Button>

        {analysisJobId && showAnalysisJob && (
          <div className="px-2.5 pt-1 pb-3">
            <CodeAnalysisJob
              key={analysisJobId}
              jobId={analysisJobId}
            />
          </div>
        )}

        {isExpanded && hasContent && (
          <div
            id={contentId}
            className="disclosure-reveal border-border/70 border-t px-2.5 pb-2.5 sm:px-3.5"
          >
            {presentation && (
              <div className="py-3">
                <StructuredToolResult
                  presentation={presentation}
                  onUseSuggestion={onUseEvidence}
                  disabled={isLoading}
                />
              </div>
            )}
            {hasExternalComponent ? (
              <div className="mt-4">
                <LoadExternalComponent
                  key={uiComponent.id}
                  stream={stream}
                  message={uiComponent}
                  namespace={graphId}
                  meta={meta}
                  fallback={resultView}
                />
              </div>
            ) : (
              resultView
            )}
            {Object.keys(args).length > 0 && (
              <div className="mt-3">
                <ToolDataView
                  value={args}
                  input
                />
              </div>
            )}
            {result != null && <RawToolResult result={result} />}
          </div>
        )}
      </div>
    );
  }
);

ToolCallBox.displayName = "ToolCallBox";
