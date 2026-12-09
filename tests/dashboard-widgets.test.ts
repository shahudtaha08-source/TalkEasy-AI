/**
 * Regression guards for dashboard widget coverage.
 *
 * The customizer previously exposed only the original eight widgets. Sleep,
 * water and a 30-day mood summary are now available and use real user records
 * (empty states when there is no data). Wearable metrics remain excluded
 * because the app has no verified device feed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  DASHBOARD_WIDGET_IDS,
  DEFAULT_DASHBOARD_LAYOUT,
  parseDashboardLayout,
} from "../shared/dashboard-layout";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf-8");

const NEW_WIDGETS = ["sleep-summary", "water-summary", "mood-trend-30"] as const;

test("dashboard allowlist includes the health and 30-day widgets", () => {
  for (const id of NEW_WIDGETS) {
    assert.ok((DASHBOARD_WIDGET_IDS as readonly string[]).includes(id), `missing ${id}`);
    assert.ok(DEFAULT_DASHBOARD_LAYOUT.widgets.includes(id), `default layout missing ${id}`);
  }
});

test("existing saved layouts receive newly added widgets", () => {
  const layout = parseDashboardLayout(
    JSON.stringify({ version: 1, widgets: ["chat-cta"], hidden: [] }),
  );
  for (const id of NEW_WIDGETS) {
    assert.ok(layout.widgets.includes(id), `parse did not add ${id}`);
  }
});

test("the customizer labels every known widget", () => {
  const source = read("client/src/components/DashboardCustomizer.tsx");
  for (const id of DASHBOARD_WIDGET_IDS) {
    assert.match(source, new RegExp(`"${id}":`), `customizer label missing for ${id}`);
  }
});

test("the dashboard renders every known widget with a real or empty state", () => {
  const source = read("client/src/pages/Dashboard.tsx");
  for (const id of DASHBOARD_WIDGET_IDS) {
    assert.match(source, new RegExp(`case "${id}":`), `dashboard renderer missing for ${id}`);
  }
  assert.match(source, /useSleep\(\)/);
  assert.match(source, /useWater\(\)/);
  // No fabricated wearable feed was added.
  assert.doesNotMatch(source, /case "wearable/);
});
