/**
 * Trustworthy client-address resolution for rate limiting.
 *
 * `req.ip` is Express's already-proxy-aware value: with `trust proxy` unset it
 * is the socket address; with the production setting (`trust proxy = 1`) it is
 * the address supplied by exactly one trusted proxy hop. We never parse
 * `X-Forwarded-For` ourselves, so a client cannot mint a new bucket by sending
 * an arbitrary header chain.
 */

export interface ClientAddressRequest {
  ip?: string | null;
  socket?: { remoteAddress?: string | null } | null;
}

/** Normalises IPv4-mapped IPv6 addresses and caps the stored key length. */
export function normalizeClientIp(value: string | null | undefined): string {
  if (typeof value !== "string") return "unknown";
  const trimmed = value.trim();
  if (!trimmed) return "unknown";
  if (trimmed.startsWith("::ffff:") && trimmed.includes(".")) return trimmed.slice(7).slice(0, 100);
  return trimmed.slice(0, 100);
}

/** Returns the trusted client address for `req.ip`, falling back to the socket. */
export function clientIp(req: ClientAddressRequest): string {
  return normalizeClientIp(req.ip || req.socket?.remoteAddress);
}
