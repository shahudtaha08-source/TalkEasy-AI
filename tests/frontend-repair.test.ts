/**
 * Source-level regression guards for the v6.5 frontend repair batch.
 *
 * The project has no DOM/browser test harness, so these checks verify the
 * contracts that caused the reported bugs (fallback configs, optimistic
 * updates, button types, token refresh, custom-colour controls). They are
 * intentionally not a substitute for manual browser verification.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf-8");

function assertAllButtonsHaveType(source: string, allowSubmit = false) {
  const allowed = allowSubmit ? 'button|submit|reset' : 'button';
  const re = new RegExp(`<button(?![^>]*type="(?:${allowed})")[^>]*>`, "g");
  const offenders = source.match(re) ?? [];
  assert.deepEqual(offenders, [], `buttons missing an explicit type: ${offenders.join("\n")}`);
}

for (const [name, file] of [
  ["Dashboard", "client/src/components/DashboardCustomizer.tsx"],
  ["Sidebar", "client/src/components/SidebarCustomizer.tsx"],
] as const) {
  test(`${name} customizer actions cannot submit the Settings profile form`, () => {
    const source = read(file);
    assertAllButtonsHaveType(source);
    assert.match(source, /<Button type="button" variant="outline"/);
  });
}

test("Settings custom-colour and sidebar retry buttons cannot submit the form", () => {
  const source = read("client/src/pages/Settings.tsx");
  assertAllButtonsHaveType(source, true);
  assert.match(source, /onClick=\{retrySave\}/);
  // The only submit button is the profile save button.
  const submitButtons = source.match(/type="submit"/g) ?? [];
  assert.equal(submitButtons.length, 1);
});

test("sidebar config falls back to the real default config instead of an empty list", () => {
  const source = read("client/src/hooks/use-sidebar-config.ts");

  assert.match(source, /DEFAULT_SIDEBAR_CONFIG/);
  assert.match(source, /serverConfig \?\? cloneDefaultConfig\(\)/);
  assert.doesNotMatch(source, /visible:\s*\[\]/);
  assert.match(source, /visible: \[\.\.\.DEFAULT_SIDEBAR_CONFIG\.visible\]/);
});

test("sidebar config is shared through the preferences query cache", () => {
  const source = read("client/src/hooks/use-sidebar-config.ts");

  assert.match(source, /queryClient\.setQueryData\(userPreferencesQueryKey\(userId\)/);
  assert.match(source, /hasLocalEditsRef/);
  assert.match(source, /sidebarConfig: serializeSidebarConfig\(newConfig\)/);
  assert.match(source, /prefs\?\.sidebarConfig !== desiredJson/);
});

test("dashboard layout is local-first and optimistically mirrored to the cache", () => {
  const source = read("client/src/pages/Dashboard.tsx");

  assert.match(source, /const \[layout, setLayout\] = useState<DashboardLayout>\(serverLayout\)/);
  assert.match(source, /setLayout\(newLayout\)/);
  assert.match(source, /queryClient\.setQueryData\(userPreferencesQueryKey\(user\.id\)/);
  assert.match(source, /dashboardLayout: serializeDashboardLayout\(newLayout\)/);
  assert.match(source, /saveTimerRef/);
  assert.match(source, /Retry saving layout/);
  // The old direct-from-prefs derivation must be gone.
  assert.doesNotMatch(source, /const layout: DashboardLayout = useMemo/);
});

test("theme hook uses the shared external store and hydrates only untouched fields", () => {
  const source = read("client/src/hooks/use-theme.ts");

  assert.match(source, /useSyncExternalStore/);
  assert.match(source, /hydrateThemeFromServer/);
  assert.match(source, /setCustomColor/);
  assert.match(source, /resetCustomColors/);
  assert.match(source, /clearUserPreferenceCache/);
  // A colour change followed by immediate navigation is flushed, but only
  // while the same account is still current.
  assert.match(source, /pendingColorSavesRef/);
  assert.match(source, /updatePrefsRef\.current\.mutate\(body/);
  assert.match(source, /const stillCurrent = userIdRef\.current === userId/);
});

test("preference writes are serialised and authenticated requests refresh tokens", () => {
  const preferences = read("client/src/hooks/use-user-preferences.ts");

  assert.match(preferences, /fetchWithAuth/);
  assert.match(preferences, /enqueueSerial\(`user-preferences:\$\{userId \?\? "anonymous"\}`/);
  assert.match(preferences, /talkeasy_demo_preferences/);
  assert.match(preferences, /isDemoMode\(\)/);

  const user = read("client/src/hooks/use-user.ts");
  assert.match(user, /fetchWithAuth/);

  const api = read("client/src/lib/api-client.ts");
  assert.match(api, /\/api\/auth\/refresh/);
  assert.match(api, /status === 401/);
});

test("settings exposes custom accent/background/surface controls with fallbacks", () => {
  const source = read("client/src/pages/Settings.tsx");

  assert.match(source, /CustomColorField/);
  assert.match(source, /customColors/);
  assert.match(source, /setCustomColor/);
  assert.match(source, /resetCustomColors/);
  assert.match(source, /CUSTOM_COLOR_FALLBACKS/);
  assert.match(source, /normalizeHexColor/);
  assert.match(source, /pickReadableForeground/);
  assert.match(source, /contrastRatio/);
});

test("core UI uses semantic primary accents instead of hard-coded teal", () => {
  const coreFiles = [
    "client/src/components/Sidebar.tsx",
    "client/src/components/Layout.tsx",
    "client/src/components/ProtectedRoute.tsx",
    "client/src/components/GlobalSearch.tsx",
    "client/src/components/InstallApp.tsx",
    "client/src/components/NotificationPreferences.tsx",
    "client/src/components/ReleaseNotes.tsx",
    "client/src/components/TalkEasyLogo.tsx",
    "client/src/components/SidebarCustomizer.tsx",
    "client/src/components/DashboardCustomizer.tsx",
    "client/src/pages/Dashboard.tsx",
    "client/src/pages/Settings.tsx",
  ];

  for (const file of coreFiles) {
    const source = read(file);
    assert.doesNotMatch(source, /teal-/, `${file} still contains a hard-coded teal accent class`);
  }
});
