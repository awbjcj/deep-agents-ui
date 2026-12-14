import { Message } from "@langchain/langgraph-sdk";

export { cn } from "@/lib/utils";

export function extractStringFromMessageContent(message: {
  content?: unknown;
}): string {
  return typeof message.content === "string"
    ? message.content
    : Array.isArray(message.content)
      ? message.content
          .filter(
            (c: unknown) =>
              (typeof c === "object" &&
                c !== null &&
                "type" in c &&
                (c as { type: string }).type === "text") ||
              typeof c === "string"
          )
          .map((c: unknown) =>
            typeof c === "string"
              ? c
              : typeof c === "object" && c !== null && "text" in c
                ? (c as { text?: string }).text || ""
                : ""
          )
          .join("")
      : "";
}

/**
 * Collect inline image data URLs from a message's content blocks. Uploaded and
 * referenced images are embedded as `{ type: "image_url", image_url: { url } }`
 * blocks so multimodal models can view them; this surfaces those URLs so the UI
 * can render the same previews in the chat bubble.
 */
export function extractImageUrlsFromMessage(message: Message): string[] {
  if (!Array.isArray(message.content)) return [];
  const urls: string[] = [];
  for (const block of message.content) {
    if (typeof block !== "object" || block === null) continue;
    const typed = block as { type?: string; image_url?: unknown };
    if (typed.type !== "image_url") continue;
    const imageUrl = typed.image_url;
    if (typeof imageUrl === "string") {
      urls.push(imageUrl);
    } else if (
      typeof imageUrl === "object" &&
      imageUrl !== null &&
      typeof (imageUrl as { url?: unknown }).url === "string"
    ) {
      urls.push((imageUrl as { url: string }).url);
    }
  }
  return urls;
}

export function extractSubAgentContent(data: unknown): string {
  if (typeof data === "string") {
    return data;
  }

  if (data && typeof data === "object") {
    const dataObj = data as Record<string, unknown>;

    // Try to extract description first
    if (dataObj.description && typeof dataObj.description === "string") {
      return dataObj.description;
    }

    // Then try prompt
    if (dataObj.prompt && typeof dataObj.prompt === "string") {
      return dataObj.prompt;
    }

    // For output objects, try result
    if (dataObj.result && typeof dataObj.result === "string") {
      return dataObj.result;
    }

    // Fallback to JSON stringification
    return JSON.stringify(data, null, 2);
  }

  // Fallback for any other type
  return JSON.stringify(data, null, 2);
}

export function isPreparingToCallTaskTool(messages: Message[]): boolean {
  const lastMessage = messages[messages.length - 1];
  return (
    (lastMessage.type === "ai" &&
      lastMessage.tool_calls?.some(
        (call: { name?: string }) => call.name === "task"
      )) ||
    false
  );
}

export function formatMessageForLLM(message: Message): string {
  let role: string;
  if (message.type === "human") {
    role = "Human";
  } else if (message.type === "ai") {
    role = "Assistant";
  } else if (message.type === "tool") {
    role = `Tool Result`;
  } else {
    role = message.type || "Unknown";
  }

  const timestamp = message.id ? ` (${message.id.slice(0, 8)})` : "";

  let contentText = "";

  // Extract content text
  if (typeof message.content === "string") {
    contentText = message.content;
  } else if (Array.isArray(message.content)) {
    const textParts: string[] = [];

    message.content.forEach((part: any) => {
      if (typeof part === "string") {
        textParts.push(part);
      } else if (part && typeof part === "object" && part.type === "text") {
        textParts.push(part.text || "");
      }
      // Ignore other types like tool_use in content - we handle tool calls separately
    });

    contentText = textParts.join("\n\n").trim();
  }

  // For tool messages, include additional tool metadata
  if (message.type === "tool") {
    const toolName = (message as any).name || "unknown_tool";
    const toolCallId = (message as any).tool_call_id || "";
    role = `Tool Result [${toolName}]`;
    if (toolCallId) {
      role += ` (call_id: ${toolCallId.slice(0, 8)})`;
    }
  }

  // Handle tool calls from .tool_calls property (for AI messages)
  const toolCallsText: string[] = [];
  if (
    message.type === "ai" &&
    message.tool_calls &&
    Array.isArray(message.tool_calls) &&
    message.tool_calls.length > 0
  ) {
    message.tool_calls.forEach((call: any) => {
      const toolName = call.name || "unknown_tool";
      const toolArgs = call.args ? JSON.stringify(call.args, null, 2) : "{}";
      toolCallsText.push(`[Tool Call: ${toolName}]\nArguments: ${toolArgs}`);
    });
  }

  // Combine content and tool calls
  const parts: string[] = [];
  if (contentText) {
    parts.push(contentText);
  }
  if (toolCallsText.length > 0) {
    parts.push(...toolCallsText);
  }

  if (parts.length === 0) {
    return `${role}${timestamp}: [Empty message]`;
  }

  if (parts.length === 1) {
    return `${role}${timestamp}: ${parts[0]}`;
  }

  return `${role}${timestamp}:\n${parts.join("\n\n")}`;
}

export function formatConversationForLLM(messages: Message[]): string {
  const formattedMessages = messages.map(formatMessageForLLM);
  return formattedMessages.join("\n\n---\n\n");
}

/**
 * Format a backend-provided timestamp as "YYYY-MM-DD HH:mm:ss UTC±HH:mm".
 *
 * Backends emit timestamps in mixed formats (ISO with Z, ISO with offset,
 * human strings like "2025-04-21 14:23:05"). Rendering those verbatim makes
 * side-by-side timestamps look inconsistent, so we normalize everything to a
 * single locale-stable format that includes the viewer's timezone offset.
 * If the input can't be parsed we return it unchanged.
 */
export function formatTimestamp(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "Unknown") return trimmed;

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    // Try treating a space-separated "YYYY-MM-DD HH:mm:ss" as UTC.
    const isoAttempt = new Date(trimmed.replace(" ", "T") + "Z");
    if (Number.isNaN(isoAttempt.getTime())) return trimmed;
    return renderLocalTimestamp(isoAttempt);
  }
  return renderLocalTimestamp(parsed);
}

function renderLocalTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const y = date.getFullYear();
  const mo = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const m = pad(date.getMinutes());
  const s = pad(date.getSeconds());
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const oh = pad(Math.floor(Math.abs(offsetMin) / 60));
  const om = pad(Math.abs(offsetMin) % 60);
  return `${y}-${mo}-${d} ${h}:${m}:${s} UTC${sign}${oh}:${om}`;
}
