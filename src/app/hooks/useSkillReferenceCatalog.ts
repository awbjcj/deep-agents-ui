"use client";

import { useCallback, useEffect, useState } from "react";
import { getAuthUser } from "@/lib/auth";
import {
  apiGetSkills,
  SKILL_CATALOG_CHANGED_EVENT,
  type SkillCatalogEntry,
} from "@/lib/skills";

const EMPTY_ENTRIES: SkillCatalogEntry[] = [];

/** Keep prompt matching scoped to the current account and refreshable by the picker. */
export function useSkillReferenceCatalog(accountId?: string) {
  const [retry, setRetry] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    accountId: string;
    entries: SkillCatalogEntry[];
    revision: number;
    error: string | null;
  } | null>(null);
  const refresh = useCallback(() => setRetry((value) => value + 1), []);
  useEffect(() => {
    window.addEventListener("focus", refresh);
    window.addEventListener(SKILL_CATALOG_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener(SKILL_CATALOG_CHANGED_EVENT, refresh);
    };
  }, [refresh]);
  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    const applicable = () =>
      !controller.signal.aborted && getAuthUser()?.user_id === accountId;
    const timeout = window.setTimeout(() => {
      if (applicable())
        setSnapshot({
          accountId,
          entries: [],
          revision: retry,
          error:
            "Skill matching timed out. Retry to check this prompt's skills.",
        });
      controller.abort();
    }, 8000);
    void apiGetSkills(controller.signal)
      .then((result) => {
        if (applicable())
          setSnapshot({
            accountId,
            entries: result.entries,
            revision: retry,
            error: null,
          });
      })
      .catch((failure: unknown) => {
        if (applicable())
          setSnapshot({
            accountId,
            entries: [],
            revision: retry,
            error:
              failure instanceof Error
                ? failure.message
                : "Could not load skills.",
          });
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [accountId, retry]);
  const current = snapshot?.accountId === accountId ? snapshot : null;
  // A refresh invalidates selectable options immediately, even before
  // the fetch effect starts. Retain references in the draft while it runs.
  const loading = !!accountId && current?.revision !== retry;
  return {
    entries: current?.entries ?? EMPTY_ENTRIES,
    loading,
    error: loading ? null : (current?.error ?? null),
    refresh,
  };
}
