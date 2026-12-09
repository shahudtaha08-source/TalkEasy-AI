/**
 * TalkEasy theme system.
 *
 * Supports three user preferences — light, dark, system — persisted in
 * localStorage and applied as a `data-theme` attribute on the document element.
 * The shared store in `lib/theme-store.ts` makes every `useTheme()` call see the
 * same values, so changes made in Settings are reflected everywhere immediately.
 *
 * v6.5-A: Integrates server-side user preferences for cross-device sync.
 * v6.5-F: Shared store, custom colours, hydration guard and token refresh.
 */

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/hooks/use-user";
import {
  useUserPreferences,
  useUpdateUserPreferences,
  clearUserPreferenceCache,
} from "@/hooks/use-user-preferences";
import type { AccentPalette } from "@/lib/color-palettes";
import type { CustomColorKey } from "@/lib/custom-colors";
import {
  applyThemePreferences,
  getServerThemeSnapshot,
  getThemeSnapshot,
  hasHydratedTheme,
  hydrateThemeFromServer,
  isThemeValue,
  resetThemeUserScope,
  setCustomThemeField,
  subscribeTheme,
  updateThemePreferences,
  type EffectiveTheme,
  type Theme,
} from "@/lib/theme-store";
import { toast } from "@/hooks/use-toast";

const CUSTOM_COLOR_SAVE_DELAY = 350;

function showPersistenceError(what: string) {
  console.warn(`[useTheme] Failed to persist ${what} to server`);
  toast({
    title: "Preference not saved",
    description: `Your ${what} change was applied on this device but could not be saved to your account. It will be restored from your account on next login.`,
    variant: "destructive",
  });
}

export function useTheme() {
  const { data: user } = useUser();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();

  const { data: serverPrefs, isLoading: prefsLoading } = useUserPreferences(userId);
  const updatePrefs = useUpdateUserPreferences(userId);
  const updatePrefsRef = React.useRef(updatePrefs);
  updatePrefsRef.current = updatePrefs;

  const preferences = React.useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );
  const [effective, setEffective] = React.useState<EffectiveTheme>(() =>
    applyThemePreferences(preferences),
  );

  const prevUserIdRef = React.useRef<string | null>(null);
  const userIdRef = React.useRef<string | null>(userId);
  userIdRef.current = userId;
  const scheduledUserIdRef = React.useRef<
    Partial<Record<CustomColorKey, string>>
  >({});
  const colorTimersRef = React.useRef<
    Partial<Record<CustomColorKey, ReturnType<typeof setTimeout>>>
  >({});
  const timerGeneration = React.useRef(0); // incremented on each account switch
  const timerKeyGen = React.useRef<Partial<Record<CustomColorKey, number>>>({});
  // Pending payloads let the unmount cleanup flush a just-made colour change
  // instead of silently dropping it when the user navigates away quickly.
  const pendingColorSavesRef = React.useRef<
    Partial<Record<CustomColorKey, Parameters<typeof updatePrefs.mutate>[0]>>
  >({});

  // Reset per-user guards and clear the previous account's cache on logout.
  React.useEffect(() => {
    const previousUserId = prevUserIdRef.current;
    if (previousUserId === userId) return;

    if (previousUserId !== null && userId === null) {
      clearUserPreferenceCache(queryClient);
    }

    // Cancel old-account debounce timers rather than flushing them into the new session.
    const timers = colorTimersRef.current;
    for (const key of Object.keys(timers) as CustomColorKey[]) {
      const entry = timers[key];
      if (entry && scheduledUserIdRef.current[key] !== userId) {
        clearTimeout(entry);
        delete timers[key];
      }
    }

    // Discard any scheduled‑user‑id entries that belonged to the old account.
    for (const key of Object.keys(scheduledUserIdRef.current) as CustomColorKey[]) {
      if (scheduledUserIdRef.current[key] !== userId) {
        delete scheduledUserIdRef.current[key];
      }
    }

    // Increment generation so old timers are safely discarded.
    timerGeneration.current += 1;
    timerKeyGen.current = {};

    resetThemeUserScope(userId);
    prevUserIdRef.current = userId;
  }, [userId, queryClient]);

  // Hydrate once per account, without overwriting fields the user touched.
  React.useEffect(() => {
    if (!userId || prefsLoading || !serverPrefs || hasHydratedTheme(userId)) return;
    hydrateThemeFromServer(userId, serverPrefs);
  }, [userId, prefsLoading, serverPrefs]);

  // Apply theme/custom colours to the DOM and follow OS changes in system mode.
  React.useEffect(() => {
    const apply = () => {
      setEffective(applyThemePreferences(preferences));
    };
    apply();

    if (preferences.theme !== "system" || typeof window === "undefined") return;
    let media: MediaQueryList;
    try {
      media = window.matchMedia("(prefers-color-scheme: dark)");
    } catch {
      return;
    }
    const onChange = () => apply();
    if (media.addEventListener) media.addEventListener("change", onChange);
    else media.addListener(onChange);
    return () => {
      if (media.removeEventListener) media.removeEventListener("change", onChange);
      else media.removeListener(onChange);
    };
  }, [preferences]);

  const persist = React.useCallback(
    (body: Parameters<typeof updatePrefs.mutate>[0], what: string) => {
      if (!userId) return;
      updatePrefs.mutate(body, {
        onError: () => showPersistenceError(what),
      });
    },
    [userId, updatePrefs],
  );

  const setTheme = React.useCallback(
    (next: Theme) => {
      if (!isThemeValue(next)) return;
      updateThemePreferences({ theme: next });
      persist({ theme: next }, "theme");
    },
    [persist],
  );

  const setPalette = React.useCallback(
    (next: AccentPalette) => {
      updateThemePreferences({ palette: next, accentColor: null });
      // Choosing a preset palette is an explicit request to stop using a
      // custom accent, so clear the stored override at the same time.
      persist({ accentPalette: next, accentColor: null }, "colour palette");
    },
    [persist],
  );

  const setCustomColor = React.useCallback(
    (key: CustomColorKey, value: string | null) => {
      setCustomThemeField(key, value);
      const stored = getThemeSnapshot()[key];

      // Remember which user scheduled this save so we can discard it if the
      // user switches accounts before the debounce fires.
      scheduledUserIdRef.current[key] = userId;
      timerKeyGen.current[key] = timerGeneration.current;

      const body = { [key]: stored } as Parameters<typeof updatePrefs.mutate>[0];
      pendingColorSavesRef.current[key] = body;

      const timers = colorTimersRef.current;
      if (timers[key]) clearTimeout(timers[key]);
      timers[key] = setTimeout(() => {
        // Guard: only persist if this timer was scheduled for the current user.
        // Timers from a previous account are ignored.
        if (scheduledUserIdRef.current[key] !== userId) return;
        delete scheduledUserIdRef.current[key];
        delete timers[key];
        delete pendingColorSavesRef.current[key];
        persist(body, "custom colour");
      }, CUSTOM_COLOR_SAVE_DELAY);
      return stored;
    },
    [persist, userId, scheduledUserIdRef],
  );

  const resetCustomColors = React.useCallback(() => {
    const timers = colorTimersRef.current;
    for (const key of Object.keys(timers) as CustomColorKey[]) {
      if (timers[key]) clearTimeout(timers[key]);
      delete timers[key];
    }
    updateThemePreferences({ accentColor: null, backgroundColor: null, surfaceColor: null });
    persist({ accentColor: null, backgroundColor: null, surfaceColor: null }, "custom colours");
  }, [persist]);

  // Flush any pending custom-colour debounce when the screen unmounts so a
  // quick colour change followed by navigation is not lost. Only flush while
  // the same account is still current: on logout/account switch the pending
  // value belongs to the previous session and must be discarded rather than
  // written through the new account's mutation.
  React.useEffect(() => {
    return () => {
      const timers = colorTimersRef.current;
      for (const key of Object.keys(timers) as CustomColorKey[]) {
        if (!timers[key]) continue;
        clearTimeout(timers[key]);
        delete timers[key];

        const scheduledFor = scheduledUserIdRef.current[key];
        const body = pendingColorSavesRef.current[key];
        delete scheduledUserIdRef.current[key];
        delete pendingColorSavesRef.current[key];

        const sameAccount = scheduledFor === userId;
        const stillCurrent = userIdRef.current === userId;
        if (sameAccount && stillCurrent && body) {
          updatePrefsRef.current.mutate(body, {
            onError: () => showPersistenceError("custom colour"),
          });
        }
      }
    };
  }, [userId]);

  const toggle = React.useCallback(() => {
    setTheme(effective === "light" ? "dark" : "light");
  }, [effective, setTheme]);

  return {
    theme: preferences.theme,
    effective,
    setTheme,
    toggle,
    palette: preferences.palette,
    setPalette,
    customColors: {
      accentColor: preferences.accentColor,
      backgroundColor: preferences.backgroundColor,
      surfaceColor: preferences.surfaceColor,
    },
    setCustomColor,
    resetCustomColors,
    hasCustomColors: Boolean(
      preferences.accentColor || preferences.backgroundColor || preferences.surfaceColor,
    ),
  };
}

/**
 * Mounts once at the top of the app. The store applies the stored theme as soon
 * as it is imported; this component keeps the hook subscribed and follows
 * authenticated server preferences.
 */
export function ThemeInitializer() {
  useTheme();
  return null;
}
