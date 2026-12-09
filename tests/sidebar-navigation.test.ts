/**
 * Regression guards for TalkEasy sidebar navigation.
 *
 * Source-level checks: verify Dashboard uses a real navigable link, every
 * category header is an accessible collapsible control, and collapsing is
 * honoured even on an active route. They do not prove runtime browser
 * navigation or animation behavior.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf-8");

test("Dashboard is a direct navigable link to /dashboard", () => {
  const sidebar = read("client/src/components/Sidebar.tsx");

  // Dashboard must be rendered as a real Link target, not only a visual label.
  assert.match(sidebar, /href="\/dashboard"/);
  assert.match(sidebar, /data-testid="sidebar-dashboard"/);
  assert.match(sidebar, /renderNavLink\(dashboardItem,\s*isRouteActive\("\/dashboard",\s*true\)\)/);
  // Navigation closes the mobile drawer without blocking route changes.
  assert.match(sidebar, /onClick=\{handleNavigate\}/);
});

test("Trackers is an expandable parent with a direct submenu", () => {
  const sidebar = read("client/src/components/Sidebar.tsx");

  assert.match(sidebar, /id: "trackers"/);
  assert.match(sidebar, /expandable: true/);
  assert.match(sidebar, /aria-expanded=\{isExpanded\}/);
  assert.match(sidebar, /aria-controls=\{submenuId\}/);
  assert.match(sidebar, /"sidebar-trackers-submenu"/);
  assert.match(sidebar, /onClick=\{\(\) => toggleCategory\(category\.id\)\}/);
  // Submenu renders real tracker links.
  assert.match(sidebar, /renderNavLink\(item,\s*isRouteActive\(item\.href\)\)/);
});

test("collapsing a category is honoured even when one of its routes is active", () => {
  const sidebar = read("client/src/components/Sidebar.tsx");

  assert.match(sidebar, /const isCategoryExpanded = useCallback\(/);
  assert.match(sidebar, /const toggleCategory = useCallback\(/);
  assert.match(sidebar, /isCategoryExpandedState\(expandedGroups, categoryId\)/);
  assert.match(sidebar, /toggleCategoryExpansion\(previous, categoryId\)/);
  // The old active-route lock and rail-expansion side effect must be gone.
  assert.doesNotMatch(sidebar, /trackerActive && isOpen/);
  assert.doesNotMatch(sidebar, /trackersExpanded/);
  assert.doesNotMatch(sidebar, /onToggleCollapse\?\.\(\)/);
});

test("the expand/collapse transition is a pure, runtime-tested module", () => {
  const module = read("client/src/lib/sidebar-expand.ts");

  assert.match(module, /export function isCategoryExpanded/);
  assert.match(module, /export function toggleCategoryExpansion/);
  assert.match(module, /state\[categoryId\] !== false/);
  // Route activity is intentionally not a parameter, so it cannot reopen a group.
  assert.match(
    module,
    /export function isCategoryExpanded\(state: CategoryExpansion, categoryId: string\): boolean/,
  );
  assert.match(
    module,
    /export function toggleCategoryExpansion\(\s*state: CategoryExpansion,\s*categoryId: string,\s*\): CategoryExpansion/,
  );
});

test("every category header is an accessible collapsible control", () => {
  const sidebar = read("client/src/components/Sidebar.tsx");

  // Section labels must not be inert headings.
  assert.doesNotMatch(sidebar, /<h3[\s>]/);
  assert.match(sidebar, /onClick=\{\(\) => toggleCategory\(category\.id\)\}/);
  assert.match(sidebar, /aria-expanded=\{isExpanded\}/);
  assert.match(sidebar, /aria-controls=\{submenuId\}/);
  // A collapsed rail toggles its icon-only submenu instead of expanding itself.
  assert.match(sidebar, /const iconOnlyRail = collapsed && !isDrawer/);
});

test("Dashboard route remains registered", () => {
  const app = read("client/src/App.tsx");

  assert.match(app, /<Route path="\/dashboard">/);
  assert.match(app, /<Layout><Page><Dashboard \/><\/Page><\/Layout>/);
});
