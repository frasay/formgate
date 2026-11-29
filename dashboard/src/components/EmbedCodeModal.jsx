import React, { useState } from "react";

// Default public endpoints (safe to show in copy-paste HTML snippets)
const WORKER_SUBMIT_URL =
  import.meta.env.VITE_FORMGATE_ENDPOINT ||
  "https://formgate-worker.formgate-worker.workers.dev/submit";

const TURNSTILE_SITE_KEY =
  import.meta.env.VITE_TURNSTILE_SITE_KEY || "0x4AAAAAAGXxYi45DsrmvA7Y";

function buildEmbedSnippet(site) {
  return `<!-- FormGate Contact Form for "${site.name}" -->
<!-- Style this form with your own CSS, fonts, and colors! -->
<form id="formgate-form">
  <!-- Hidden honeypot field (catches basic spam bots — keep hidden with CSS) -->
  <div style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden;" aria-hidden="true">
    <input type="text" name="website" tabindex="-1" autocomplete="off" />
  </div>

  <label>
    Name
    <input type="text" name="name" required maxlength="100" />
  </label>

  <label>
    Email
    <input type="email" name="email" required maxlength="254" />
  </label>

  <label>
    Subject
    <input type="text" name="subject" maxlength="150" />
  </label>

  <label>
    Message
    <textarea name="message" rows="5" required maxlength="5000"></textarea>
  </label>

  <!-- Cloudflare Turnstile bot check (change data-theme to "dark" or "auto" if desired) -->
  <div class="cf-turnstile" data-sitekey="${TURNSTILE_SITE_KEY}" data-theme="light"></div>

  <button type="submit">Send Message</button>
  <p id="formgate-status" role="status" aria-live="polite"></p>
</form>

<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
<script>
  const form = document.getElementById("formgate-form");
  const statusEl = document.getElementById("formgate-status");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const token = data.get("cf-turnstile-response") || "";

    if (!token) {
      statusEl.textContent = "Please complete the bot check first.";
      return;
    }

    statusEl.textContent = "Sending...";

    const res = await fetch("${WORKER_SUBMIT_URL}", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        site_key: "${site.public_key}",
        name: data.get("name") || "",
        email: data.get("email") || "",
        subject: data.get("subject") || "",
        message: data.get("message") || "",
        website: data.get("website") || "",
        turnstile_token: token,
      }),
    });

    const result = await res.json();
    statusEl.textContent = result.ok ? result.message : (result.error || "Something went wrong.");
    if (result.ok) form.reset();
    if (window.turnstile && (result.ok || result.turnstile_reset)) window.turnstile.reset();
  });
</script>`;
}

/**
 * Modal showing a ready-to-paste HTML/JS snippet for a registered website.
 */
export default function EmbedCodeModal({ site, onClose }) {
  const [copied, setCopied] = useState(false);

  if (!site) return null;

  const snippet = buildEmbedSnippet(site);

  async function handleCopy() {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card modal-wide">
        <header className="modal-header">
          <div>
            <h2>Embed Code — {site.name}</h2>
            <p className="muted">
              Paste this into any static HTML page. It contains zero secret keys
              and can be styled freely with your website&apos;s CSS.
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="embed-tip">
          <strong>Quick reminder:</strong> Make sure this website&apos;s domain
          is listed in both <strong>Allowed Origins</strong> (here) and your{" "}
          <strong>Cloudflare Turnstile</strong> widget hostnames.
        </div>

        <pre className="code-block">
          <code>{snippet}</code>
        </pre>

        <footer className="modal-footer">
          <button type="button" className="btn-primary" onClick={handleCopy}>
            {copied ? "Copied to Clipboard!" : "Copy HTML Snippet"}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
