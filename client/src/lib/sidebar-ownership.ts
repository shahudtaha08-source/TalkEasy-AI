/**
 * Ownership logic shared between useSidebarConfig and its tests.
 * Captures immutable values at save time and provides check functions
 * that the hook callbacks use before mutating any shared ref.
 */

export interface SaveSnapshot {
  userId: string | null;
  generation: number;
  requestId: number;
}

/**
 * Record the identity of a save operation.  The hook should call this
 * before `updatePrefs.mutate` and keep the returned snapshot around
 * for the lifetime of the debounce / unmount check.
 */
export function captureSave(userId: string | null, generation: number, requestId: number): SaveSnapshot {
  return { userId, generation, requestId };
}

/**
 * Returns true if the saved snapshot belongs to a *different* account
 * than the currently authenticated user.  Callbacks must return early
 * (without touching any shared ref) when this is the case.
 */
export function isAccountMismatch(saved: SaveSnapshot, currentUserId: string | null): boolean {
  return saved.userId !== currentUserId;
}

/**
 * Returns true if the saved generation is older than the current generation.
 * Callbacks must return early (without touching any shared ref) when this
 * is the case, because a newer save has already superseded this one.
 */
export function isStaleGeneration(saved: SaveSnapshot, currentGeneration: number): boolean {
  return saved.generation !== currentGeneration;
}

/**
 * Returns true if the saved request id is older than the current request id
 * for the same account.  A stale request must not clear state belonging to
 * a newer request.
 */
export function isStaleRequest(saved: SaveSnapshot, currentRequestId: number): boolean {
  return saved.requestId !== currentRequestId;
}

/**
 * Convenience: combine all three checks.  Returns true when the callback
 * should discard the result without mutating any shared ref or state.
 */
export function shouldDiscard(saved: SaveSnapshot, currentUserId: string | null, currentGeneration: number, currentRequestId: number): boolean {
  return isAccountMismatch(saved, currentUserId) ||
         isStaleGeneration(saved, currentGeneration) ||
         isStaleRequest(saved, currentRequestId);
}