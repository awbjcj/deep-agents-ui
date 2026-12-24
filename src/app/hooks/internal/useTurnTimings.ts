import { useEffect, useRef } from "react";
import { extractStringFromMessageContent } from "@/app/utils/utils";
import { reasoningSummary } from "@/lib/reasoning-summary";
import { hasToolResultStatus } from "@/lib/tool-progress";
import { isUserTurn, type ProcessedMessage } from "./conversationProjection";

const phases = [
  "summaryReady",
  "answer",
  "toolName",
  "toolRunning",
  "toolFinished",
  "approvalWait",
  "settled",
] as const;
type Phase = (typeof phases)[number];
interface Turn {
  thread: string | null;
  userTurn: string;
  start: number;
  waitingSince?: number;
  approvalMs: number;
  seen: Set<Phase>;
}

function enabled() {
  try {
    return sessionStorage.getItem("vsda:measure-turn") === "1";
  } catch {
    return false;
  }
}

/** Local User Timing entries after React commits. No names, IDs, text or network export. */
export function useTurnTimings(
  messages: readonly ProcessedMessage[],
  thread: string | null,
  running: boolean,
  approval: boolean
) {
  const current = useRef<Turn | null>(null);
  const measuring = useRef(false);
  useEffect(() => {
    measuring.current = enabled();
  }, []);
  useEffect(() => {
    if (!measuring.current) return;
    const lastUser = messages.findLastIndex(({ message }) =>
      isUserTurn(message)
    );
    const userTurn = messages[lastUser]?.stableKey;
    if (
      current.current &&
      current.current.thread === null &&
      thread !== null &&
      userTurn === current.current.userTurn
    ) {
      current.current.thread = thread;
    }
    if (
      !userTurn ||
      thread !== current.current?.thread ||
      userTurn !== current.current.userTurn
    )
      current.current = null;
    if (!userTurn || (!current.current && !running)) return;
    const now = performance.now();
    if (!current.current) {
      for (const phase of phases) performance.clearMeasures("vsda." + phase);
      current.current = {
        thread,
        userTurn,
        start: now,
        approvalMs: 0,
        seen: new Set(),
      };
    }
    const turn = current.current;
    const record = (phase: Phase, duration = now - turn.start) => {
      if (turn.seen.has(phase)) return;
      performance.measure("vsda." + phase, { start: turn.start, duration });
      turn.seen.add(phase);
    };
    let waiting = approval;
    for (let i = lastUser + 1; i < messages.length; i++) {
      const { message, toolCalls } = messages[i];
      if (message.type !== "ai") continue;
      if (!turn.seen.has("summaryReady") && reasoningSummary(message))
        record("summaryReady");
      if (
        !turn.seen.has("answer") &&
        extractStringFromMessageContent(message).trim()
      )
        record("answer");
      for (const call of toolCalls) {
        if (call.name) record("toolName");
        if (call.status === "approval") waiting = true;
        if (call.status === "running") record("toolRunning");
        if (hasToolResultStatus(call.status)) record("toolFinished");
      }
    }
    if (waiting) turn.waitingSince ??= now;
    else if (turn.waitingSince != null) {
      turn.approvalMs += now - turn.waitingSince;
      delete turn.waitingSince;
    }
    if (!running && !waiting) {
      if (turn.approvalMs > 0) record("approvalWait", turn.approvalMs);
      record("settled");
      current.current = null;
    }
  }, [messages, thread, running, approval]);
}
