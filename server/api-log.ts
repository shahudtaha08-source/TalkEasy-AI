/**
 * TalkEasy v6.5.0 — API access-log formatting.
 *
 * Access logs deliberately contain only the HTTP method, path, status code and
 * duration. Query strings, request payloads, response bodies and secrets are
 * never captured or serialised.
 */

/** Removes query strings and fragments so logged paths cannot leak parameters. */
export function normalizeApiLogPath(path: string): string {
  const withoutFragment = path.split("#")[0];
  return withoutFragment.split("?")[0] || "/";
}

/** Builds a single, body-free API access-log line. */
export function formatApiLogLine(
  method: string,
  path: string,
  status: number,
  durationMs: number,
): string {
  return `${method} ${normalizeApiLogPath(path)} ${status} in ${durationMs}ms`;
}
