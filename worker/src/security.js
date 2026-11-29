/**
 * Privacy & security helpers for FormGate.
 *
 * Uses the Web Crypto API (built into Cloudflare Workers and Node.js) to turn
 * visitor IP addresses into one-way salted SHA-256 hashes for rate limiting.
 */

/**
 * Extracts the visitor's IP address from Cloudflare headers,
 * falling back to localhost during local development.
 */
export function getClientIp(request) {
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp && cfIp.trim()) {
    return cfIp.trim();
  }

  const forwardedFor = request.headers.get("X-Forwarded-For");
  if (forwardedFor && forwardedFor.trim()) {
    return forwardedFor.split(",")[0].trim();
  }

  return "127.0.0.1";
}

/**
 * Converts an IP address + secret salt into an irreversible SHA-256 hex fingerprint.
 *
 * Example: hashIpAddress("203.0.113.42", "my-secret-salt")
 *       -> "8f4e2a..." (64 hex characters)
 */
export async function hashIpAddress(ip, salt) {
  if (!salt || typeof salt !== "string" || !salt.trim()) {
    throw new Error("IP_HASH_SALT is not configured.");
  }

  const input = `${salt.trim()}:${ip}`;
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hashArray = Array.from(new Uint8Array(digest));

  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Reads rate-limit settings from wrangler.toml variables with safe defaults.
 */
export function getRateLimitConfig(env) {
  const maxRequests = Number.parseInt(env?.RATE_LIMIT_MAX_REQUESTS || "5", 10);
  const windowMinutes = Number.parseInt(
    env?.RATE_LIMIT_WINDOW_MINUTES || "10",
    10
  );

  return {
    maxRequests: Number.isFinite(maxRequests) && maxRequests > 0 ? maxRequests : 5,
    windowMinutes:
      Number.isFinite(windowMinutes) && windowMinutes > 0 ? windowMinutes : 10,
  };
}
