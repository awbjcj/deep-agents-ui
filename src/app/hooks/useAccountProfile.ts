import useSWR from "swr";
import { apiGetProfile } from "@/lib/auth";

/** Password recovery and email changes must agree on the verified address. */
export function useAccountProfile(userId: string | undefined) {
  return useSWR(
    userId ? ["account-privacy-profile", userId] : null,
    async () => {
      const profile = await apiGetProfile();
      if (profile.user_id !== userId) throw new Error("Account changed.");
      return profile;
    }
  );
}
