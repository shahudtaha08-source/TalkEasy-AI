/**
 * State-level tests for the shared theme store.
 *
 * These exercise hydration, touched-field protection, account switching and
 * custom-colour normalisation without requiring a DOM. `updateThemePreferences`
 * skips localStorage/document work when `window`/`document` are unavailable.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getThemeSnapshot,
  hasHydratedTheme,
  hydrateThemeFromServer,
  isThemeValue,
  markThemeHydrated,
  resetThemeUserScope,
  resolveTheme,
  setCustomThemeField,
  updateThemePreferences,
} from "../client/src/lib/theme-store";

function resetStoreFor(userId: string) {
  resetThemeUserScope(userId);
  updateThemePreferences(
    {
      theme: "system",
      palette: "teal",
      accentColor: null,
      backgroundColor: null,
      surfaceColor: null,
    },
    { markTouched: false },
  );
}

test("isThemeValue accepts only the three supported theme values", () => {
  assert.equal(isThemeValue("light"), true);
  assert.equal(isThemeValue("dark"), true);
  assert.equal(isThemeValue("system"), true);
  assert.equal(isThemeValue("neon"), false);
  assert.equal(isThemeValue(null), false);
  assert.equal(isThemeValue(undefined), false);
});

test("resolveTheme falls back to the light theme without a browser window", () => {
  assert.equal(resolveTheme("light"), "light");
  assert.equal(resolveTheme("dark"), "dark");
  assert.equal(resolveTheme("system"), "light");
});

test("server hydration applies values the user has not touched", () => {
  resetStoreFor("theme-hydrate-user");

  hydrateThemeFromServer("theme-hydrate-user", {
    theme: "dark",
    accentPalette: "purple",
    accentColor: "#ABCDEF",
    backgroundColor: "#101010",
    surfaceColor: "#202020",
  });

  const state = getThemeSnapshot();
  assert.equal(state.theme, "dark");
  assert.equal(state.palette, "purple");
  assert.equal(state.accentColor, "#abcdef");
  assert.equal(state.backgroundColor, "#101010");
  assert.equal(state.surfaceColor, "#202020");
  assert.equal(hasHydratedTheme("theme-hydrate-user"), true);
});

test("server hydration does not overwrite fields touched before the response", () => {
  resetStoreFor("theme-touched-user");

  updateThemePreferences({ theme: "dark", palette: "blue", accentColor: "#123456" });
  hydrateThemeFromServer("theme-touched-user", {
    theme: "light",
    accentPalette: "rose",
    accentColor: "#abcdef",
    backgroundColor: "#000000",
    surfaceColor: "#ffffff",
  });

  const state = getThemeSnapshot();
  // Touched before hydration: preserved.
  assert.equal(state.theme, "dark");
  assert.equal(state.palette, "blue");
  assert.equal(state.accentColor, "#123456");
  // Untouched: hydrated from the server.
  assert.equal(state.backgroundColor, "#000000");
  assert.equal(state.surfaceColor, "#ffffff");
});

test("server hydration runs only once per user", () => {
  resetStoreFor("theme-once-user");

  hydrateThemeFromServer("theme-once-user", {
    theme: "light",
    accentPalette: "green",
    accentColor: null,
    backgroundColor: null,
    surfaceColor: null,
  });
  hydrateThemeFromServer("theme-once-user", {
    theme: "dark",
    accentPalette: "amber",
    accentColor: "#ff0000",
    backgroundColor: "#000000",
    surfaceColor: "#ffffff",
  });

  const state = getThemeSnapshot();
  assert.equal(state.theme, "light");
  assert.equal(state.palette, "green");
  assert.equal(state.accentColor, null);
});

test("invalid server preference values are ignored", () => {
  resetStoreFor("theme-invalid-user");

  hydrateThemeFromServer("theme-invalid-user", {
    theme: "neon",
    accentPalette: "magenta",
    accentColor: "not-a-colour",
    backgroundColor: "#12345",
    surfaceColor: "",
  });

  const state = getThemeSnapshot();
  assert.equal(state.theme, "system");
  assert.equal(state.palette, "teal");
  assert.equal(state.accentColor, null);
  assert.equal(state.backgroundColor, null);
  assert.equal(state.surfaceColor, null);
});

test("null server preferences neither hydrate nor mark the user as hydrated", () => {
  resetStoreFor("theme-null-user");

  hydrateThemeFromServer("theme-null-user", null);
  assert.equal(hasHydratedTheme("theme-null-user"), false);

  markThemeHydrated("theme-null-user");
  assert.equal(hasHydratedTheme("theme-null-user"), true);
});

test("account switch resets hydration and touched-field guards", () => {
  resetStoreFor("theme-user-a");
  updateThemePreferences({ theme: "dark" });
  markThemeHydrated("theme-user-a");
  assert.equal(hasHydratedTheme("theme-user-a"), true);

  resetThemeUserScope("theme-user-b");
  assert.equal(hasHydratedTheme("theme-user-a"), false);
  assert.equal(hasHydratedTheme("theme-user-b"), false);

  hydrateThemeFromServer("theme-user-b", {
    theme: "light",
    accentPalette: "rose",
    accentColor: null,
    backgroundColor: null,
    surfaceColor: null,
  });

  const state = getThemeSnapshot();
  assert.equal(state.theme, "light");
  assert.equal(state.palette, "rose");
});

test("setCustomThemeField normalises hex values and clears invalid ones", () => {
  resetStoreFor("theme-colour-user");

  setCustomThemeField("accentColor", "#ABCDEF");
  assert.equal(getThemeSnapshot().accentColor, "#abcdef");

  setCustomThemeField("accentColor", "nope");
  assert.equal(getThemeSnapshot().accentColor, null);

  setCustomThemeField("backgroundColor", "#fff");
  assert.equal(getThemeSnapshot().backgroundColor, "#ffffff");
});
