import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isCategoryExpanded,
  toggleCategoryExpansion,
  type CategoryExpansion,
} from "../client/src/lib/sidebar-expand";

test("categories default to expanded", () => {
  const state: CategoryExpansion = {};
  for (const id of ["trackers", "wellness", "growth", "insights", "support", "app"]) {
    assert.equal(isCategoryExpanded(state, id), true, id);
  }
});

test("toggling a category collapses it and toggling again expands it", () => {
  const opened: CategoryExpansion = {};
  const closed = toggleCategoryExpansion(opened, "trackers");
  assert.equal(isCategoryExpanded(closed, "trackers"), false);

  const reopened = toggleCategoryExpansion(closed, "trackers");
  assert.equal(isCategoryExpanded(reopened, "trackers"), true);
});

test("collapse is honoured on an active route because activity is not an input", () => {
  // The previous implementation combined this state with `trackerActive`,
  // forcing the group open on every tracker route. This module has no such
  // input, so a collapsed group stays collapsed regardless of the route.
  let state: CategoryExpansion = {};
  state = toggleCategoryExpansion(state, "trackers");
  assert.equal(isCategoryExpanded(state, "trackers"), false);

  // Simulate repeated renders / route changes: the same state stays collapsed.
  for (let i = 0; i < 5; i += 1) {
    assert.equal(isCategoryExpanded(state, "trackers"), false);
  }
});

test("toggling one category does not change another", () => {
  const state = toggleCategoryExpansion({}, "wellness");
  assert.equal(isCategoryExpanded(state, "wellness"), false);
  assert.equal(isCategoryExpanded(state, "trackers"), true);
  assert.equal(isCategoryExpanded(state, "growth"), true);
});

test("toggle returns a new object and never mutates the input", () => {
  const input: CategoryExpansion = { trackers: false };
  const output = toggleCategoryExpansion(input, "trackers");

  assert.notEqual(output, input);
  assert.equal(input.trackers, false, "input must not be mutated");
  assert.equal(output.trackers, true);
});
