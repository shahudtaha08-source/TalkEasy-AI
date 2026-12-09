/** Monotonic request-ID allocator – the single source of unique request IDs
 * for the sidebar save lifecycle.  IDs are never reused and never reset
 * across account switches (the hook's account‑switch effect does NOT call
 * resetRequestId), so there are never collisions across hook instances.
 */
let nextId = 0;

/** Allocate a brand‑new, unique request ID.  The returned value is immutable
 * for the lifetime of the save that captured it. */
export function allocateRequestId(): number {
  return nextId++;
}

/** Optional – reset only on a full page reload / test teardown.  Do NOT call
 * this on account‑switch; doing so would cause ID collisions across accounts. */
export function resetRequestId(): void {
  nextId = 0;
}