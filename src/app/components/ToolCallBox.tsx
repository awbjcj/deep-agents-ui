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
    const [expandedArgs, setExpandedArgs] = useState<Record<string, boolean>>(
      {}
    );

    const { name, args, result, status } = useMemo(() => {
      return {
        name: toolCall.name || "Unknown Tool",
        args: toolCall.args || {},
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

    const toggleArgExpanded = useCallback((argKey: string) => {
      setExpandedArgs((prev) => ({
        ...prev,
        [argKey]: !prev[argKey],
      }));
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
        (status === "completed" || status === "error") &&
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
          <ReadableToolResult
            result={readableResult}
            compact={!!logLabel}
            files={files}
          />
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
          "w-full overflow-hidden rounded-lg border transition-colors duration-150 motion-reduce:transition-none",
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
            "pointer-coarse:min-h-touch focus-visible:ring-ring flex h-auto min-h-9 w-full items-center justify-between gap-3 rounded-lg border-none px-2.5 py-1.5 text-left whitespace-normal shadow-none outline-none hover:bg-transparent focus-visible:ring-2 disabled:cursor-default disabled:opacity-100 dark:hover:bg-transparent"
          )}
          aria-expanded={isExpanded}
          aria-label={logLabel ?? name}
          title={logLabel ? name : undefined}
          aria-describedby={`${contentId}-status`}
          aria-controls={isExpanded && hasContent ? contentId : undefined}
          disabled={!hasContent}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              aria-hidden="true"
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
                status === "error"
                  ? "bg-destructive/10 text-destructive"
                  : status === "pending"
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
          </div>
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
          {hasContent && (
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={cn(
                "text-muted-foreground disclosure-motion shrink-0",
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
            className="disclosure-reveal border-border/70 border-t px-3.5 pb-4"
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
                {result != null && <RawToolResult result={result} />}
              </div>
            ) : (
              <>
                {resultView}
                {Object.keys(args).length > 0 && (
                  <div className="mt-4">
                    <h4 className="text-xxs text-muted-foreground mb-1.5 font-semibold tracking-wide uppercase">
                      Arguments
                    </h4>
                    <div className="space-y-2">
                      {Object.entries(args).map(([key, value], index) => {
                        const argPanelId = `${contentId}-arg-${index}`;
                        const argExpanded = !!expandedArgs[key];
                        return (
                          <div
                            key={key}
                            className="border-border overflow-hidden rounded-md border"
                          >
                            <button
                              type="button"
                              onClick={() => toggleArgExpanded(key)}
                              aria-expanded={argExpanded}
                              aria-controls={
                                argExpanded ? argPanelId : undefined
                              }
                              className="min-h-touch bg-muted/30 hover:bg-muted/50 focus-visible:ring-ring flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset motion-reduce:transition-none"
                            >
                              <span className="min-w-0 font-mono wrap-anywhere wrap-break-word">
                                {key}
                              </span>
                              <ChevronDown
                                aria-hidden="true"
                                size={13}
                                className={cn(
                                  "text-muted-foreground disclosure-motion shrink-0",
                                  argExpanded && "rotate-180"
                                )}
                              />
                            </button>
                            {argExpanded && (
                              <div
                                id={argPanelId}
                                className="border-border bg-muted/20 border-t p-2"
                              >
                                <pre
                                  aria-label={`${key} argument value`}
                                  className="text-foreground focus-visible:ring-ring m-0 max-h-80 overflow-auto overscroll-contain rounded-sm font-mono text-xs leading-6 wrap-anywhere wrap-break-word whitespace-pre-wrap focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                                  role="region"
                                  tabIndex={0}
                                >
                                  {typeof value === "string"
                                    ? value
                                    : JSON.stringify(value, null, 2)}
                                </pre>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {result != null && <RawToolResult result={result} />}
              </>
            )}
          </div>
        )}
      </div>
    );
  }
);

ToolCallBox.displayName = "ToolCallBox";
