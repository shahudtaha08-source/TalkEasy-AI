/**
 * CSP violation-report intake.
 *
 * Browsers POST either the legacy `{"csp-report": {...}}` shape (content type
 * `application/csp-report`) or a Reporting API array (`application/reports+json`).
 * The endpoint is deliberately minimal:
 *
 *   • body size is capped by the route-level JSON parser (8 KiB);
 *   • the request is rate-limited per trusted client IP;
 *   • only a whitelisted directive name and disposition are extracted;
 *   • nothing from the payload (URLs, query strings, cookies, headers, body)
 *     is ever logged or stored.
 *
 * Invalid payloads get a generic 400. Store failures fail closed with 503 rather
 * than silently falling back to an unbounded limiter.
 */
import type { Express, Request, Response } from "express";
import express from "express";
import { cspReportLimiter, tryRateLimit } from "./rate-limit";
import { clientIp } from "./client-ip";

export const CSP_REPORT_BODY_LIMIT = "8kb";
const MAX_REPORTS_PER_REQUEST = 20;
const DIRECTIVE_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

export interface NormalizedCspReport {
  directive: string;
  disposition: "enforce" | "report";
}

function normalizeDirective(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const directive = value.trim().toLowerCase();
  return DIRECTIVE_PATTERN.test(directive) ? directive : null;
}

function normalizeDisposition(value: unknown): "enforce" | "report" | null {
  return value === "enforce" || value === "report" ? value : null;
}

/**
 * Accepts both browser report formats and returns only non-sensitive fields.
 * Returns an empty array when the payload is structurally invalid.
 */
export function normalizeCspReportPayload(body: unknown): NormalizedCspReport[] {
  if (body === null || typeof body !== "object") return [];

  const reports: NormalizedCspReport[] = [];

  const legacy = (body as { "csp-report"?: unknown })["csp-report"];
  if (legacy !== undefined) {
    if (legacy === null || typeof legacy !== "object") return [];
    const record = legacy as Record<string, unknown>;
    const directive = normalizeDirective(record["effective-directive"] ?? record["violated-directive"]);
    const disposition = normalizeDisposition(record.disposition) ?? "report";
    if (!directive) return [];
    reports.push({ directive, disposition });
    return reports;
  }

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_REPORTS_PER_REQUEST) return [];
    for (const entry of body) {
      if (entry === null || typeof entry !== "object") return [];
      const item = entry as Record<string, unknown>;
      if (item.type !== "csp-violation") continue;
      const payload = item.body;
      if (payload === null || typeof payload !== "object") return [];
      const record = payload as Record<string, unknown>;
      const directive = normalizeDirective(record.effectiveDirective ?? record.effective_directive);
      const disposition = normalizeDisposition(record.disposition) ?? "report";
      if (!directive) return [];
      reports.push({ directive, disposition });
    }
    return reports;
  }

  return [];
}

async function handleCspReport(req: Request, res: Response): Promise<void> {
  const limit = await tryRateLimit(cspReportLimiter, `csp-report:ip:${clientIp(req)}`);
  if (!limit.ok) {
    console.error(`[csp-report] rate-limit store unavailable (${limit.code}); failing closed`);
    res.status(503).json({ message: "Service temporarily unavailable." });
    return;
  }
  if (!limit.result.allowed) {
    res.setHeader("Retry-After", String(limit.result.retryAfterSeconds));
    res.status(429).json({ message: "Too many reports. Please try again later." });
    return;
  }

  const reports = normalizeCspReportPayload(req.body);
  if (reports.length === 0) {
    // Never echo the payload or the parse error back to the caller.
    res.status(400).json({ message: "Invalid CSP report." });
    return;
  }

  // Metadata only: directive name and disposition. No URLs, no samples, no
  // cookies, no headers, no request body.
  for (const report of reports) {
    console.warn(`[csp-report] disposition=${report.disposition} directive=${report.directive}`);
  }

  res.status(204).end();
}

/**
 * Registers the route *before* the app-wide JSON parser so the endpoint can
 * enforce its own 8 KiB cap and accept browser CSP content types.
 */
export function registerCspReportRoute(app: Express): void {
  const parser = express.json({
    type: ["application/json", "application/csp-report", "application/reports+json"],
    limit: CSP_REPORT_BODY_LIMIT,
    strict: true,
  });

  app.post("/api/csp-report", (req, res, next) => {
    parser(req, res, (error: unknown) => {
      if (error) {
        // body-parser messages can quote the payload; never forward them.
        const tooLarge = (error as { type?: string }).type === "entity.too.large";
        res.status(tooLarge ? 413 : 400).json({
          message: tooLarge ? "Report too large." : "Invalid CSP report.",
        });
        return;
      }
      void handleCspReport(req, res).catch(next);
    });
  });
}
