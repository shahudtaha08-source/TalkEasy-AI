/**
 * TalkEasy v6.5 — Request lifecycle pure-logic tests.
 *
 * Tests the ownership and request-ID machinery directly (allocateRequestId,
 * resetRequestId, captureSave, shouldDiscard).  These are the pure functions
 * that back the hook's single-flight save semantics.
 *
 * SCOPE LIMITATION: useSidebarConfig is a React hook and cannot be exercised
 * here without a DOM/JSDOM environment.  The hook-level integration (debounce
 * sequencing, pending-queue drain, React state transitions) requires a Vitest
 * + JSDOM setup that is not part of this project's current test runner
 * (`node --import tsx --test`).  Hook integration should be added to a
 * separate vitest suite when that environment is introduced.
 */
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  allocateRequestId,
  resetRequestId,
} from "../client/src/lib/request-id";
import {
  captureSave,
  shouldDiscard,
  isAccountMismatch,
  isStaleGeneration,
  isStaleRequest,
} from "../client/src/lib/sidebar-ownership";

// Reset the allocator before every test so IDs are predictable.
beforeEach(() => {
  resetRequestId();
});

// ── Allocator basics ─────────────────────────────────────────────────────────

describe("allocateRequestId", () => {
  test("first allocation returns 0", () => {
    assert.equal(allocateRequestId(), 0);
  });

  test("each call returns a strictly higher ID", () => {
    const a = allocateRequestId();
    const b = allocateRequestId();
    const c = allocateRequestId();
    assert.ok(b > a, "second ID must be greater than first");
    assert.ok(c > b, "third ID must be greater than second");
  });

  test("IDs are unique across many allocations", () => {
    const ids = Array.from({ length: 50 }, () => allocateRequestId());
    const unique = new Set(ids);
    assert.equal(unique.size, ids.length, "all allocated IDs must be unique");
  });

  test("resetRequestId restarts the sequence at 0", () => {
    allocateRequestId(); // 0
    allocateRequestId(); // 1
    resetRequestId();
    assert.equal(allocateRequestId(), 0);
  });
});

// ── captureSave ──────────────────────────────────────────────────────────────

describe("captureSave", () => {
  test("records userId, generation, and requestId immutably", () => {
    const id = allocateRequestId();
    const snap = captureSave("alice", 3, id);
    assert.equal(snap.userId, "alice");
    assert.equal(snap.generation, 3);
    assert.equal(snap.requestId, id);
  });

  test("accepts null userId (unauthenticated user)", () => {
    const snap = captureSave(null, 0, 0);
    assert.equal(snap.userId, null);
  });

  test("two saves with the same user and generation get different request IDs", () => {
    const id1 = allocateRequestId();
    const id2 = allocateRequestId();
    const snap1 = captureSave("alice", 1, id1);
    const snap2 = captureSave("alice", 1, id2);
    assert.notEqual(snap1.requestId, snap2.requestId);
  });
});

// ── Individual discard predicates ────────────────────────────────────────────

describe("isAccountMismatch", () => {
  test("returns true when saved userId differs from current", () => {
    const snap = captureSave("alice", 1, 0);
    assert.equal(isAccountMismatch(snap, "bob"), true);
  });

  test("returns false when userId is the same", () => {
    const snap = captureSave("alice", 1, 0);
    assert.equal(isAccountMismatch(snap, "alice"), false);
  });

  test("returns false when both are null (unauthenticated)", () => {
    const snap = captureSave(null, 0, 0);
    assert.equal(isAccountMismatch(snap, null), false);
  });
});

describe("isStaleGeneration", () => {
  test("returns true when current generation is ahead of snapshot", () => {
    const snap = captureSave("alice", 1, 0);
    assert.equal(isStaleGeneration(snap, 2), true);
  });

  test("returns false when generations match", () => {
    const snap = captureSave("alice", 2, 0);
    assert.equal(isStaleGeneration(snap, 2), false);
  });
});

describe("isStaleRequest", () => {
  test("returns true when active request ID is newer than snapshot", () => {
    const snap = captureSave("alice", 1, 0);
    // A second save became active (ID 1) while this callback was in-flight.
    assert.equal(isStaleRequest(snap, 1), true);
  });

  test("returns false when active request ID matches snapshot", () => {
    const id = allocateRequestId();
    const snap = captureSave("alice", 1, id);
    assert.equal(isStaleRequest(snap, id), false);
  });
});

// ── shouldDiscard — combined guard ───────────────────────────────────────────

describe("shouldDiscard", () => {
  test("returns false when all three dimensions match", () => {
    const id = allocateRequestId();
    const snap = captureSave("alice", 1, id);
    assert.equal(shouldDiscard(snap, "alice", 1, id), false);
  });

  test("returns true for account mismatch alone", () => {
    const id = allocateRequestId();
    const snap = captureSave("alice", 1, id);
    assert.equal(shouldDiscard(snap, "bob", 1, id), true);
  });

  test("returns true for stale generation alone", () => {
    const id = allocateRequestId();
    const snap = captureSave("alice", 1, id);
    assert.equal(shouldDiscard(snap, "alice", 2, id), true);
  });

  test("returns true for stale request ID alone", () => {
    const id1 = allocateRequestId();
    const id2 = allocateRequestId();
    const snap = captureSave("alice", 1, id1);
    // id2 is now the active request
    assert.equal(shouldDiscard(snap, "alice", 1, id2), true);
  });

  test("returns true when all three dimensions differ", () => {
    const id1 = allocateRequestId();
    const id2 = allocateRequestId();
    const snap = captureSave("alice", 1, id1);
    assert.equal(shouldDiscard(snap, "bob", 2, id2), true);
  });

  test("two sequential saves: first callback is stale once second is active", () => {
    // Simulate: save A starts (id=0), save B queues, A completes, B starts (id=1).
    // If for any reason A's callback fires *after* B has become active, it must
    // be discarded.
    const idA = allocateRequestId(); // 0
    const snapA = captureSave("alice", 1, idA);

    const idB = allocateRequestId(); // 1
    // B is now active
    const activeId = idB;

    // A's callback fires — it should be discarded because B is now active.
    assert.equal(shouldDiscard(snapA, "alice", 1, activeId), true);

    // B's own callback fires — it should NOT be discarded.
    const snapB = captureSave("alice", 1, idB);
    assert.equal(shouldDiscard(snapB, "alice", 1, activeId), false);
  });

  test("account switch: old callback cannot affect new account state", () => {
    const id = allocateRequestId();
    // Save captured under generation 1 / user alice.
    const snap = captureSave("alice", 1, id);
    // User switches; generation bumps to 2 and new user is bob.
    // activeRequestIdRef resets to -1.
    assert.equal(shouldDiscard(snap, "bob", 2, -1), true);
  });

  test("generation 0 / null user baseline — matching snapshot is kept", () => {
    const snap = captureSave(null, 0, 0);
    assert.equal(shouldDiscard(snap, null, 0, 0), false);
  });
});

// ── Request-ID counter never resets across account switches ──────────────────

describe("allocator is not reset on account switch", () => {
  test("IDs keep growing after simulated account switch", () => {
    const before = allocateRequestId(); // 0
    // Simulate account switch: hook increments sidebarGeneration but does NOT
    // call resetRequestId.  The allocator continues from where it left off.
    const after = allocateRequestId(); // 1
    assert.ok(after > before, "IDs must keep growing after an account switch");
  });

  test("two hook instances never share a request ID", () => {
    // Allocate IDs for two simulated hook instances sequentially.
    const hook1_id1 = allocateRequestId(); // 0
    const hook1_id2 = allocateRequestId(); // 1
    const hook2_id1 = allocateRequestId(); // 2
    const all = [hook1_id1, hook1_id2, hook2_id1];
    assert.equal(new Set(all).size, all.length, "all IDs must be unique");
  });
});
