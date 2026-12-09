import { test } from "node:test";
import assert from "node:assert/strict";
import { captureSave, shouldDiscard } from "../client/src/lib/sidebar-ownership";

// All shouldDiscard tests build a proper SaveSnapshot via captureSave() and
// then call shouldDiscard(snapshot, currentUserId, currentGeneration,
// activeRequestId), matching the actual function signature.

// ── 1. Stale generation is discarded ────────────────────────────────────────
test("shouldDiscard returns true when generation is stale", () => {
  const snap = captureSave("u1", 1, 0);
  // current generation has moved on to 2
  assert.equal(shouldDiscard(snap, "u1", 2, 0), true);
});

// ── 2. Account mismatch is discarded ────────────────────────────────────────
test("shouldDiscard returns true when userId differs", () => {
  const snap = captureSave("u1", 1, 0);
  // current user is now "u2"
  assert.equal(shouldDiscard(snap, "u2", 1, 0), true);
});

// ── 3. Matching snapshot is kept ────────────────────────────────────────────
test("shouldDiscard returns false when generation, userId and requestId all match", () => {
  const snap = captureSave("u1", 1, 0);
  assert.equal(shouldDiscard(snap, "u1", 1, 0), false);
});

// ── 4. Both generation and userId differ — still discarded ──────────────────
test("shouldDiscard returns true when both generation and userId differ", () => {
  const snap = captureSave("u1", 1, 0);
  assert.equal(shouldDiscard(snap, "u2", 2, 0), true);
});

// ── 5. Zero/null baseline — matching snapshots are kept ─────────────────────
test("shouldDiscard returns false for generation 0 and null userId when both match", () => {
  const snap = captureSave(null, 0, 0);
  assert.equal(shouldDiscard(snap, null, 0, 0), false);
});

// ── 6. Stale request ID is discarded (newer save became active) ──────────────
test("shouldDiscard returns true when activeRequestId is newer than snapshot", () => {
  const snap = captureSave("u1", 1, 0);
  // A newer save started (ID 1) while this callback was in-flight
  assert.equal(shouldDiscard(snap, "u1", 1, 1), true);
});

// ── 7. captureSave records userId, generation, and requestId ─────────────────
test("captureSave records userId, generation and requestId", () => {
  const snap = captureSave("u1", 3, 42);
  assert.equal(snap.userId, "u1");
  assert.equal(snap.generation, 3);
  assert.equal(snap.requestId, 42);
});
