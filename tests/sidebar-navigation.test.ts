/**
 * Regression guards for TalkEasy v6.6.0 sidebar navigation.
 *
 * Source-level checks: verify Dashboard uses a real navigable link and
 * Trackers uses an expandable submenu. They do not prove runtime browser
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
  assert.match(sidebar, /aria-controls="sidebar-trackers-submenu"/);
  assert.match(sidebar, /id="sidebar-trackers-submenu"/);
  assert.match(sidebar, /onClick=\{toggleTrackers\}/);
  // Submenu renders real tracker links.
  assert.match(sidebar, /renderNavLink\(item,\s*isRouteActive\(item\.href\)\)/);
});

test("active tracker routes keep the Trackers parent active/expanded", () => {
  const sidebar = read("client/src/components/Sidebar.tsx");

  assert.match(sidebar, /const trackerActive = Boolean\(/);
  assert.match(sidebar, /isRouteActive\(item\.href\)/);
  assert.match(sidebar, /expandedGroups\.trackers !== false \|\| trackerActive/);
  assert.match(sidebar, /if \(trackerActive && isOpen\) return previous;/);
});

test("Dashboard route remains registered", () => {
  const app = read("client/src/App.tsx");

  assert.match(app, /<Route path="\/dashboard">/);
  assert.match(app, /<Layout><Page><Dashboard \/><\/Page><\/Layout>/);
});
