/**
 * FormGate — Main Cloudflare Worker Entry Point
 *
 * Receives contact form submissions, blocks spam bots, enforces per-site
 * allowed origins & rate limits, stores legitimate messages in Supabase,
 * and (in Part 4) sends email notifications via Resend.
 */

import { FORMGATE_CLIENT_JS } from "./clientScript.js";
import { sendNotificationEmail, sendUsageWarningEmail } from "./email.js";
import {
  buildCorsHeaders,
  isOriginAllowed,
  jsonResponse,
  parseAllowedOrigins,
} from "./http.js";
import {
  getClientIp,
  getRateLimitConfig,
  hashIpAddress,
} from "./security.js";
import {
  countRecentSubmissions,
  findActiveSite,
  getSiteMonthlyUsage,
  incrementSiteMonthlyUsage,
  insertSubmission,
  markMonthlyWarningSent,
  markSubmissionEmailSent,
} from "./supabase.js";
import { verifyTurnstileToken } from "./turnstile.js";
import {
  cleanSingleLine,
  isHoneypotTriggered,
  validateSubmission,
} from "./validation.js";

// Reject overly large request bodies early (16 KB is plenty for a contact form)
const MAX_BODY_BYTES = 16 * 1024;
const SITE_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;

/**
 * Returns the current UTC month key in "YYYY-MM" format (e.g., "2026-11").
 */
function getCurrentMonthKey() {
  return new Date().toISOString().slice(0, 7);
}

export default {
  /**
   * Cloudflare Workers calls this fetch() handler whenever an HTTP request arrives.
   *
   * @param {Request} request - The incoming HTTP request
   * @param {Record<string, string>} env - Environment variables and secrets
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const fallbackOrigins = parseAllowedOrigins(env);
    const fallbackCorsHeaders = buildCorsHeaders(origin, fallbackOrigins);

    try {
      // ------------------------------------------------------------------
      // 1. Health Check Endpoint: GET /health
      // ------------------------------------------------------------------
      if (url.pathname === "/health" && request.method === "GET") {
        return jsonResponse(
          {
            ok: true,
            service: "FormGate",
            status: "healthy",
          },
          200,
          fallbackCorsHeaders
        );
      }

      // ------------------------------------------------------------------
      // 1b. Drop-in Client Helper Script: GET /formgate.js
      // Allows any website to connect a form using just data-formgate="..."
      // ------------------------------------------------------------------
      if (url.pathname === "/formgate.js" && request.method === "GET") {
        return new Response(FORMGATE_CLIENT_JS, {
          status: 200,
          headers: {
            "Content-Type": "application/javascript; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "Access-Control-Allow-Origin": "*",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }

      // ------------------------------------------------------------------
      // 2. Form Submission Endpoint: /submit
      // ------------------------------------------------------------------
      if (url.pathname === "/submit") {
        // Browser CORS preflight (OPTIONS performs no action; actual origin
        // enforcement happens on POST using the site's allowed_origins in Supabase)
        if (request.method === "OPTIONS") {
          const preflightHeaders = {
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Max-Age": "86400",
            Vary: "Origin",
          };
          if (origin) {
            preflightHeaders["Access-Control-Allow-Origin"] = origin;
          }
          return new Response(null, { status: 204, headers: preflightHeaders });
        }

        // Only allow POST requests for submitting forms
        if (request.method !== "POST") {
          return jsonResponse(
            { ok: false, error: "Method not allowed. Use POST /submit." },
            405,
            { ...fallbackCorsHeaders, Allow: "POST, OPTIONS" }
          );
        }

        // Require JSON content
        const contentType = request.headers.get("Content-Type") || "";
        if (!contentType.toLowerCase().includes("application/json")) {
          return jsonResponse(
            {
              ok: false,
              error: "Unsupported Content-Type. Please send application/json.",
            },
            415,
            fallbackCorsHeaders
          );
        }

        // Read raw text first so we can safely enforce a size limit
        const rawBody = await request.text();
        if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
          return jsonResponse(
            { ok: false, error: "Request body is too large." },
            413,
            fallbackCorsHeaders
          );
        }

        // Parse JSON safely
        let payload;
        try {
          payload = JSON.parse(rawBody);
        } catch {
          return jsonResponse(
            { ok: false, error: "Invalid JSON in request body." },
            400,
            fallbackCorsHeaders
          );
        }

        // ----------------------------------------------------------------
        // Layer 1 Spam Defense: Honeypot Check
        // Checked before database/Turnstile calls so dumb bots waste zero quota.
        // ----------------------------------------------------------------
        if (isHoneypotTriggered(payload)) {
          console.log("[FormGate] Honeypot triggered — silently ignored bot.");
          return jsonResponse(
            {
              ok: true,
              message: "Thank you! Your message has been received.",
            },
            200,
            fallbackCorsHeaders
          );
        }

        // ----------------------------------------------------------------
        // Step A: Look up the submitting website in Supabase & check Origin
        // ----------------------------------------------------------------
        const siteKey = cleanSingleLine(payload?.site_key || "demo-site");
        if (!SITE_KEY_PATTERN.test(siteKey)) {
          return jsonResponse(
            {
              ok: false,
              error: "Invalid site_key format.",
              fields: { site_key: "Invalid site_key format." },
            },
            400,
            fallbackCorsHeaders
          );
        }

        const site = await findActiveSite(env, siteKey);
        if (!site) {
          return jsonResponse(
            { ok: false, error: "Unknown or inactive site key." },
            404,
            fallbackCorsHeaders
          );
        }

        const siteAllowedOrigins = Array.isArray(site.allowed_origins)
          ? site.allowed_origins
          : [];

        if (!isOriginAllowed(origin, siteAllowedOrigins)) {
          return jsonResponse(
            { ok: false, error: "This website origin is not allowed for this site." },
            403
          );
        }

        const siteCorsHeaders = buildCorsHeaders(origin, siteAllowedOrigins);

        // ----------------------------------------------------------------
        // Step B: Input Validation
        // Validated before Turnstile so a visitor who mistypes their email
        // doesn't accidentally burn their single-use Turnstile token.
        // ----------------------------------------------------------------
        const validation = validateSubmission(payload);
        if (!validation.valid) {
          return jsonResponse(
            {
              ok: false,
              error: "Please fix the highlighted fields and try again.",
              fields: validation.errors,
            },
            400,
            siteCorsHeaders
          );
        }

        const submission = validation.data;
        const recipientEmail =
          site.notification_email || env.NOTIFICATION_EMAIL || "";
        const monthKey = getCurrentMonthKey();
        const monthlyLimit =
          Number.isFinite(site.monthly_limit) && site.monthly_limit > 0
            ? site.monthly_limit
            : 500;

        // ----------------------------------------------------------------
        // Step B2: Monthly Submission Limit Check
        // Rejects submissions once a site has reached 100% of its monthly cap.
        // ----------------------------------------------------------------
        const existingUsage = await getSiteMonthlyUsage(env, site.id, monthKey);
        const currentMonthlyCount = existingUsage?.submission_count || 0;

        if (currentMonthlyCount >= monthlyLimit) {
          console.warn("[FormGate] Monthly limit reached for site:", {
            site: site.public_key,
            monthKey,
            currentMonthlyCount,
            monthlyLimit,
          });

          // If the site was already over limit (e.g. limit was lowered manually)
          // and hasn't sent a 100% alert yet, send it once now.
          if (existingUsage && !existingUsage.warned_100_at) {
            const alertRes = await sendUsageWarningEmail({
              apiKey: env.RESEND_API_KEY,
              fromEmail: env.RESEND_FROM_EMAIL,
              toEmail: recipientEmail,
              siteName: site.name,
              publicKey: site.public_key,
              monthKey,
              currentCount: currentMonthlyCount,
              monthlyLimit,
              threshold: 100,
            });
            if (alertRes.ok) {
              try {
                await markMonthlyWarningSent(env, site.id, monthKey, 100);
              } catch (err) {
                console.error("[FormGate] Could not mark warned_100_at:", err);
              }
            }
          }

          return jsonResponse(
            {
              ok: false,
              error:
                "This contact form has reached its monthly submission limit. Please try again next month.",
            },
            429,
            siteCorsHeaders
          );
        }

        // ----------------------------------------------------------------
        // Layer 2 Spam Defense: Privacy-Friendly Rate Limiting
        // Hashes the visitor's IP with your secret salt and counts recent
        // submissions in Supabase within the rolling time window.
        // ----------------------------------------------------------------
        const clientIp = getClientIp(request);
        const ipHash = await hashIpAddress(clientIp, env.IP_HASH_SALT);
        const { maxRequests, windowMinutes } = getRateLimitConfig(env);

        const recentCount = await countRecentSubmissions(
          env,
          ipHash,
          windowMinutes
        );

        if (recentCount >= maxRequests) {
          console.warn("[FormGate] Rate limit exceeded for IP hash prefix:", ipHash.slice(0, 12));
          return jsonResponse(
            {
              ok: false,
              error: `Too many messages sent recently. Please wait ${windowMinutes} minutes and try again.`,
            },
            429,
            {
              ...siteCorsHeaders,
              "Retry-After": String(windowMinutes * 60),
            }
          );
        }

        // ----------------------------------------------------------------
        // Layer 3 Spam Defense: Cloudflare Turnstile Verification
        // ----------------------------------------------------------------
        const turnstileToken =
          payload.turnstile_token || payload["cf-turnstile-response"] || "";

        const turnstileResult = await verifyTurnstileToken({
          token: turnstileToken,
          secretKey: env.TURNSTILE_SECRET_KEY,
          remoteIp: request.headers.get("CF-Connecting-IP"),
        });

        if (!turnstileResult.ok) {
          return jsonResponse(
            {
              ok: false,
              error: turnstileResult.error,
              turnstile_reset: true,
            },
            turnstileResult.status || 403,
            siteCorsHeaders
          );
        }

        // ----------------------------------------------------------------
        // Step C: Save Legitimate Submission to Supabase
        // ----------------------------------------------------------------
        const savedSubmission = await insertSubmission(env, {
          site_id: site.id,
          sender_name: submission.name,
          sender_email: submission.email,
          subject: submission.subject,
          message: submission.message,
          extra_fields: submission.extra_fields || {},
          status: "new",
          ip_hash: ipHash,
          origin: origin || null,
          email_sent: false,
        });

        console.log("[FormGate] Submission saved to Supabase:", {
          id: savedSubmission.id,
          site: site.public_key,
          sender_email: submission.email,
        });

        // ----------------------------------------------------------------
        // Step D: Send Email Notification through Resend
        // Uses the site's custom notification_email if set, otherwise falls
        // back to the Worker's default NOTIFICATION_EMAIL secret.
        // If Resend temporarily fails, we still return 200 OK because the
        // visitor's message is already safely stored in Supabase.
        // ----------------------------------------------------------------
        const emailResult = await sendNotificationEmail({
          apiKey: env.RESEND_API_KEY,
          fromEmail: env.RESEND_FROM_EMAIL,
          toEmail: recipientEmail,
          siteName: site.name,
          submission,
          submissionId: savedSubmission.id,
        });

        if (emailResult.ok) {
          console.log("[FormGate] Notification email sent via Resend:", {
            emailId: emailResult.id,
            submissionId: savedSubmission.id,
          });
          try {
            await markSubmissionEmailSent(env, savedSubmission.id);
          } catch (updateErr) {
            console.error(
              "[FormGate] Could not mark email_sent=true in Supabase:",
              updateErr
            );
          }
        }

        // ----------------------------------------------------------------
        // Step E: Increment Monthly Counter & Send 80% / 100% Warnings
        // Wrapped safely so a counter/warning hiccup never breaks the visitor's
        // confirmation after their message is already saved.
        // ----------------------------------------------------------------
        try {
          const updatedUsage = await incrementSiteMonthlyUsage(
            env,
            site.id,
            monthKey
          );
          const newCount = updatedUsage.submission_count || 0;
          const usageRatio = newCount / monthlyLimit;

          if (newCount >= monthlyLimit && !updatedUsage.warned_100_at) {
            const warn100 = await sendUsageWarningEmail({
              apiKey: env.RESEND_API_KEY,
              fromEmail: env.RESEND_FROM_EMAIL,
              toEmail: recipientEmail,
              siteName: site.name,
              publicKey: site.public_key,
              monthKey,
              currentCount: newCount,
              monthlyLimit,
              threshold: 100,
            });
            if (warn100.ok) {
              await markMonthlyWarningSent(env, site.id, monthKey, 100);
            }
          } else if (usageRatio >= 0.8 && !updatedUsage.warned_80_at) {
            const warn80 = await sendUsageWarningEmail({
              apiKey: env.RESEND_API_KEY,
              fromEmail: env.RESEND_FROM_EMAIL,
              toEmail: recipientEmail,
              siteName: site.name,
              publicKey: site.public_key,
              monthKey,
              currentCount: newCount,
              monthlyLimit,
              threshold: 80,
            });
            if (warn80.ok) {
              await markMonthlyWarningSent(env, site.id, monthKey, 80);
            }
          }
        } catch (usageErr) {
          console.error(
            "[FormGate] Monthly usage counter/warning error:",
            usageErr
          );
        }

        return jsonResponse(
          {
            ok: true,
            message: "Thank you! Your message has been received.",
            submission_id: savedSubmission.id,
          },
          200,
          siteCorsHeaders
        );
      }

      // Any unknown URL path returns a clean 404 JSON error
      return jsonResponse(
        { ok: false, error: "Endpoint not found." },
        404,
        fallbackCorsHeaders
      );
    } catch (err) {
      // Log the real error on the server, but never leak internal details to visitors
      console.error("[FormGate] Unexpected server error:", err);
      return jsonResponse(
        {
          ok: false,
          error: "Something went wrong on the server. Please try again later.",
        },
        500,
        fallbackCorsHeaders
      );
    }
  },
};
