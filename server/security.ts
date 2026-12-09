/**
 * TalkEasy v6.5.0 — shared request guards for owner-scoped resources.
 *
 * Kept dependency-free so the policies can be unit-tested without a database
 * connection. Ownership itself is still enforced atomically in each route's
 * SQL WHERE clause (`id = ? AND user_id = ?`); these helpers only normalise
 * route parameters and map a missed lookup to a 404.
 */

/** Accepts only positive, safe integers (from route params or JSON bodies). */
export function parsePositiveInt(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!/^[0-9]+$/.test(trimmed)) return null;

  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export interface OwnedResource {
  userId: string;
}

export type OwnershipDecision<T extends OwnedResource> =
  | { allowed: true; resource: T }
  | { allowed: false };

/**
 * Maps an owner-scoped lookup to an allow/deny decision. A missing row and a
 * row owned by somebody else are deliberately indistinguishable (both 404) so
 * IDs cannot be probed.
 */
export function authorizeOwnedResource<T extends OwnedResource>(
  resource: T | null | undefined,
  userId: string | null | undefined,
): OwnershipDecision<T> {
  if (!resource || !userId || resource.userId !== userId) return { allowed: false };
  return { allowed: true, resource };
}

export type InterventionUpdate =
  | { valid: true; interventionViewed: boolean }
  | { valid: false };

/**
 * The stress-entry PATCH may only change `interventionViewed`, and only when
 * the client sends an actual boolean. Nothing else from the body is applied.
 */
export function parseInterventionUpdate(body: unknown): InterventionUpdate {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { valid: false };

  const value = (body as Record<string, unknown>).interventionViewed;
  if (typeof value !== "boolean") return { valid: false };

  return { valid: true, interventionViewed: value };
}
