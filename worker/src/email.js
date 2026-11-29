/**
 * Email notification helper using the Resend HTTP API.
 *
 * Keeps all HTML safely escaped so untrusted visitor input can NEVER inject
 * malicious HTML, clickable phishing markup, or scripts into your inbox.
 */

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
 * Sends a formatted contact form notification email via Resend.
 *
 * @param {object} params
 * @param {string} params.apiKey - Private RESEND_API_KEY from Worker secrets
 * @param {string} [params.fromEmail] - Sender address (defaults to onboarding@resend.dev)
 * @param {string} params.toEmail - Recipient email address (e.g., your Gmail)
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

  if (!toEmail || !toEmail.trim()) {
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

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; max-width: 600px; line-height: 1.6;">
      <h2 style="margin: 0 0 12px; color: #0f172a;">New message from ${safeSiteName}</h2>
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
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
        ${safeMessageHtml}
      </div>
      <p style="font-size: 12px; color: #64748b; margin: 0;">
        Hit Reply to respond directly to ${safeName}.<br>
        Submission ID: ${safeSubmissionId}
      </p>
    </div>
  `.trim();

  const textBody = [
    `New message from ${siteName || "FormGate"}`,
    "",
    `From: ${submission.name} <${submission.email}>`,
    `Subject: ${submission.subject}`,
    "",
    "Message:",
    submission.message,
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
        to: [toEmail.trim()],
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
