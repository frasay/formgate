/**
 * Cloudflare Turnstile server-side verification for FormGate.
 *
 * How Turnstile works:
 * 1. The visitor's browser runs the Turnstile widget (using your public Site Key)
 *    and produces a one-time token (`cf-turnstile-response`).
 * 2. The browser sends that token along with the form to our Worker.
 * 3. Our Worker privately asks Cloudflare (using your Secret Key) whether the
 *    token is genuine and hasn't already been used.
 */

const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Verifies a Turnstile token with Cloudflare's siteverify API.
 *
 * @param {object} params
 * @param {string} params.token - One-time token from the browser's Turnstile widget
 * @param {string} params.secretKey - Private TURNSTILE_SECRET_KEY from Worker secrets
 * @param {string | null} [params.remoteIp] - Optional visitor IP from CF-Connecting-IP header
 * @returns {Promise<{ ok: boolean, status?: number, error?: string }>}
 */
export async function verifyTurnstileToken({ token, secretKey, remoteIp }) {
  // Fail safely if the server secret hasn't been configured
  if (!secretKey || typeof secretKey !== "string" || !secretKey.trim()) {
    console.error("[FormGate] TURNSTILE_SECRET_KEY is not configured.");
    return {
      ok: false,
      status: 500,
      error: "Server bot-protection is not configured yet.",
    };
  }

  // Reject submissions that didn't include a Turnstile token
  if (!token || typeof token !== "string" || !token.trim()) {
    return {
      ok: false,
      status: 400,
      error: "Please complete the bot verification check and try again.",
    };
  }

  // Cloudflare expects form-encoded parameters: secret, response, and optional remoteip
  const formBody = new URLSearchParams();
  formBody.append("secret", secretKey.trim());
  formBody.append("response", token.trim());
  if (remoteIp) {
    formBody.append("remoteip", remoteIp);
  }

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formBody.toString(),
    });

    if (!response.ok) {
      console.error(
        "[FormGate] Turnstile API returned HTTP status:",
        response.status
      );
      return {
        ok: false,
        status: 502,
        error: "Could not verify bot check right now. Please try again.",
      };
    }

    const outcome = await response.json();

    if (!outcome.success) {
      console.warn(
        "[FormGate] Turnstile rejected token. Error codes:",
        outcome["error-codes"] || []
      );
      return {
        ok: false,
        status: 403,
        error: "Bot verification failed. Please retry the check and submit again.",
      };
    }

    return { ok: true };
  } catch (err) {
    console.error("[FormGate] Network error calling Turnstile:", err);
    return {
      ok: false,
      status: 502,
      error: "Could not verify bot check right now. Please try again.",
    };
  }
}
