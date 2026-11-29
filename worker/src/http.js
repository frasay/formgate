/**
 * HTTP & CORS helper functions for FormGate.
 *
 * CORS (Cross-Origin Resource Sharing) is a browser security rule that controls
 * which websites are allowed to send requests to our FormGate backend.
 */

/**
 * Turns the comma-separated ALLOWED_ORIGINS string from wrangler.toml
 * into a clean array of origin URLs.
 *
 * Example: "http://localhost:3000, https://frasay.github.io"
 *       -> ["http://localhost:3000", "https://frasay.github.io"]
 */
export function parseAllowedOrigins(env) {
  const raw = env?.ALLOWED_ORIGINS || "";
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Checks whether the incoming request's Origin header is permitted.
 *
 * - Browser requests from websites ALWAYS include an Origin header.
 * - Non-browser tools (like curl during terminal testing) do not send an Origin header.
 */
export function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) {
    return true;
  }
  return allowedOrigins.includes(origin);
}

/**
 * Builds the CORS headers needed so approved websites can read our JSON responses.
 */
export function buildCorsHeaders(origin, allowedOrigins) {
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };

  if (origin && allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

/**
 * Creates a standardized JSON HTTP response with safe default headers.
 */
export function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}
