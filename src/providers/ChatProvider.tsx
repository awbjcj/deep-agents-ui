"use client";

import {
  type ReactNode,
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQueryState } from "nuqs";
import { Assistant } from "@langchain/langgraph-sdk";
import { type StateType, useChat } from "@/app/hooks/useChat";
import type { UseStreamThread } from "@langchain/langgraph-sdk/react";
import { useClient } from "@/providers/ClientProvider";
import { ToolProgressContext } from "@/app/hooks/internal/conversationProjection";

interface ChatProviderProps {
  children: ReactNode;
  activeAssistant: Assistant | null;
  onHistoryRevalidate?: () => void;
  onReleaseThreadsReady?: (release: (ids: readonly string[]) => void) => void;
  thread?: UseStreamThread<StateType>;
  userId?: string;
  username?: string;
  analysisEngine?: "deep_agent" | "copilot";
}

type ChatSessionProps = Parameters<typeof useChat>[0] & {
  sessionKey: number;
  selected: boolean;
  publish: (chat: ReturnType<typeof useChat>) => void;
  retain: (
    id: string,
    key: number,
    selected: boolean,
    allowReads: boolean,
    hasError: boolean
  ) => void;
};

const ChatSession = memo(function ChatSession({
  sessionKey,
  selected,
  publish,
  retain,
  ...options
}: ChatSessionProps) {
  const chat = useChat(options);
  const { threadId, approvals } = chat;
  const { mode, error, cancel } = approvals;

  useLayoutEffect(() => {
    if (selected) publish(chat);
  }, [selected, publish, chat]);

  useLayoutEffect(() => {
    if (!selected) cancel();
  }, [selected, cancel]);

  useLayoutEffect(() => {
    // Keep a failed automatic review attached to its conversation so the
    // user can see the warning and an uncertain resume cannot be replayed.
    if (threadId) {
      retain(
        threadId,
        sessionKey,
        selected,
        mode === "allow_read",
        mode === "interactive" && !!error
      );
    }
  }, [retain, threadId, sessionKey, selected, mode, error]);

  return null;
});

export function ChatProvider({
  children,
  onReleaseThreadsReady,
  ...options
}: ChatProviderProps) {
  const [threadId, setThreadId] = useQueryState("threadId");
  const client = useClient();
  const assistantId = options.activeAssistant?.assistant_id;
  const currentThreadId = useRef(threadId);
  // Keep one composer and transcript mounted while switching stream owners.
  const [chat, publish] = useState<ReturnType<typeof useChat>>();
  const [createdThreadId, setCreatedThreadId] = useState<string>();
  // Share the latest creation with the composer even when it changes sessions.
  // Each session also tracks its own creation for the stream's optimistic state.
  const context = useMemo(
    () => chat && { ...chat, createdThreadId },
    [chat, createdThreadId]
  );
  const [sessions, setSessions] = useState(() => ({
    client,
    assistantId,
    foregroundKey: 0,
    nextKey: 1,
    retained: new Map<string, number>(),
  }));

  if (sessions.client !== client || sessions.assistantId !== assistantId) {
    setSessions({
      ...sessions,
      client,
      assistantId,
      retained: new Map(),
    });
  }

  useLayoutEffect(() => {
    currentThreadId.current = threadId;
  }, [threadId]);

  const openThread = useCallback(
    (id: string) => {
      setCreatedThreadId(id);
      void setThreadId(id);
    },
    [setThreadId]
  );

  const retain = useCallback(
    (
      id: string,
      key: number,
      selected: boolean,
      allowReads: boolean,
      hasError: boolean
    ) => {
      setSessions((previous) => {
        const existing = previous.retained.get(id);
        if (allowReads) {
          if (existing === key || !selected) return previous;
          // Preserve the mounted session and reserve a separate instance for
          // the next conversation without background approvals.
          return {
            ...previous,
            foregroundKey: previous.nextKey,
            nextKey: previous.nextKey + 1,
            retained: new Map(previous.retained).set(id, key),
          };
        }
        if (existing !== key || hasError) return previous;
        const retained = new Map(previous.retained);
        retained.delete(id);
        return {
          ...previous,
          foregroundKey: selected ? key : previous.foregroundKey,
          retained,
        };
      });
    },
    []
  );

  const releaseThreads = useCallback((ids: readonly string[]) => {
    if (!ids.length) return;
    setSessions((previous) => {
      let retained: Map<string, number> | null = null;
      for (const id of ids) {
        if (!previous.retained.has(id)) continue;
        retained ??= new Map(previous.retained);
        retained.delete(id);
      }
      return retained ? { ...previous, retained } : previous;
    });
  }, []);

  useEffect(() => {
    onReleaseThreadsReady?.(releaseThreads);
  }, [onReleaseThreadsReady, releaseThreads]);

  const handleThreadUnavailable = useCallback(
    (id: string) => {
      releaseThreads([id]);
      if (currentThreadId.current === id) void setThreadId(null);
    },
    [releaseThreads, setThreadId]
  );
  const selectedKey =
    (threadId ? sessions.retained.get(threadId) : undefined) ??
    sessions.foregroundKey;
  const mounted = new Map<number, string | null>(
    [...sessions.retained].map(([id, key]) => [key, id])
  );
  mounted.set(selectedKey, threadId);

  return (
    <>
      {[...mounted].map(([key, id]) => (
        <ChatSession
          {...options}
          key={key}
          sessionKey={key}
          selected={key === selectedKey}
          threadId={id}
          setThreadId={openThread}
          onThreadUnavailable={handleThreadUnavailable}
          publish={publish}
          retain={retain}
        />
      ))}
      {context && (
        <ChatContext.Provider value={context}>
          <ToolProgressContext value={context.toolProgress}>
            {children}
          </ToolProgressContext>
        </ChatContext.Provider>
      )}
    </>
  );
}

export type ChatContextType = ReturnType<typeof useChat> & {
  createdThreadId?: string;
};

// eslint-disable-next-line react-refresh/only-export-components
export const ChatContext = createContext<ChatContextType | undefined>(
  undefined
);

// eslint-disable-next-line react-refresh/only-export-components
export function useChatContext() {
  const context = useContext(ChatContext);
  if (context === undefined) {
    throw new Error("useChatContext must be used within a ChatProvider");
  }
  return context;
}
