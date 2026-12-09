/**
 * Provenance tests for daily health records.
 *
 * The regression: `is_demo` defaulted to true, so a real sleep/water entry
 * saved without an explicit flag could be presented as simulated data — and,
 * worse, simulated wearable values could be stored with `isDemo: false` and
 * presented as a real measurement.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  classifyHealthRecord,
  SIMULATED_HEALTH_FIELDS,
} from "../server/health-demo";

test("real user-entered metrics are classified as non-demo", () => {
  const result = classifyHealthRecord({
    date: "2026-12-08",
    sleepHours: 7.5,
    waterMl: 1800,
    stressLevel: "low",
    mood: "calm",
    moodIntensity: 4,
  });
  assert.deepEqual(result, { valid: true, isDemo: false });
});

test("simulated wearable metrics require an explicit isDemo=true flag", () => {
  for (const field of SIMULATED_HEALTH_FIELDS) {
    const result = classifyHealthRecord({ [field]: 1 });
    assert.equal(result.valid, false, `${field} must not be accepted as real data`);
  }

  const flagged = classifyHealthRecord({
    heartRate: 72,
    spo2: 98,
    isDemo: true,
  });
  assert.deepEqual(flagged, { valid: true, isDemo: true });
});

test("non-boolean isDemo values are rejected rather than coerced", () => {
  assert.equal(classifyHealthRecord({ isDemo: "true" }).valid, false);
  assert.equal(classifyHealthRecord({ isDemo: 1 }).valid, false);
});

test("null / empty simulated fields do not force a demo label", () => {
  const result = classifyHealthRecord({
    heartRate: null,
    steps: undefined,
    ecgStatus: "",
    sleepHours: 8,
  });
  assert.deepEqual(result, { valid: true, isDemo: false });
});

test("non-object bodies are rejected", () => {
  assert.equal(classifyHealthRecord(null).valid, false);
  assert.equal(classifyHealthRecord([]).valid, false);
  assert.equal(classifyHealthRecord("nope").valid, false);
});

test("legacy daily-health trend pages disclose that wearable values are demo data", () => {
  // health_daily_records is the legacy table: its wearable fields were
  // simulated by default (migration 002, is_demo DEFAULT TRUE) and the current
  // POST route rejects simulated values unless isDemo=true. These pages must
  // therefore never present those values as verified personal measurements.
  for (const file of ["client/src/pages/Trends30Days.tsx", "client/src/pages/Trends90Days.tsx"]) {
    const source = readFileSync(path.join(process.cwd(), file), "utf-8");
    assert.match(source, /Demo data/i, `${file} must label demo wearable values`);
    assert.match(
      source,
      /wearable device not connected|simulated values/i,
      `${file} must explain that the wearable values are not device measurements`,
    );
  }
});
