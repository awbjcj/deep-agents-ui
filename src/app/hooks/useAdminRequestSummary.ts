"use client";

import useSWR from "swr";
import {
  adminAccountRequestSummaryKey,
  getAdminAccountRequestSummary,
} from "@/lib/account-requests";
import { useAuth } from "@/providers/AuthProvider";

export function useAdminRequestSummary() {
  const { user } = useAuth();
  return useSWR(
    user?.role === "admin" ? adminAccountRequestSummaryKey(user.user_id) : null,
    getAdminAccountRequestSummary,
    { refreshInterval: 30_000, shouldRetryOnError: false }
  );
}
