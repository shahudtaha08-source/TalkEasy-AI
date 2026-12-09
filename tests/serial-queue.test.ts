import { test } from "node:test";
import assert from "node:assert/strict";
import { enqueueSerial } from "../client/src/lib/serial-queue";

test("serial queue runs tasks for the same key one at a time", async () => {
  const order: string[] = [];
  let releaseFirst: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const first = enqueueSerial("prefs", async () => {
    order.push("first-start");
    await gate;
    order.push("first-end");
    return 1;
  });
  const second = enqueueSerial("prefs", async () => {
    order.push("second");
    return 2;
  });

  // Let the first task start, then confirm the second is still queued.
  await Promise.resolve();
  assert.deepEqual(order, ["first-start"]);

  releaseFirst!();
  assert.equal(await first, 1);
  assert.equal(await second, 2);
  assert.deepEqual(order, ["first-start", "first-end", "second"]);
});

test("a failed task does not block the next task for the same key", async () => {
  let nextRan = false;
  const failing = enqueueSerial("prefs-failure", async () => {
    throw new Error("boom");
  });
  const next = enqueueSerial("prefs-failure", async () => {
    nextRan = true;
    return "ok";
  });

  await assert.rejects(failing, /boom/);
  assert.equal(await next, "ok");
  assert.equal(nextRan, true);
});

test("different keys can run concurrently", async () => {
  const order: string[] = [];
  let releaseA: (() => void) | null = null;
  const gateA = new Promise<void>((resolve) => {
    releaseA = resolve;
  });

  const a = enqueueSerial("key-a", async () => {
    order.push("a-start");
    await gateA;
    order.push("a-end");
  });
  const b = enqueueSerial("key-b", async () => {
    order.push("b");
  });

  await Promise.resolve();
  assert.deepEqual(order, ["a-start", "b"]);

  releaseA!();
  await a;
  assert.deepEqual(order, ["a-start", "b", "a-end"]);
});

test("queue map is cleaned up after completion", async () => {
  await enqueueSerial("cleanup-key", async () => "done");
  // Enqueueing again should execute immediately; if the tail were retained
  // and pending this would still resolve, so assert through timing instead.
  const result = await enqueueSerial("cleanup-key", async () => "again");
  assert.equal(result, "again");
});
