/**
 * TalkEasy v6.6.0 — Phase 1 (performance) regression guards.
 *
 * The repo has no browser/DOM harness, so these are source-level checks for the
 * loading-performance contracts introduced in this phase. They complement the
 * production build: if someone re-adds a static page import, a render-blocking
 * font list, or an extra database round-trip on the autosave path, the suite
 * fails before a bundle-size regression ships.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf-8");

test("routes are code-split with React.lazy instead of one eager page import", () => {
  const app = read("client/src/App.tsx");

  // Split pages (a representative sample across the route table).
  for (const page of ["Landing", "Dashboard", "Chatbot", "Settings", "Trends30Days", "TalkEasyLab"]) {
    assert.match(
      app,
      new RegExp(`const ${page} = lazy\\(\\(\\) => import\\("@/pages/${page}"\\)\\)`),
      `${page} should be loaded through React.lazy`,
    );
    assert.doesNotMatch(
      app,
      new RegExp(`import ${page} from "@/pages/${page}"`),
      `${page} must not be imported eagerly`,
    );
  }

  // A fallback must exist so a suspending route keeps the shell on screen.
  assert.match(app, /<Suspense fallback=/);
});

test("signed-out fallbacks are split out of the initial bundle", () => {
  const protectedRoute = read("client/src/components/ProtectedRoute.tsx");

  assert.match(protectedRoute, /const Landing = lazy\(\(\) => import\("@\/pages\/Landing"\)\)/);
  assert.match(protectedRoute, /const SetupProfile = lazy\(\(\) => import\("@\/pages\/SetupProfile"\)\)/);
  assert.match(protectedRoute, /<Suspense fallback=/);
});

test("vendor libraries are grouped into long-lived chunks", () => {
  const config = read("vite.config.ts");

  assert.match(config, /manualChunks/);
  for (const chunk of ["vendor-react", "vendor-radix", "vendor-query", "vendor-icons"]) {
    assert.match(config, new RegExp(chunk), `missing ${chunk} chunk`);
  }

  // Charts must stay behind their lazy routes. A named chart chunk used to
  // leak a shared helper into the entry graph, pulling ~420 kB into first load.
  assert.doesNotMatch(config, /return "vendor-charts"/);
});

test("the HTML shell only requests the two fonts the design system uses", () => {
  const html = read("client/index.html");

  assert.match(html, /family=DM\+Sans/);
  assert.match(html, /family=Outfit/);
  for (const unused of [
    "Architects\\+Daughter",
    "Fira\\+Code",
    "Geist",
    "IBM\\+Plex",
    "Montserrat",
    "Playfair\\+Display",
    "Poppins",
    "Space\\+Grotesk",
  ]) {
    assert.doesNotMatch(html, new RegExp(unused), `unused font family ${unused} is still requested`);
  }
});

test("fonts are not loaded a second time through a blocking CSS @import", () => {
  const css = read("client/src/index.css");

  assert.doesNotMatch(css, /@import url\('https:\/\/fonts\.googleapis\.com/);
  assert.match(css, /--font-sans: 'DM Sans', sans-serif;/);
  assert.match(css, /--font-display: 'Outfit', sans-serif;/);
});

test("hashed assets are cached immutably while the HTML shell stays revalidated", () => {
  const staticServer = read("server/static.ts");

  assert.match(staticServer, /immutable: true/);
  assert.match(staticServer, /maxAge: "1y"/);
  assert.match(staticServer, /res\.setHeader\("Cache-Control", "no-cache"\)/);
});

test("preferences autosave returns the written row without a follow-up select", () => {
  const routes = read("server/routes.ts");

  assert.match(
    routes,
    /insert\(userPreferences\)[\s\S]{0,160}?\.onConflictDoUpdate\([\s\S]{0,160}?\.returning\(\)/,
  );
  assert.match(routes, /\.onConflictDoUpdate\(\{ target: userPreferences\.userId, set: payload \}\)/);
  assert.doesNotMatch(routes, /const \[updated\] = await db\.select\(\)\.from\(userPreferences\)/);
});

test("the sidebar rebuilds its navigation tree only when inputs change", () => {
  const sidebar = read("client/src/components/Sidebar.tsx");

  // The expensive work (build + filter + sort) must be memoised, not rerun on
  // every render.
  assert.match(sidebar, /const navCategories = useMemo\(\(\) => getNavCategories\(t\), \[t\]\)/);
  assert.match(sidebar, /const visibleNavCategories = useMemo\(/);
  // The rendered tree reads the memoised value instead of calling the builder.
  assert.match(sidebar, /visibleNavCategories\.map\(\(category\) =>/);
  assert.doesNotMatch(sidebar, /const navCategories = getNavCategories\(t\);/);
});

test("the AI service probes /api/tags once per message window", () => {
  const ai = read("server/ai-service.ts");

  assert.match(ai, /HEALTH_PROBE_TTL_MS/);
  assert.match(ai, /private async probeModels\(\)/);
  assert.equal(
    (ai.match(/baseUrl\}\/api\/tags/g) ?? []).length,
    1,
    "health + model checks must share a single /api/tags probe",
  );
});

test("only English ships eagerly; other languages load as separate chunks", () => {
  const translations = read("client/src/i18n/translations.ts");
  const context = read("client/src/i18n/LanguageContext.tsx");

  // No eager dictionary imports (they were ~400 kB of source in the entry).
  for (const lang of [
    "hindi",
    "urdu",
    "marathi",
    "tamil",
    "telugu",
    "malayalam",
    "kannada",
    "bengali",
    "gujarati",
  ]) {
    assert.doesNotMatch(
      translations,
      new RegExp(`import\\s+\\{[^}]*\\}\\s+from\\s+["']\\.\\/lang\\/${lang}["']`),
      `${lang} must not be imported eagerly`,
    );
    assert.match(
      translations,
      new RegExp(`import\\(["']\\.\\/lang\\/${lang}["']\\)`),
      `${lang} should be a dynamic import`,
    );
  }

  assert.match(translations, /export async function loadTranslations/);
  assert.match(context, /loadTranslations\(language\)/);
  // `t` must be stable so memoised consumers do not rebuild every render.
  assert.match(context, /const t = useCallback\(/);
});
