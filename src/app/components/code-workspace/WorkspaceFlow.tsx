"use client";

import { memo, useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  FolderGit2,
  FolderMinus,
  KeyRound,
  Loader2,
  Play,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PanelTabs } from "@/components/ui/panel-tabs";
import { useRepositoryWorkspace } from "@/app/hooks/useRepositoryWorkspace";
import { isActiveJobStatus } from "@/lib/code-analysis";
import { canRetryPlasticLicense } from "@/lib/code-analysis/status";
import type { ResolvedTarget } from "@/lib/code-workspace";
import { PreparedDependencies } from "./PreparedDependencies";
import { WorkspaceDialog } from "./WorkspaceDialog";
import { WorkspaceFooter } from "./WorkspaceFooter";
import { WorkspaceStatus } from "./WorkspaceStatus";
import { WorkspaceSources } from "./WorkspaceSources";
import { SelectedRevisions } from "./SelectedRevisions";
import { WorkspaceAnalysisForm } from "./WorkspaceAnalysisForm";
import type { AnalysisFormDraft, SourceDraft, WorkspaceTab } from "./types";

/** Keep drafts outside the dialog portal so closing it never discards input. */
export const WorkspaceFlow = memo(function WorkspaceFlow({
  threadId,
  accountId,
  open,
  chatBusy,
  analysisRunning,
  onJobSubmitted,
  onReleaseAvailabilityChange,
}: {
  threadId: string;
  accountId: string;
  open: boolean;
  chatBusy: boolean;
  analysisRunning: boolean;
  onJobSubmitted: () => void;
  onReleaseAvailabilityChange?: (threadId: string, available: boolean) => void;
}) {
  const state = useRepositoryWorkspace(
    threadId,
    accountId,
    open,
    onJobSubmitted
  );
  const canRelease = Boolean(state.prepareJob);
  useEffect(() => {
    onReleaseAvailabilityChange?.(threadId, canRelease);
    return () => onReleaseAvailabilityChange?.(threadId, false);
  }, [canRelease, onReleaseAvailabilityChange, threadId]);

  const id = useId();
  const content = useRef<HTMLDivElement>(null);
  const releaseButton = useRef<HTMLButtonElement>(null);
  const [confirmRelease, setConfirmRelease] = useState(false);
  useEffect(() => {
    if (!open) setConfirmRelease(false);
  }, [open]);
  const [tab, setTab] = useState<WorkspaceTab>("repositories");
  const [sourceDraft, setSourceDraft] = useState<SourceDraft>({
    serverId: "",
    repository: "",
    selector: "",
    resource: "branches",
  });
  const sourceServer =
    state.servers.find(({ id }) => id === sourceDraft.serverId) ??
    state.servers[0];
  const showPlasticLicenseReminder =
    state.targets.some(({ target }) => target.provider === "plastic") ||
    (tab === "repositories" &&
      !state.serverLoading &&
      !state.serverError &&
      sourceServer?.provider === "plastic");
  const [analysisDraft, setAnalysisDraft] = useState<AnalysisFormDraft>({
    question: "",
    engine: "",
    pairs: [],
    checklist: "",
  });
  const locked =
    Boolean(state.busy) || state.running || chatBusy || analysisRunning;
  const formId = `${id}-analysis-form`;
  const selectedEngine = state.catalog?.engines.find(
    ({ id }) => id === (analysisDraft.engine || state.catalog?.default_engine)
  );
  const statusJob =
    state.analysisJob ?? (state.workspaceReady ? null : state.prepareJob);
  const status = state.analysisJob ? state.analysisStatus : state.prepareStatus;
  const restoration = state.restoration;
  const restoringAnalysis = restoration?.operation === "analyze";
  const restorationError = restoration?.status.error;
  const selectTab = (next: WorkspaceTab, focus = false) => {
    setTab(next);
    content.current?.scrollTo({ top: 0 });
    if (focus)
      requestAnimationFrame(() =>
        document.getElementById(`${id}-tab-${next}`)?.focus()
      );
  };
  const remove = (handle: string) => {
    state.removeTarget(handle);
    setAnalysisDraft((previous) => ({
      ...previous,
      pairs: previous.pairs.filter(
        ({ base, target }) => base !== handle && target !== handle
      ),
    }));
  };
  const dependencies = (item: ResolvedTarget) => {
    selectTab("repositories");
    void state.browseSource({
      server_id: item.target.ref.server_id,
      resource: "externals",
      ref: item.target.ref,
      filters: { revision: item.target.revision },
    });
  };
  if (!open) return null;
  let summary = state.targets.length
    ? `${state.targets.length} pinned ${
        state.targets.length === 1 ? "revision" : "revisions"
      } · checkout required`
    : "Add a code version to prepare your workspace.";
  if (state.workspaceReady)
    summary = `Ready to analyze · ${state.targets.length} pinned revisions`;
  if (state.running) summary = "Work continues when you return to chat.";
  if (state.analysisExpired)
    summary =
      "Your saved copy expired. Select Prepare workspace to load those versions again.";
  if (analysisRunning && !state.running)
    summary = "A code analysis job is running in this conversation.";
  if (chatBusy)
    summary =
      "Wait for the agent to finish this reply before changing the code selection.";
  return (
    <WorkspaceDialog>
      <div className="border-border bg-card @container/panel flex min-w-0 shrink-0 items-center justify-between border-b pr-2">
        <PanelTabs
          tabs={[
            { id: "repositories", label: "Repositories", icon: FolderGit2 },
            { id: "analysis", label: "Analysis", icon: Play },
          ]}
          value={tab}
          onValueChange={selectTab}
          idPrefix={id}
          label="Repository workspace sections"
          activation="manual"
          className="grid max-w-sm flex-1 grid-cols-2 px-2 [&>button]:min-w-0 [&>button]:flex-col [&>button]:px-1 @[360px]/panel:[&>button]:flex-row [&>button_[data-slot=panel-tab-label]]:wrap-anywhere [&>button_[data-slot=panel-tab-label]]:whitespace-normal"
        />
        {state.prepareJob && (
          <Button
            ref={releaseButton}
            type="button"
            variant="ghost"
            size="icon"
            className="size-touch text-muted-foreground shrink-0"
            aria-label="Release conversation checkout"
            title="Release conversation checkout"
            disabled={locked}
            onClick={() => setConfirmRelease(true)}
          >
            <FolderMinus aria-hidden="true" />
          </Button>
        )}
      </div>
      <div
        ref={content}
        role="tabpanel"
        id={`${id}-panel-${tab}`}
        aria-labelledby={`${id}-tab-${tab}`}
        tabIndex={0}
        className="focus-visible:ring-ring min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        {restoration && (
          <div className="border-border bg-muted/30 space-y-2 border-b px-4 py-3 text-sm sm:px-6">
            <p role="status">
              {restorationError
                ? `${restorationError}${restoration.status.retrying ? " Retrying…" : ""}`
                : restoringAnalysis
                  ? "Restoring this conversation’s analysis…"
                  : "Restoring this conversation’s checkout…"}
            </p>
            {restorationError && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-touch"
                  onClick={() => void restoration.status.refresh()}
                >
                  Refresh status
                </Button>
                {!restoration.status.retrying && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-touch"
                    onClick={state.forgetUnavailable}
                  >
                    {restoringAnalysis
                      ? "Dismiss unavailable analysis"
                      : "Start a new selection"}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
        <span
          role="status"
          className="sr-only"
        >
          {showPlasticLicenseReminder && "Plastic SCM license required"}
        </span>
        <div className="space-y-2 px-4 pt-4 empty:hidden sm:px-6">
          {showPlasticLicenseReminder && <PlasticLicenseNotice />}
          {state.workspaceReady && state.prepareJob && (
            <PreparedDependencies
              job={state.prepareJob}
              repositories={state.targets.map(
                ({ target }) => target.ref.repository
              )}
            />
          )}
        </div>
        {tab === "repositories" ? (
          <WorkspaceSources
            state={state}
            server={sourceServer}
            locked={locked}
            draft={sourceDraft}
            onDraftChange={setSourceDraft}
            onRemove={remove}
            onDependencies={dependencies}
          />
        ) : (
          <div className="grid min-w-0 grid-cols-1 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="border-border min-w-0 space-y-4 border-b p-4 sm:p-6 md:border-r md:border-b-0">
              {!state.workspaceReady && (
                <p
                  role="status"
                  className="border-border bg-muted/30 text-muted-foreground rounded-lg border p-3 text-sm"
                >
                  Open Repositories and prepare the code before you run an
                  analysis. Your question stays here while you choose versions.
                </p>
              )}
              <WorkspaceAnalysisForm
                id={formId}
                targets={state.targets}
                catalog={state.catalog}
                catalogError={state.catalogError}
                onRetryCatalog={state.retryCatalog}
                disabled={locked || !state.workspaceReady}
                draft={analysisDraft}
                onDraftChange={setAnalysisDraft}
                onAnalyze={state.analyze}
              />
            </div>
            <div className="bg-muted/20 min-w-0 p-4 sm:p-6">
              <SelectedRevisions
                targets={state.targets}
                servers={state.servers}
              />
            </div>
          </div>
        )}
      </div>
      {statusJob && (
        <WorkspaceStatus
          key={statusJob.job_id}
          job={statusJob}
          error={status.error}
          retrying={status.retrying}
          refresh={status.refresh}
          cancel={status.cancel}
          retryLicense={
            canRetryPlasticLicense(statusJob)
              ? () => state.retry(statusJob.job_id)
              : undefined
          }
          retryDisabled={locked}
        />
      )}
      <WorkspaceFooter
        summary={summary}
        error={
          state.error && !["browse", "resolve"].includes(state.error.operation)
            ? state.error.message
            : null
        }
        notice={state.notice}
        onRelease={canRelease ? state.release : undefined}
        releaseDisabled={locked}
        confirmRelease={confirmRelease}
        onCancelRelease={() => {
          setConfirmRelease(false);
          requestAnimationFrame(() =>
            (
              releaseButton.current ??
              document.getElementById(`${id}-tab-${tab}`)
            )?.focus()
          );
        }}
      >
        {tab === "analysis" ? (
          state.workspaceReady ? (
            <Button
              type="submit"
              form={formId}
              className="min-h-touch"
              disabled={
                locked ||
                !analysisDraft.question.trim() ||
                (state.catalog !== null && !selectedEngine?.ready)
              }
            >
              <Play aria-hidden="true" />
              {state.busy === "analyze" ? "Starting analysis…" : "Run analysis"}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="min-h-touch"
              onClick={() => selectTab("repositories", true)}
            >
              Back to repositories
            </Button>
          )
        ) : state.workspaceReady ? (
          <Button
            type="button"
            className="min-h-touch"
            aria-label="Continue to analysis"
            onClick={() => selectTab("analysis", true)}
          >
            Continue <ArrowRight aria-hidden="true" />
          </Button>
        ) : (
          <Button
            type="button"
            className="min-h-touch"
            disabled={locked || !state.targets.length}
            onClick={() => void state.prepare()}
          >
            {state.busy === "prepare" ? (
              <Loader2
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <FolderGit2 aria-hidden="true" />
            )}
            {state.busy === "prepare"
              ? "Starting checkout…"
              : state.prepareJob && isActiveJobStatus(state.prepareJob.status)
                ? "Preparing code…"
                : state.targets.length
                  ? `Prepare ${state.targets.length} ${
                      state.targets.length === 1 ? "revision" : "revisions"
                    }`
                  : "Prepare workspace"}
          </Button>
        )}
      </WorkspaceFooter>
    </WorkspaceDialog>
  );
});

function PlasticLicenseNotice() {
  return (
    <Alert
      role="note"
      className="border-warning bg-warning-primary p-3 [&>svg]:top-3.5 [&>svg]:left-3"
    >
      <KeyRound aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <AlertTitle className="text-sm leading-snug">
            Plastic SCM license required
          </AlertTitle>
          <AlertDescription className="text-xs">
            Licenses expire 12 hours after renewal.
          </AlertDescription>
        </div>
        <Button
          asChild
          variant="link"
          size="sm"
          className="min-h-touch text-foreground h-auto max-w-full px-0 text-left whitespace-normal underline has-[>svg]:px-0"
        >
          <a
            href="https://pep.aptiv.com/projectdb/public/?page=get-plastic-license"
            target="_blank"
            rel="noopener noreferrer"
          >
            Renew license in PEP
            <ArrowUpRight aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </Button>
      </div>
    </Alert>
  );
}
