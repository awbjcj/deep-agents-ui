import { useEffect, useRef } from "react";
import useSWRInfinite from "swr/infinite";
import type { Thread, Client } from "@langchain/langgraph-sdk";
import { useClient } from "@/providers/ClientProvider";
import { getConfig } from "@/lib/config";
import { extractStringFromMessageContent } from "@/app/utils/utils";

export interface ThreadItem {
  id: string;
  updatedAt: Date;
  status: Thread["status"];
  title: string;
  description: string;
  /** True once the server or the user has named the thread. */
  titled: boolean;
  assistantId?: string;
}

const DEFAULT_PAGE_SIZE = 20;

const FALLBACK_TITLE_CHARS = 100;
const RESPONSE_PREVIEW_CHARS = 100;
// The server names a conversation in the background after its first run
// finishes (at most ~10 s), so recently finished untitled threads are
// re-fetched a few times to pick the title up without a manual refresh.
const TITLE_RECHECK_MS = 4000;
const TITLE_RECHECK_LIMIT = 3;
const TITLE_RECHECK_WINDOW_MS = 2 * 60 * 1000;

type TitleRecheck = { updatedAt: number; attempts: number };
type PreviewMessage = { type?: unknown; content?: unknown };

function getThreadMessages(thread: Thread): PreviewMessage[] | undefined {
  if (
    thread.values &&
    "messages" in thread.values &&
    Array.isArray(thread.values.messages)
  ) {
    return thread.values.messages;
  }
  if (Array.isArray(thread.extracted?.messages)) {
    return thread.extracted.messages;
  }
}

function titleRecheckCount(
  thread: ThreadItem,
  rechecks: ReadonlyMap<string, TitleRecheck>
): number {
  const checked = rechecks.get(thread.id);
  return checked?.updatedAt === thread.updatedAt.getTime()
    ? checked.attempts
    : 0;
}

export function deriveMeta(thread: Thread): {
  title: string;
  description: string;
  titled: boolean;
} {
  let title = "Untitled Thread";
  let description = "";

  try {
    const preview = thread.extracted;
    const messages = getThreadMessages(thread) ?? [
      { type: preview?.firstType, content: preview?.firstContent },
      { type: preview?.secondType, content: preview?.secondContent },
    ];
    const firstHuman = messages.find((m) => m?.type === "human");
    if (firstHuman?.content) {
      const content = extractStringFromMessageContent(firstHuman);
      const normalized = content.replace(/\s+/g, " ").trim();
      if (normalized.length <= FALLBACK_TITLE_CHARS) {
        title = normalized || title;
      } else {
        const prefix = normalized.slice(0, FALLBACK_TITLE_CHARS);
        const cut = prefix.lastIndexOf(" ");
        title =
          normalized[FALLBACK_TITLE_CHARS] === " " || cut <= 0
            ? prefix
            : prefix.slice(0, cut);
      }
    }
    for (const message of messages) {
      if (message?.type !== "ai") continue;
      const text = extractStringFromMessageContent(message).trim();
      if (!text) continue;
      description = text.slice(0, RESPONSE_PREVIEW_CHARS);
      break;
    }
  } catch {
    title = `Thread ${thread.thread_id.slice(0, 8)}`;
  }

  const namedTitle = [thread.metadata?.custom_name, thread.metadata?.title]
    .find(
      (name): name is string => typeof name === "string" && Boolean(name.trim())
    )
    ?.trim();
  return {
    title: namedTitle || title,
    description,
    titled: Boolean(namedTitle),
  };
}

/** Fetch sidebar fields and batch-load messages when a projection misses the reply. */
export async function searchThreadSummaries(
  client: Client,
  query: NonNullable<Parameters<Client["threads"]["search"]>[0]>
): Promise<Thread[]> {
  const rows = await client.threads.search({
    ...query,
    select: ["thread_id", "metadata", "updated_at", "status"],
    extract: {
      firstType: "values.messages[0].type",
      firstContent: "values.messages[0].content",
      secondType: "values.messages[1].type",
      secondContent: "values.messages[1].content",
    },
  });
  const needsMessages = rows.filter((row) => {
    if (getThreadMessages(row)) return false;
    const { extracted } = row;
    // A single-human draft has no second message yet; fetching full history is wasted.
    if (extracted?.firstType === "human" && extracted?.secondType == null) {
      return false;
    }
    return (
      extracted?.firstType !== "human" ||
      extracted?.secondType !== "ai" ||
      !extractStringFromMessageContent({
        content: extracted.secondContent,
      }).trim()
    );
  });
  if (!needsMessages.length) return rows;
  // Prefer extracting only values.messages when the server supports extract so
  // large values.files / base64 source_image_attachments are not transferred.
  const supportsExtract = rows.some((row) => row.extracted != null);
  let detailRows: Thread[];
  try {
    detailRows = await client.threads.search({
      metadata: query.metadata,
      ids: needsMessages.map((row) => row.thread_id),
      limit: needsMessages.length,
      ...(supportsExtract
        ? {
            select: ["thread_id"],
            extract: { messages: "values.messages" },
          }
        : { select: ["thread_id", "values"] }),
    });
  } catch {
    // Keep valid metadata and titles when secondary preview enrichment fails.
    return rows;
  }
  const detailsById = new Map(detailRows.map((row) => [row.thread_id, row]));
  return rows.map((row) => {
    const detail = detailsById.get(row.thread_id);
    if (!detail) return row;
    return {
      ...row,
      values: detail.values ?? row.values,
      extracted: detail.extracted
        ? { ...row.extracted, ...detail.extracted }
        : row.extracted,
    };
  });
}

/** Return recently finished, untitled threads whose title may still arrive. */
export function threadsAwaitingTitle(
  threads: ThreadItem[],
  rechecks: ReadonlyMap<string, TitleRecheck>,
  now = Date.now()
): ThreadItem[] {
  return threads.filter(
    (thread) =>
      !thread.titled &&
      thread.status === "idle" &&
      now - thread.updatedAt.getTime() < TITLE_RECHECK_WINDOW_MS &&
      titleRecheckCount(thread, rechecks) < TITLE_RECHECK_LIMIT
  );
}

/** Recheck titles even when an equal SWR response does not rerun the effect. */
export function scheduleTitleRechecks(
  firstPage: ThreadItem[],
  rechecks: Map<string, TitleRecheck>,
  revalidate: () => Promise<ThreadItem[][] | undefined>
): () => void {
  let page = firstPage;
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function schedule() {
    if (cancelled || threadsAwaitingTitle(page, rechecks).length === 0) return;
    timer = setTimeout(async () => {
      const waiting = threadsAwaitingTitle(page, rechecks);
      if (cancelled || waiting.length === 0) return;
      for (const thread of waiting) {
        rechecks.set(thread.id, {
          updatedAt: thread.updatedAt.getTime(),
          attempts: titleRecheckCount(thread, rechecks) + 1,
        });
      }
      try {
        const updated = await revalidate();
        if (updated?.[0]) page = updated[0];
      } catch {
        // A transient failure still consumes an attempt, but not the remainder.
      }
      schedule();
    }, TITLE_RECHECK_MS);
  }

  schedule();
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

export function useThreads(props: {
  status?: Thread["status"];
  limit?: number;
  userId?: string;
}) {
  const pageSize = props.limit || DEFAULT_PAGE_SIZE;
  // Reuse the singleton Client from ClientProvider so future header changes
  // (auth bearer, etc.) only need to be made in one place.
  const client: Client = useClient();

  const threads = useSWRInfinite(
    (pageIndex: number, previousPageData: ThreadItem[] | null) => {
      const config = getConfig();
      if (!config) return null;
      if (previousPageData && previousPageData.length === 0) return null;

      return {
        kind: "threads" as const,
        pageIndex,
        pageSize,
        assistantId: config.assistantId,
        status: props?.status,
        userId: props?.userId,
      };
    },
    async ({
      assistantId,
      status,
      pageIndex,
      pageSize,
      userId,
    }: {
      kind: "threads";
      pageIndex: number;
      pageSize: number;
      assistantId: string;
      status?: Thread["status"];
      userId?: string;
    }) => {
      const metadata: Record<string, string> = {};
      if (userId) metadata.user_id = userId;

      const threads = await searchThreadSummaries(client, {
        limit: pageSize,
        offset: pageIndex * pageSize,
        sortBy: "updated_at" as const,
        sortOrder: "desc" as const,
        status,
        ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
      });

      return threads.map((thread): ThreadItem => {
        const meta = deriveMeta(thread);
        return {
          id: thread.thread_id,
          updatedAt: new Date(thread.updated_at),
          status: thread.status,
          title: meta.title,
          description: meta.description,
          titled: meta.titled,
          assistantId,
        };
      });
    },
    {
      // Revalidate only the first page on focus: the user almost never wants
      // pages 2+ refreshed automatically (they scrolled back in time to read
      // them) and re-fetching them wastes a lot of bandwidth.
      revalidateFirstPage: true,
      revalidateAll: false,
      revalidateOnFocus: true,
    }
  );

  const { data, mutate } = threads;
  const titleRechecks = useRef(new Map<string, TitleRecheck>());
  useEffect(
    () =>
      scheduleTitleRechecks(data?.[0] ?? [], titleRechecks.current, () =>
        // populateCache: false keeps loaded pages visible during the refetch.
        // SWR checks `revalidate` once with the aggregate (string) key and
        // then once per page key; only page one is fetched again.
        mutate(undefined, {
          populateCache: false,
          revalidate: (_page, key) =>
            typeof key === "string" ||
            (key !== null &&
              typeof key === "object" &&
              "pageIndex" in key &&
              key.pageIndex === 0),
        })
      ),
    [data, mutate]
  );

  return threads;
}
