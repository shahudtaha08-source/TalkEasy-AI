/**
 * Staged CSP rollout configuration.
 *
 * The app never emits an *enforcing* Content-Security-Policy. The only
 * supported mode is `report-only`, and only when the operator explicitly sets
 * `CSP_MODE=report-only`. With the default (`off`) no CSP header of either kind
 * is sent, so a normal production deployment is byte-for-byte unchanged.
 *
 * The header is emitted for HTML navigations only. API, asset and service
 * worker responses are untouched.
 */
import {
  buildCspPolicy,
  CSP_REPORT_ONLY_HEADER,
  type CspEnvironment,
} from "./csp-policy";

export const CSP_REPORT_PATH = "/api/csp-report";

export type CspMode = "off" | "report-only";

export interface CspConfig {
  mode: CspMode;
  headerName: typeof CSP_REPORT_ONLY_HEADER;
  headerValue: string;
}

/**
 * Parses `CSP_MODE`. Unsupported values fail at startup instead of silently
 * enabling an unreviewed policy. `enforce` is deliberately not implemented.
 */
export function resolveCspMode(raw: string | undefined = process.env.CSP_MODE): CspMode {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "" || value === "off") return "off";
  if (value === "report-only") return "report-only";
  throw new Error(
    `Unsupported CSP_MODE "${raw}": only "off" or "report-only" are supported (enforcing CSP is not implemented)`,
  );
}

/** Production builds use the strict policy; dev uses the Vite-compatible one. */
export function cspEnvironment(nodeEnv: string | undefined = process.env.NODE_ENV): CspEnvironment {
  return nodeEnv === "production" ? "production" : "development";
}

/** Full report-only header value including the violation-report endpoint. */
export function cspReportOnlyHeaderValue(environment: CspEnvironment): string {
  return `${buildCspPolicy(environment)}; report-uri ${CSP_REPORT_PATH}`;
}

/** Returns the header config, or `null` when the rollout is switched off. */
export function resolveCspConfig(
  rawMode: string | undefined = process.env.CSP_MODE,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): CspConfig | null {
  const mode = resolveCspMode(rawMode);
  if (mode === "off") return null;
  return {
    mode,
    headerName: CSP_REPORT_ONLY_HEADER,
    headerValue: cspReportOnlyHeaderValue(cspEnvironment(nodeEnv)),
  };
}

/** True only for top-level HTML navigations, never for API or asset requests. */
export function shouldApplyCspHeader(method: string, path: string, accept: string | undefined): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  if (path.startsWith("/api/")) return false;
  return typeof accept === "string" && accept.toLowerCase().includes("text/html");
}
