"use client";

import useSWR from "swr";
import { useAuth } from "@/providers/AuthProvider";
import { apiFetch } from "@/lib/auth";

export type TokenUsageSnapshot = {
  used: number;
  limit: number;
  pct: number;
  cycle_resets_at: string | null;
  display_reset: string;
  is_unlimited: boolean;
  calls_used: number;
  calls_limit: number;
  calls_pct: number;
  calls_is_unlimited: boolean;
  cost_used_micros: number;
  cost_limit_micros: number;
  cost_used_usd: number;
  cost_limit_usd: number;
  cost_pct: number;
  cost_is_unlimited: boolean;
  enforced: "tokens" | "calls";
  personal_copilot_calls?: number;
  personal_copilot_weighted_tokens?: number;
};

const POLL_MS = 30_000;

/** Poll weekly usage while its workspace tab is open. */
export function useTokenUsage() {
  const { user } = useAuth();
  return useSWR<TokenUsageSnapshot>(
    user ? ["token-usage", user.user_id] : null,
    async () => {
      const response = await apiFetch("/user/token-usage");
      if (!response.ok) throw new Error("Could not load account usage.");
      return response.json();
    },
    { refreshInterval: POLL_MS, shouldRetryOnError: false }
  );
}
