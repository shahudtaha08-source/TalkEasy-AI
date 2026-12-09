/**
 * Pure expand/collapse state for the sidebar category tree.
 *
 * Kept out of the component so the reported regression — the Trackers parent
 * refusing to collapse while a tracker route was active — is covered by a real
 * state-transition test rather than a source-text assertion.
 *
 * The state stores *overrides*: a missing key means "expanded" (the default),
 * `true` means explicitly expanded, and `false` means explicitly collapsed.
 * Route activity is deliberately not part of this module, so an active route
 * can never force a category back open after the user closes it.
 */

export type CategoryExpansion = Record<string, boolean>;

export function isCategoryExpanded(state: CategoryExpansion, categoryId: string): boolean {
  return state[categoryId] !== false;
}

export function toggleCategoryExpansion(
  state: CategoryExpansion,
  categoryId: string,
): CategoryExpansion {
  return { ...state, [categoryId]: state[categoryId] === false };
}
