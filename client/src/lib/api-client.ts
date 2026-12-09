/**
 * Authenticated fetch helper.
 *
 * Access tokens live for 15 minutes. The server exposes POST /api/auth/refresh
 * (refresh-token cookie) but the client previously never called it, so after
 * 15 minutes a preference save (or the user query) could fail with 401 even
 * though the browser still had a valid refresh cookie. That produced confusing
 * “Failed to save layout” toasts in an otherwise authenticated session.
 *
 * This wrapper retries once after a successful refresh. Concurrent 401s share
 * a single refresh request so we do not stampede the endpoint.
 */

const NO_REFRESH_PATHS = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/refresh",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/logout",
  "/api/logout",
  "/api/login",
];

function pathnameOf(input: RequestInfo | URL): string {
  const raw =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
  try {
    return new URL(raw, "http://localhost").pathname;
  } catch {
    return raw;
  }
}

export function isNoRefreshPath(input: RequestInfo | URL): boolean {
  const path = pathnameOf(input);
  return NO_REFRESH_PATHS.some((blocked) => path === blocked);
}

export function shouldAttemptTokenRefresh(input: RequestInfo | URL, status: number): boolean {
  return status === 401 && !isNoRefreshPath(input);
}

let refreshPromise: Promise<boolean> | null = null;

export function refreshAccessToken(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function fetchWithAuth(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  // A Request body can only be consumed once, so keep independent clones for
  // the first attempt and the post-refresh retry.
  const firstInput = input instanceof Request ? input.clone() : input;
  const retryInput = input instanceof Request ? input.clone() : input;

  const firstResponse = await fetch(firstInput, init);
  if (!shouldAttemptTokenRefresh(input, firstResponse.status)) return firstResponse;

  const refreshed = await refreshAccessToken();
  if (!refreshed) return firstResponse;

  return fetch(retryInput, init);
}
