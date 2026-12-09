import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_USER_PREFERENCES } from "@shared/user-preferences";
import { isDemoMode } from "@/lib/demo-data";
import { enqueueSerial } from "@/lib/serial-queue";
import { fetchWithAuth } from "@/lib/api-client";

export interface UserPreference {
  id?: number;
  userId?: string;
  theme?: string;
  accentPalette?: string;
  accentColor?: string | null;
  backgroundColor?: string | null;
  surfaceColor?: string | null;
  dashboardLayout?: string;
  sidebarConfig?: string;
  homeShortcuts?: string;
  updatedAt?: string;
  createdAt?: string;
}

const DEMO_PREFERENCES_KEY = "talkeasy_demo_preferences";

function readDemoPreferences(): UserPreference {
  const fallback = { ...DEFAULT_USER_PREFERENCES };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(DEMO_PREFERENCES_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

function writeDemoPreferences(update: Partial<UserPreference>): UserPreference {
  const merged = { ...readDemoPreferences(), ...update };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(DEMO_PREFERENCES_KEY, JSON.stringify(merged));
    } catch {
      /* storage unavailable — the in-memory query cache is still updated */
    }
  }
  return merged;
}

/**
 * User-specific query key that includes the authenticated user's ID.
 * This prevents cache collisions between different accounts.
 */
export function userPreferencesQueryKey(userId: string | null | undefined): (string | null)[] {
  return ["/api/user-preferences", userId ?? null];
}

export function useUserPreferences(userId: string | null | undefined) {
  return useQuery<UserPreference | null>({
    queryKey: userPreferencesQueryKey(userId),
    queryFn: async () => {
      // Demo mode deliberately bypasses authentication, so the authenticated
      // preference endpoint would always return 401 there. Keep demo
      // preferences device-local instead of showing save errors.
      if (isDemoMode()) return readDemoPreferences();

      const res = await fetchWithAuth("/api/user-preferences", { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!userId,
    staleTime: 1000 * 60 * 5, // 5 minutes — matches useUser
    refetchOnMount: true, // Re-fetch when component mounts (handles account switch)
  });
}

export function useUpdateUserPreferences(userId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Partial<UserPreference>) => {
      if (isDemoMode()) return writeDemoPreferences(body);

      // All preference writes for a user are serialised. The server merges the
      // submitted fields with the existing row, so ordering the requests
      // prevents first-insert UNIQUE races and lost read-modify-write updates.
      return enqueueSerial(`user-preferences:${userId ?? "anonymous"}`, async () => {
        const res = await fetchWithAuth("/api/user-preferences", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          let message = `Failed to save user preferences (${res.status})`;
          try {
            const data = await res.json();
            if (data && typeof data.message === "string") message = data.message;
          } catch {
            /* response had no JSON body */
          }
          throw new Error(message);
        }
        return res.json();
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: userPreferencesQueryKey(userId) });
    },
    onError: () => {
      // Cache is not invalidated on error; local/optimistic state remains as-is.
      // The caller handles user feedback.
    },
  });
}

/**
 * Removes all user-preference cache entries. Call on logout.
 */
export function clearUserPreferenceCache(qc: ReturnType<typeof useQueryClient>): void {
  qc.removeQueries({ queryKey: ["/api/user-preferences"] });
}
