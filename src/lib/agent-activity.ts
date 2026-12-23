import type { Message } from "@langchain/langgraph-sdk";
import type { ToolCall } from "@/app/types/types";
import { extractStringFromMessageContent } from "@/app/utils/utils";

interface ActivityMessage {
  message: Message;
  toolCalls: readonly ToolCall[];
}

/** Describe only observable work in the current turn, without invented progress. */
export function agentActivity(
  messages: readonly ActivityMessage[],
  isLoading: boolean,
  isInterrupted: boolean
): string | null {
  if (!isLoading || isInterrupted) return null;

  let agents = 0;
  let tools = 0;
  let preparingAgents = 0;
  let preparingTools = 0;
  let approval = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const entry = messages[i];
    if (entry.message.type === "human") break;
    for (const call of entry.toolCalls) {
      if (call.status === "pending") {
        if (call.name === "task") preparingAgents++;
        else preparingTools++;
      }
      if (call.status === "approval") approval = true;
      if (call.status !== "running") continue;
      if (call.name === "task") agents++;
      else tools++;
    }
  }
  if (agents && tools) return "Running tools and agents";
  if (agents)
    return agents === 1 ? "Running agent" : `Running ${agents} agents`;
  if (tools) return tools === 1 ? "Running tool" : `Running ${tools} tools`;
  if (approval) return "Waiting for approval";
  if (preparingAgents && preparingTools) return "Preparing tools and agents";
  if (preparingAgents)
    return preparingAgents === 1
      ? "Preparing agent"
      : `Preparing ${preparingAgents} agents`;
  if (preparingTools)
    return preparingTools === 1
      ? "Preparing tool"
      : `Preparing ${preparingTools} tools`;

  const latest = messages.at(-1);
  return latest?.message.type === "ai" &&
    !latest.toolCalls.length &&
    extractStringFromMessageContent(latest.message).trim()
    ? "Writing response"
    : "Working";
}
