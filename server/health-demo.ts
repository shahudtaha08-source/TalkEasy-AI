/**
 * Provenance rules for daily health records.
 *
 * The legacy `health_daily_records` table mixes real user-entered metrics
 * (sleep, water, stress, mood) with fields that were simulated in v6.0 because
 * no wearable was connected (heart rate, SpO2, blood pressure, ECG, steps).
 *
 * A record may only carry those simulated fields when it is explicitly marked
 * `isDemo: true`, so simulated data can never be returned as if it were a real
 * measurement. Real user-entered fields are accepted independently.
 */

export const SIMULATED_HEALTH_FIELDS = [
  "heartRate",
  "spo2",
  "systolicBp",
  "diastolicBp",
  "ecgStatus",
  "steps",
] as const;

export type HealthRecordClassification =
  | { valid: true; isDemo: boolean }
  | { valid: false; reason: string };

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

export function classifyHealthRecord(body: unknown): HealthRecordClassification {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { valid: false, reason: "Health record must be an object" };
  }

  const record = body as Record<string, unknown>;
  if (record.isDemo !== undefined && typeof record.isDemo !== "boolean") {
    return { valid: false, reason: "isDemo must be a boolean when provided" };
  }

  const isDemo = record.isDemo === true;
  const hasSimulatedValues = SIMULATED_HEALTH_FIELDS.some((field) => hasValue(record[field]));

  if (hasSimulatedValues && !isDemo) {
    return {
      valid: false,
      reason: "Simulated wearable metrics require isDemo=true",
    };
  }

  return { valid: true, isDemo };
}
