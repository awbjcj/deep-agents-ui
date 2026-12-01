"use client";

import useSWR from "swr";
import { apiFetch } from "@/lib/auth";
import { useAuth } from "@/providers/AuthProvider";

export type UsageTotals = {
  calls: number;
  weighted_tokens: number;
  cost_micros: number;
};

export type UsageHistoryBucket = UsageTotals & {
  day: string;
  provider: string | null;
  model: string | null;
  thinking_level: string | null;
  billing_source: string;
};

type UsageHistory = {
  days: number;
  start: string;
  end: string;
  buckets: UsageHistoryBucket[];
};

export function useUsageHistory(days: number) {
  const { user } = useAuth();
  return useSWR<UsageHistory>(
    user ? ["usage-history", user.user_id, days] : null,
    async () => {
      const response = await apiFetch(`/user/token-usage/history?days=${days}`);
      if (!response.ok) throw new Error("Could not load usage history.");
      const history = await response.json();
      const start = Date.parse(history?.start);
      const end = Date.parse(history?.end);
      if (!Array.isArray(history?.buckets) || !(start <= end)) {
        throw new Error("Invalid usage history response.");
      }
      return { ...history, days };
    },
    {
      keepPreviousData: true,
      refreshInterval: 60_000,
      shouldRetryOnError: false,
    }
  );
}
