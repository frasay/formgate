/**
 * Email notification helper using the Resend HTTP API.
 *
 * Keeps all HTML safely escaped so untrusted visitor input can NEVER inject
 * malicious HTML, clickable phishing markup, or scripts into your inbox.
 */

import { formatFieldLabel } from "./validation.js";

const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_FROM_EMAIL = "FormGate <onboarding@resend.dev>";

/**
 * Escapes special HTML characters so visitor text renders strictly as plain text.
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Parses a single email string or comma-separated list of emails into an array.
 */
export function parseRecipientEmails(toEmail) {
  if (Array.isArray(toEmail)) {
    return toEmail.map((e) => String(e).trim()).filter(Boolean);
  }
  return String(toEmail || "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
}

/**
 * Sends a formatted contact form notification email via Resend.
 *
 * @param {object} params
 * @param {string} params.apiKey - Private RESEND_API_KEY from Worker secrets
 * @param {string} [params.fromEmail] - Sender address (defaults to onboarding@resend.dev)
 * @param {string | string[]} params.toEmail - One or more comma-separated recipient emails
 * @param {string} params.siteName - Friendly name of the website that sent the form
 * @param {object} params.submission - Validated { name, email, subject, message }
 * @param {string} params.submissionId - Database UUID from Supabase
 * @returns {Promise<{ ok: boolean, id?: string, error?: string }>}
 */
export async function sendNotificationEmail({
  apiKey,
  fromEmail,
  toEmail,
  siteName,
  submission,
  submissionId,
}) {
  if (!apiKey || !apiKey.trim()) {
    console.warn("[FormGate] RESEND_API_KEY is not configured; skipping email.");
    return { ok: false, error: "RESEND_API_KEY is not configured." };
  }

  const recipients = parseRecipientEmails(toEmail);
  if (recipients.length === 0) {
    console.warn(
      "[FormGate] No notification email configured for this site; skipping email."
    );
    return { ok: false, error: "No notification email configured." };
  }

  const safeSiteName = escapeHtml(siteName || "FormGate");
  const safeName = escapeHtml(submission.name);
  const safeEmail = escapeHtml(submission.email);
  const safeSubject = escapeHtml(submission.subject);
  const safeMessageHtml = escapeHtml(submission.message).replace(/\n/g, "<br>");
  const safeSubmissionId = escapeHtml(submissionId);

  const extraEntries = Object.entries(submission.extra_fields || {});

  const extraFieldsHtml =
    extraEntries.length > 0
      ? `
      <div style="margin-bottom: 16px;">
        <p style="margin: 0 0 8px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b;">Additional Details</p>
        <table style="width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 8px;">
          ${extraEntries
            .map(
              ([key, value]) => `
            <tr>
              <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; background: #f8fafc; color: #475569; width: 38%; vertical-align: top;"><strong>${escapeHtml(
                formatFieldLabel(key)
              )}</strong></td>
              <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; color: #0f172a;">${escapeHtml(
                value
              ).replace(/\n/g, "<br>")}</td>
            </tr>`
            )
            .join("")}
        </table>
      </div>`
      : "";

  const messageSectionHtml = submission.message
    ? `
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
        ${safeMessageHtml}
      </div>`
    : "";

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; max-width: 600px; line-height: 1.6;">
      <h2 style="margin: 0 0 12px; color: #0f172a;">New submission from ${safeSiteName}</h2>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
        <tr>
          <td style="padding: 6px 0; color: #64748b; width: 90px;"><strong>From:</strong></td>
          <td style="padding: 6px 0;">${safeName} &lt;${safeEmail}&gt;</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;"><strong>Subject:</strong></td>
          <td style="padding: 6px 0;">${safeSubject}</td>
        </tr>
      </table>
      ${extraFieldsHtml}
      ${messageSectionHtml}
      <p style="font-size: 12px; color: #64748b; margin: 0;">
        Hit Reply to respond directly to ${safeName}.<br>
        Submission ID: ${safeSubmissionId}
      </p>
    </div>
  `.trim();

  const extraFieldsText =
    extraEntries.length > 0
      ? [
          "",
          "Additional Details:",
          ...extraEntries.map(
            ([key, value]) => `- ${formatFieldLabel(key)}: ${value}`
          ),
        ]
      : [];

  const textBody = [
    `New submission from ${siteName || "FormGate"}`,
    "",
    `From: ${submission.name} <${submission.email}>`,
    `Subject: ${submission.subject}`,
    ...extraFieldsText,
    ...(submission.message ? ["", "Message:", submission.message] : []),
    "",
    `Submission ID: ${submissionId}`,
  ].join("\n");

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: (fromEmail || "").trim() || DEFAULT_FROM_EMAIL,
        to: recipients,
        reply_to: submission.email,
        subject: `[${siteName || "FormGate"}] ${submission.subject}`,
        html: htmlBody,
        text: textBody,
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      console.error(
        `[FormGate] Resend API error (${response.status}):`,
        details
      );
      return { ok: false, error: `Resend returned ${response.status}` };
    }

    const result = await response.json();
    return { ok: true, id: result.id };
  } catch (err) {
    console.error("[FormGate] Network error sending Resend email:", err);
    return { ok: false, error: "Network error calling Resend." };
  }
}

/**
 * Sends a monthly limit warning email (80% or 100%) to the site's notification recipient(s).
 */
export async function sendUsageWarningEmail({
  apiKey,
  fromEmail,
  toEmail,
  siteName,
  publicKey,
  monthKey,
  currentCount,
  monthlyLimit,
  threshold,
}) {
  if (!apiKey || !apiKey.trim()) {
    return { ok: false, error: "RESEND_API_KEY is not configured." };
  }

  const recipients = parseRecipientEmails(toEmail);
  if (recipients.length === 0) {
    return { ok: false, error: "No notification email configured." };
  }

  const percent = Math.min(100, Math.round((currentCount / monthlyLimit) * 100));
  const isLimitReached = threshold === 100;

  const safeSiteName = escapeHtml(siteName || publicKey || "FormGate");
  const safePublicKey = escapeHtml(publicKey || "");
  const safeMonth = escapeHtml(monthKey);

  const subject = isLimitReached
    ? `[FormGate Alert] ${siteName} reached 100% of its monthly limit`
    : `[FormGate Warning] ${siteName} reached ${percent}% of its monthly limit`;

  const headline = isLimitReached
    ? `Monthly submission limit reached (${currentCount} / ${monthlyLimit})`
    : `Approaching monthly submission limit (${currentCount} / ${monthlyLimit})`;

  const detailLine = isLimitReached
    ? `Your website "${safeSiteName}" (<code>${safePublicKey}</code>) has reached 100% of its monthly limit for ${safeMonth}. New submissions will be paused until next month unless you raise the limit in your FormGate Admin Dashboard.`
    : `Your website "${safeSiteName}" (<code>${safePublicKey}</code>) has used ${percent}% of its monthly limit for ${safeMonth}. You can raise the limit anytime in your FormGate Admin Dashboard.`;

  const accentColor = isLimitReached ? "#dc2626" : "#d97706";

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; max-width: 600px; line-height: 1.6;">
      <div style="border-left: 4px solid ${accentColor}; padding-left: 14px; margin-bottom: 16px;">
        <h2 style="margin: 0 0 6px; color: #0f172a;">${headline}</h2>
        <p style="margin: 0; color: #475569;">Month: ${safeMonth}</p>
      </div>
      <p>${detailLine}</p>
      <p style="font-size: 13px; color: #64748b; margin-top: 20px;">
        — FormGate Automated Usage Monitor
      </p>
    </div>
  `.trim();

  const textBody = [
    headline,
    `Website: ${siteName} (${publicKey})`,
    `Month: ${monthKey}`,
    "",
    isLimitReached
      ? "New submissions are paused until next month unless you raise the limit in your FormGate Admin Dashboard."
      : "You can raise the limit anytime in your FormGate Admin Dashboard.",
  ].join("\n");

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: (fromEmail || "").trim() || DEFAULT_FROM_EMAIL,
        to: recipients,
        subject,
        html: htmlBody,
        text: textBody,
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      console.error(
        `[FormGate] Resend usage warning error (${response.status}):`,
        details
      );
      return { ok: false, error: `Resend returned ${response.status}` };
    }

    const result = await response.json();
    return { ok: true, id: result.id };
  } catch (err) {
    console.error("[FormGate] Network error sending usage warning:", err);
    return { ok: false, error: "Network error calling Resend." };
  }
}
