import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/hooks/use-user";
import {
  useUserPreferences,
  useUpdateUserPreferences,
  userPreferencesQueryKey,
  clearUserPreferenceCache,
} from "@/hooks/use-user-preferences";
import {
  DEFAULT_SIDEBAR_CONFIG,
  parseSidebarConfig,
  serializeSidebarConfig,
  resetSidebarConfig,
  type SidebarConfig,
} from "@shared/sidebar-config";
import { toast } from "@/hooks/use-toast";
import { allocateRequestId } from "@/lib/request-id";
import { captureSave, shouldDiscard } from "@/lib/sidebar-ownership";

// -----------------------------------------------------------------
// Public return type
// -----------------------------------------------------------------
export interface UseSidebarConfigResult {
  config: SidebarConfig;
  isLoading: boolean;
  isSaving: boolean;
  hasError: boolean;
  updateConfig: (newConfig: SidebarConfig) => void;
  retrySave: () => void;
  resetConfig: () => void;
}

// -----------------------------------------------------------------
// Local helpers
// -----------------------------------------------------------------
/**
 * Returns a fresh deep copy of DEFAULT_SIDEBAR_CONFIG so callers never
 * accidentally mutate the shared constant.
 */
function cloneDefaultConfig(): SidebarConfig {
  return {
    version: DEFAULT_SIDEBAR_CONFIG.version,
    visible: [...DEFAULT_SIDEBAR_CONFIG.visible],
    hidden: [...DEFAULT_SIDEBAR_CONFIG.hidden],
    order: [...DEFAULT_SIDEBAR_CONFIG.order],
  };
}

// -----------------------------------------------------------------
// Hook
// -----------------------------------------------------------------
export function useSidebarConfig(): UseSidebarConfigResult {
  const { data: user } = useUser();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();

  const { data: prefs, isLoading: prefsLoading } = useUserPreferences(userId);
  const updatePrefs = useUpdateUserPreferences(userId);
  // Keep a stable ref so doSave's dep array can be [] without stale-closure risk.
  const updatePrefsRef = React.useRef(updatePrefs);
  updatePrefsRef.current = updatePrefs;

  // -----------------------------------------------------------------
  // 1️⃣  Single‑flight / generation / request‑id refs
  // -----------------------------------------------------------------
  const latestDesiredRef = React.useRef<SidebarConfig | null>(null);
  const hasLocalEditsRef = React.useRef(false);
  const inFlightRef = React.useRef(false);
  const pendingSaveRef = React.useRef<SidebarConfig | null>(null);
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevUserIdRef = React.useRef<string | null>(null);
  const currentUserIdRef = React.useRef(userId);
  currentUserIdRef.current = userId;
  // Incremented on every account switch so stale callbacks from the previous
  // account can never reach the new account's state.
  const sidebarGeneration = React.useRef(0);
  // Tracks the request ID of the *currently active* in-flight save.
  // Set to the allocated ID when a save starts; reset to -1 when it completes
  // (success or error).  A callback whose snapshot.requestId !== activeRequestIdRef
  // knows a newer save has since become active and must discard its result.
  const activeRequestIdRef = React.useRef(-1);

  const [isSaving, setIsSaving] = React.useState(false);
  const [hasError, setHasError] = React.useState(false);

  // -----------------------------------------------------------------
  // 2️⃣  Derived server config and displayed config
  // -----------------------------------------------------------------
  // Parse the server-stored JSON exactly once per prefs change.
  const serverConfig = React.useMemo(
    () => (prefs?.sidebarConfig ? parseSidebarConfig(prefs.sidebarConfig) : null),
    [prefs?.sidebarConfig],
  );

  // The config returned to callers: local edits take priority, then the
  // server value, then a fresh copy of the default.  Render-time derivation
  // only — no extra state.
  const config: SidebarConfig =
    latestDesiredRef.current ?? serverConfig ?? cloneDefaultConfig();

  // -----------------------------------------------------------------
  // 3️⃣  Per‑account reset (runs on mount & on every userId change)
  // -----------------------------------------------------------------
  React.useEffect(() => {
    if (userId === prevUserIdRef.current) return;

    if (prevUserIdRef.current !== null && userId === null) {
      clearUserPreferenceCache(queryClient);
    }
    prevUserIdRef.current = userId;
    currentUserIdRef.current = userId;
    sidebarGeneration.current += 1;   // new generation token
    latestDesiredRef.current = null;
    hasLocalEditsRef.current = false;
    pendingSaveRef.current = null;
    inFlightRef.current = false;
    activeRequestIdRef.current = -1;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setIsSaving(false);
    setHasError(false);
  }, [userId, queryClient]);

  // -----------------------------------------------------------------
  // 4️⃣  doSave – the *only* place a save mutation is started
  // -----------------------------------------------------------------
  const doSave = React.useCallback(
    (configToSave: SidebarConfig) => {
      // ----- in‑flight guard -----------------------------------------------
      // At most one PUT is in-flight at any time.  If one is already running,
      // park the latest config in pendingSaveRef and return; the in-flight
      // callback will drain it when it settles.
      if (inFlightRef.current) {
        pendingSaveRef.current = configToSave;
        return;
      }

      // ----- start the save --------------------------------------------------
      inFlightRef.current = true;
      setIsSaving(true);
      setHasError(false);

      // Allocate a brand-new ID for this save and record it as the active one.
      const requestId = allocateRequestId();
      activeRequestIdRef.current = requestId;
      const snapshot = captureSave(userId, sidebarGeneration.current, requestId);

      updatePrefsRef.current.mutate(
        { sidebarConfig: serializeSidebarConfig(configToSave) },
        {
          onSuccess: () => {
            // Ownership check: account, generation, and request must all match.
            // Pass activeRequestIdRef.current (not snapshot.requestId) so the
            // check catches any save that became active *after* this one fired.
            if (
              shouldDiscard(
                snapshot,
                currentUserIdRef.current,
                sidebarGeneration.current,
                activeRequestIdRef.current,
              )
            ) {
              // Stale callback — do not touch any shared ref or state.
              return;
            }

            // This save is still the active owner.  Mark it complete.
            inFlightRef.current = false;
            activeRequestIdRef.current = -1;
            setIsSaving(false);

            const pending = pendingSaveRef.current;
            pendingSaveRef.current = null;
            const latest = latestDesiredRef.current;

            if (
              !latest ||
              serializeSidebarConfig(latest) === serializeSidebarConfig(configToSave)
            ) {
              hasLocalEditsRef.current = false;
            }

            if (
              pending &&
              serializeSidebarConfig(pending) !== serializeSidebarConfig(configToSave)
            ) {
              doSave(pending);   // starts a new save with its own fresh request ID
            }
          },

          onError: () => {
            // Same ownership check on the error path.
            if (
              shouldDiscard(
                snapshot,
                currentUserIdRef.current,
                sidebarGeneration.current,
                activeRequestIdRef.current,
              )
            ) {
              return;
            }

            inFlightRef.current = false;
            activeRequestIdRef.current = -1;
            setIsSaving(false);
            setHasError(true);
            toast({
              title: "Failed to save sidebar settings",
              description:
                "Your changes were applied on this device but could not be saved. Click retry to try again.",
              variant: "destructive",
            });
          },
        },
      );
    },
    // doSave reads all mutable state through refs and stable state setters.
    // The only render-time capture is `userId`, which is also written to
    // currentUserIdRef.current on every render, so the closure value and the
    // ref are always in sync.  Using [] avoids recreating doSave on every
    // React Query identity change of updatePrefs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // -----------------------------------------------------------------
  // 5️⃣  scheduleSave / updateConfig / retrySave / resetConfig
  // -----------------------------------------------------------------
  const scheduleSave = React.useCallback(
    (newConfig: SidebarConfig) => {
      latestDesiredRef.current = newConfig;
      hasLocalEditsRef.current = true;

      // Optimistic cache update — keep the query cache in sync immediately
      // so other components reading from it see the new value without waiting
      // for the network round-trip.
      if (userId) {
        queryClient.setQueryData(userPreferencesQueryKey(userId), (old: any) => ({
          ...(old ?? {}),
          sidebarConfig: serializeSidebarConfig(newConfig),
        }));
      }

      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const toSave = latestDesiredRef.current;
        if (!toSave) return;

        // Dirty check: skip the network round-trip if the server already
        // has the same value.  Compare serialised forms so object identity
        // differences do not trigger unnecessary writes.
        const desiredJson = serializeSidebarConfig(toSave);
        if (prefs?.sidebarConfig !== desiredJson) {
          doSave(toSave);
        } else {
          // Server is already up to date; clear the in-progress flag.
          hasLocalEditsRef.current = false;
        }
      }, 400);
    },
    [userId, queryClient, prefs?.sidebarConfig, doSave],
  );

  const updateConfig = React.useCallback(
    (newConfig: SidebarConfig) => {
      scheduleSave(newConfig);
    },
    [scheduleSave],
  );

  const retrySave = React.useCallback(() => {
    const toSave = latestDesiredRef.current ?? config;
    if (toSave) {
      setHasError(false);
      doSave(toSave);
    }
  }, [config, doSave]);

  const resetConfig = React.useCallback(() => {
    updateConfig(resetSidebarConfig());
  }, [updateConfig]);

  // -----------------------------------------------------------------
  // 6️⃣  Cleanup – flush a pending debounce on unmount
  // -----------------------------------------------------------------
  React.useEffect(() => {
    return () => {
      if (!debounceTimerRef.current) return;
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      const toSave = latestDesiredRef.current;
      if (toSave && currentUserIdRef.current) {
        updatePrefsRef.current.mutate({
          sidebarConfig: serializeSidebarConfig(toSave),
        });
      }
    };
    // Intentionally empty: this cleanup must run only on true unmount,
    // not on every render, to avoid spurious flushes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -----------------------------------------------------------------
  // 7️⃣  Return the public API
  // -----------------------------------------------------------------
  return {
    config,
    isLoading: prefsLoading && !!userId,
    isSaving,
    hasError,
    updateConfig,
    retrySave,
    resetConfig,
  };
}
