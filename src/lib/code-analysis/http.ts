import { z } from "zod";

import { apiFetch, extractErrorMessage } from "@/lib/auth";

export const BUSY_THREAD_RETRY_STATUSES: ReadonlySet<number> = new Set([409]);

export interface AnalysisApiErrorOptions {
  status?: number;
  code?: string;
  retryable?: boolean;
  retryStatuses?: ReadonlySet<number>;
  cause?: unknown;
}

export interface ApiJsonInit extends RequestInit {
  fallbackError?: string;
  retryStatuses?: ReadonlySet<number>;
}

/** Determine whether an HTTP status (or missing network status) can be retried safely. */
export function isRetryableHttpStatus(
  status: number | undefined,
  retryStatuses?: ReadonlySet<number>
): boolean {
  if (status === undefined) return true;
  if (status === 408 || status === 429 || status >= 500) return true;
  return Boolean(retryStatuses?.has(status));
}

/** Structured error for code-analysis and SCM HTTP endpoints with deterministic retry semantics. */
export class AnalysisApiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly retryable: boolean;

  constructor(message: string, options: AnalysisApiErrorOptions = {}) {
    super(
      message,
      options.cause !== undefined ? { cause: options.cause } : undefined
    );
    this.name = "AnalysisApiError";
    this.status = options.status;
    this.code = options.code;
    this.retryable =
      options.retryable ??
      isRetryableHttpStatus(options.status, options.retryStatuses);
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException !== "undefined" &&
      error instanceof DOMException &&
      error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

/** Classify whether an error from an analysis API call warrants automatic retry. */
export function isRetryableAnalysisError(
  error: unknown,
  options?: { retryStatuses?: ReadonlySet<number> }
): boolean {
  if (isAbortError(error)) return false;
  if (error instanceof AnalysisApiError) {
    if (error.retryable) return true;
    return (
      error.status !== undefined &&
      Boolean(options?.retryStatuses?.has(error.status))
    );
  }
  if (error instanceof z.ZodError) return false;
  return true;
}

function extractDetail(data: unknown): unknown {
  if (typeof data === "object" && data !== null && "detail" in data) {
    return data.detail;
  }
  return null;
}

function extractCode(detail: unknown): string | undefined {
  if (
    typeof detail === "object" &&
    detail !== null &&
    "code" in detail &&
    typeof detail.code === "string"
  ) {
    return detail.code;
  }
  return undefined;
}

/** Parse a non-OK API response into a typed AnalysisApiError with status and code. */
export async function parseApiError(
  res: Response,
  fallback: string,
  options?: { retryStatuses?: ReadonlySet<number> }
): Promise<AnalysisApiError> {
  const data: unknown = await res.json().catch(() => null);
  const detail = extractDetail(data);
  return new AnalysisApiError(extractErrorMessage(detail, fallback), {
    status: res.status,
    code: extractCode(detail),
    retryStatuses: options?.retryStatuses,
  });
}

/** Fetch an authenticated API JSON payload and validate it at the network boundary. */
export async function apiJson<T>(
  url: string,
  schema: z.ZodType<T>,
  init?: ApiJsonInit
): Promise<T> {
  const {
    fallbackError = "Request failed. Try again.",
    retryStatuses,
    ...requestInit
  } = init ?? {};
  const response = await apiFetch(url, requestInit);
  if (!response.ok) {
    throw await parseApiError(response, fallbackError, { retryStatuses });
  }
  const data: unknown = await response.json().catch(() => null);
  return schema.parse(data);
}
