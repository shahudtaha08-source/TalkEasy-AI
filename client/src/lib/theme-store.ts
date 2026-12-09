/**
 * TalkEasy v6.5 — Shared theme store.
 *
 * The theme used to be local state inside every `useTheme()` call. That meant
 * `ThemeInitializer` and the Settings screen held independent copies: a change
 * made in Settings was not visible to other hook instances, and a late
 * hydration response could overwrite a change the user had just made.
 *
 * This module is a tiny external store (consumed with `useSyncExternalStore`)
 * so every hook instance reads the same theme/palette/custom-colour values.
 * It also remembers which fields the user has touched since login so initial
 * server hydration cannot clobber a just-made choice.
 */

import {
  applyPalette,
  isAccentPalette,
  readStoredPalette,
  type AccentPalette,
} from "./color-palettes";
import {
  applyCustomColorVariables,
  normalizeHexColor,
  readStoredCustomColors,
  writeStoredCustomColors,
  type CustomColorKey,
  type CustomColorPreferences,
} from "./custom-colors";

export type Theme = "light" | "dark" | "system";
export type EffectiveTheme = "light" | "dark";

export interface ThemePreferences extends CustomColorPreferences {
  theme: Theme;
  palette: AccentPalette;
}

export interface ServerThemePreferences {
  theme?: string | null;
  accentPalette?: string | null;
  accentColor?: string | null;
  backgroundColor?: string | null;
  surfaceColor?: string | null;
}

const THEME_KEY = "talkeasy_theme";

export function isThemeValue(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

export function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "system";
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (isThemeValue(raw)) return raw;
  } catch {
    /* storage unavailable — fall back to system */
  }
  return "system";
}

export function resolveTheme(stored: Theme): EffectiveTheme {
  if (stored === "system") {
    if (typeof window === "undefined") return "light";
    try {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch {
      return "light";
    }
  }
  return stored;
}

function initialPreferences(): ThemePreferences {
  const custom = readStoredCustomColors();
  return {
    theme: readStoredTheme(),
    palette: readStoredPalette(),
    accentColor: custom.accentColor,
    backgroundColor: custom.backgroundColor,
    surfaceColor: custom.surfaceColor,
  };
}

let state: ThemePreferences = initialPreferences();
const listeners = new Set<() => void>();

// Account/hydration bookkeeping. These are intentionally module-level so all
// useTheme instances agree on whether the current user has hydrated.
let currentUserId: string | null = null;
let hydratedUserId: string | null = null;
const touchedFields = new Set<keyof ThemePreferences>();

export function getThemeSnapshot(): ThemePreferences {
  return state;
}

export function getServerThemeSnapshot(): ThemePreferences {
  return state;
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function applyThemePreferences(preferences: ThemePreferences = state): EffectiveTheme {
  const effective = resolveTheme(preferences.theme);
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.setAttribute("data-theme", effective);
    root.classList.toggle("dark", effective === "dark");
    root.classList.toggle("theme-light", effective === "light");
    applyPalette(preferences.palette);
    applyCustomColorVariables(preferences, effective);
  }
  return effective;
}

function persistPreferences(patch: Partial<ThemePreferences>): void {
  if (typeof window === "undefined") return;
  try {
    if (patch.theme !== undefined) localStorage.setItem(THEME_KEY, patch.theme);
    if (patch.palette !== undefined) localStorage.setItem("talkeasy_palette", patch.palette);
  } catch {
    /* storage unavailable — in-memory state still works for this page */
  }
  if (
    patch.accentColor !== undefined ||
    patch.backgroundColor !== undefined ||
    patch.surfaceColor !== undefined
  ) {
    writeStoredCustomColors(state);
  }
}

export function updateThemePreferences(
  patch: Partial<ThemePreferences>,
  options: { markTouched?: boolean } = {},
): void {
  const { markTouched = true } = options;
  state = { ...state, ...patch };
  if (markTouched) {
    for (const key of Object.keys(patch) as (keyof ThemePreferences)[]) {
      touchedFields.add(key);
    }
  }
  persistPreferences(patch);
  applyThemePreferences(state);
  listeners.forEach((listener) => listener());
}

export function isThemeFieldTouched(field: keyof ThemePreferences): boolean {
  return touchedFields.has(field);
}

export function hasHydratedTheme(userId: string | null): boolean {
  return userId !== null && hydratedUserId === userId;
}

export function markThemeHydrated(userId: string | null): void {
  if (userId !== null) hydratedUserId = userId;
}

/**
 * Call whenever the authenticated user changes. Resets the hydration guard
 * (so the next account can load its own prefs) and the touched-field set (so
 * a new account's server values are allowed to replace the old account's).
 */
export function resetThemeUserScope(userId: string | null): void {
  if (userId === currentUserId) return;
  currentUserId = userId;
  hydratedUserId = null;
  touchedFields.clear();
}

/**
 * Applies server preferences once per user, while preserving any field the
 * user changed locally before the response arrived.
 */
export function hydrateThemeFromServer(
  userId: string,
  server: ServerThemePreferences | null | undefined,
): void {
  if (!server || hasHydratedTheme(userId)) return;

  const patch: Partial<ThemePreferences> = {};
  if (!isThemeFieldTouched("theme") && isThemeValue(server.theme)) {
    patch.theme = server.theme;
  }
  if (!isThemeFieldTouched("palette") && isAccentPalette(server.accentPalette)) {
    patch.palette = server.accentPalette;
  }
  if (!isThemeFieldTouched("accentColor")) {
    patch.accentColor = normalizeHexColor(server.accentColor);
  }
  if (!isThemeFieldTouched("backgroundColor")) {
    patch.backgroundColor = normalizeHexColor(server.backgroundColor);
  }
  if (!isThemeFieldTouched("surfaceColor")) {
    patch.surfaceColor = normalizeHexColor(server.surfaceColor);
  }

  if (Object.keys(patch).length > 0) {
    updateThemePreferences(patch, { markTouched: false });
  }
  markThemeHydrated(userId);
}

export function setCustomThemeField(
  key: CustomColorKey,
  value: string | null,
): void {
  updateThemePreferences({ [key]: normalizeHexColor(value) } as Partial<ThemePreferences>);
}

// Apply the stored theme synchronously when this module loads. This is the
// earliest browser-side point at which the app can set `data-theme`, so it
// avoids a flash of the wrong theme before React's first paint.
if (typeof document !== "undefined") {
  applyThemePreferences(state);
}
