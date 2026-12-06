"use client";

import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Download, Loader2, RotateCcw, Square, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  type AnalysisJobView,
  downloadAnalysisReport,
  releaseCodeWorkspace,
  reportFilename,
  shouldPoll,
} from "@/lib/code-analysis";
import {
  isWorkspaceReleased,
  markWorkspaceReleased,
  retryLicenseBlockedAnalysis,
  subscribeWorkspaceReleased,
} from "@/lib/code-analysis/job-store";
import { saveBlob } from "@/lib/file-downloads";

const noopUnsubscribe = () => {};

type Action = "cancel" | "refresh" | "download" | "release" | "retry";

export const CodeAnalysisJobActions = memo(function CodeAnalysisJobActions({
  job,
  cancel,
  refresh,
  allowRelease = true,
}: {
  job: AnalysisJobView | null;
  cancel: () => Promise<void>;
  refresh: () => Promise<void>;
  allowRelease?: boolean;
}) {
  const [acting, setActing] = useState<Action | null>(null);
  const [retried, setRetried] = useState(false);
  const renewal = useRef<"idle" | "opened" | "away">("idle");
  const [localReleased, setLocalReleased] = useState(false);
  const threadId = job?.thread_id ?? null;
  const subscribeReleased = useCallback(
    (onStoreChange: () => void) =>
      threadId
        ? subscribeWorkspaceReleased(threadId, onStoreChange)
        : noopUnsubscribe,
    [threadId]
  );
  const getReleasedSnapshot = useCallback(
    () => isWorkspaceReleased(threadId),
    [threadId]
  );
  const storeReleased = useSyncExternalStore(
    subscribeReleased,
    getReleasedSnapshot,
    () => false
  );
  const released = threadId ? storeReleased : localReleased;
  const act = useCallback(
    async (action: Action, operation: () => Promise<void>) => {
      setActing(action);
      try {
        await operation();
      } catch (caught) {
        toast.error(
          caught instanceof Error ? caught.message : "Action failed. Try again."
        );
      } finally {
        setActing(null);
      }
    },
    []
  );
  const jobId = job?.job_id;
  const canRetry =
    job?.status === "failed" &&
    job.error_code === "plastic_license_invalid" &&
    (job.operation === "prepare" || job.operation === "analyze") &&
    !job.payload?.workspace_handle;
  const retry = useCallback(() => {
    if (!jobId) return;
    renewal.current = "idle";
    void act("retry", async () => {
      await retryLicenseBlockedAnalysis(jobId);
      setRetried(true);
      toast.success("Analysis retry submitted");
    });
  }, [act, jobId]);
  useEffect(() => {
    if (!canRetry || retried) return;
    const leave = () => {
      if (renewal.current === "opened") renewal.current = "away";
    };
    const returnToChat = () => {
      if (!document.hidden && renewal.current === "away") retry();
    };
    const onVisibilityChange = () => {
      if (document.hidden) leave();
      else returnToChat();
    };
    window.addEventListener("blur", leave);
    window.addEventListener("focus", returnToChat);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", returnToChat);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [canRetry, retried, retry]);
  const download = async () => {
    if (!job?.report_id) return;
    saveBlob(
      await downloadAnalysisReport(job.report_id, job.thread_id),
      reportFilename(job.report_id)
    );
  };
  const stopping = job?.status === "cancel_requested";
  return (
    <div className="flex flex-wrap gap-2">
      {canRetry && !retried && (
        <>
          <Button
            asChild
            variant="outline"
            size="sm"
          >
            <a
              href="https://pep.aptiv.com/projectdb/public/?page=get-plastic-license"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                if (acting === null) renewal.current = "opened";
              }}
            >
              Renew Plastic SCM license
            </a>
          </Button>
          <Button
            size="sm"
            disabled={acting !== null}
            onClick={retry}
          >
            {acting === "retry" ? "Retrying…" : "Retry after renewal"}
          </Button>
        </>
      )}
      {job?.report_id && (
        <Button
          size="sm"
          disabled={acting !== null}
          onClick={() => void act("download", download)}
        >
          <Download
            data-icon="inline-start"
            aria-hidden="true"
          />
          {job.status === "succeeded"
            ? "Download report"
            : "Download partial report"}
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={acting !== null}
        onClick={() => void act("refresh", refresh)}
      >
        <RotateCcw
          data-icon="inline-start"
          aria-hidden="true"
          className={
            acting === "refresh" ? "motion-safe:animate-spin" : undefined
          }
        />
        Refresh
      </Button>
      {job && shouldPoll(job.status) && (
        <Button
          variant="outline"
          size="sm"
          disabled={acting !== null || stopping}
          onClick={() => void act("cancel", cancel)}
        >
          {stopping || acting === "cancel" ? (
            <Loader2
              data-icon="inline-start"
              aria-hidden="true"
              className="motion-safe:animate-spin"
            />
          ) : (
            <Square
              data-icon="inline-start"
              aria-hidden="true"
            />
          )}
          {stopping ? "Stopping…" : "Cancel"}
        </Button>
      )}
      {allowRelease && job && !shouldPoll(job.status) && (
        <Button
          variant="ghost"
          size="sm"
          disabled={acting !== null || released}
          onClick={() =>
            void act("release", async () => {
              await releaseCodeWorkspace(job.thread_id);
              if (job.thread_id) markWorkspaceReleased(job.thread_id);
              else setLocalReleased(true);
              toast.success("Workspace released");
            })
          }
        >
          <X
            data-icon="inline-start"
            aria-hidden="true"
          />
          {released ? "Workspace released" : "Release workspace"}
        </Button>
      )}
    </div>
  );
});
