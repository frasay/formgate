import React, { useState } from "react";
import { Icon } from "./BrandAndIcons.jsx";

const WORKER_SUBMIT_URL =
  import.meta.env.VITE_FORMGATE_ENDPOINT ||
  "https://formgate-worker.formgate-worker.workers.dev/submit";

const TURNSTILE_SITE_KEY =
  import.meta.env.VITE_TURNSTILE_SITE_KEY || "0x4AAAAAAGXxYi45DsrmvA7Y";

const PRESET_FIELDS = [
  {
    id: "phone",
    name: "phone",
    label: "Phone Number",
    type: "tel",
    required: false,
    placeholder: "+64 21 555 0123",
  },
  {
    id: "company",
    name: "company",
    label: "Company",
    type: "text",
    required: false,
    placeholder: "Acme Studio",
  },
  {
    id: "budget",
    name: "project_budget",
    label: "Project Budget",
    type: "select",
    required: false,
    options: ["Under $2,000", "$2,000 – $5,000", "$5,000 – $10,000", "$10,000+"],
  },
  {
    id: "preferred_date",
    name: "preferred_date",
    label: "Preferred Date",
    type: "date",
    required: false,
  },
  {
    id: "website_url",
    name: "project_url",
    label: "Current Website",
    type: "url",
    required: false,
    placeholder: "https://example.com",
  },
  {
    id: "newsletter",
    name: "newsletter_opt_in",
    label: "Subscribe to updates",
    type: "checkbox",
    required: false,
  },
];

function slugifyFieldName(label) {
  return String(label || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

function renderCustomFieldHtml(field) {
  const req = field.required ? " required" : "";
  const placeholder = field.placeholder ? ` placeholder="${field.placeholder}"` : "";

  if (field.type === "select") {
    const opts = (field.options || ["Option 1", "Option 2"])
      .map((opt) => `      <option value="${opt}">${opt}</option>`)
      .join("\n");
    return `  <label>
    ${field.label}
    <select name="${field.name}"${req}>
      <option value="">Select an option...</option>
${opts}
    </select>
  </label>`;
  }

  if (field.type === "textarea") {
    return `  <label>
    ${field.label}
    <textarea name="${field.name}" rows="3"${placeholder}${req} maxlength="1000"></textarea>
  </label>`;
  }

  if (field.type === "checkbox") {
    return `  <label>
    <input type="checkbox" name="${field.name}" value="Yes"${req} />
    ${field.label}
  </label>`;
  }

  return `  <label>
    ${field.label}
    <input type="${field.type || "text"}" name="${field.name}"${placeholder}${req} maxlength="1000" />
  </label>`;
}

/**
 * Generates clean, auto-collecting HTML + JS that sends all standard and custom
 * form fields to FormGate without needing manual JS edits when adding inputs later.
 */
export function buildCustomEmbedSnippet(
  site,
  {
    turnstileTheme = "auto",
    includeSubject = true,
    includeMessage = true,
    customFields = [],
  } = {}
) {
  const blocks = [];

  blocks.push(`  <label>
    Name
    <input type="text" name="name" required maxlength="100" />
  </label>`);

  blocks.push(`  <label>
    Email
    <input type="email" name="email" required maxlength="254" />
  </label>`);

  if (includeSubject) {
    blocks.push(`  <label>
    Subject
    <input type="text" name="subject" maxlength="150" />
  </label>`);
  }

  for (const field of customFields) {
    blocks.push(renderCustomFieldHtml(field));
  }

  if (includeMessage) {
    blocks.push(`  <label>
    Message
    <textarea name="message" rows="5" required maxlength="5000"></textarea>
  </label>`);
  }

  return `<!-- FormGate Form for "${site.name}" -->
<!-- Add or remove any <input>, <select>, or <textarea> — the script collects them automatically! -->
<form id="formgate-form">
  <!-- Hidden honeypot field (catches basic spam bots — keep hidden with CSS) -->
  <div style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden;" aria-hidden="true">
    <input type="text" name="website" tabindex="-1" autocomplete="off" />
  </div>

${blocks.join("\n\n")}

  <!-- Cloudflare Turnstile bot check -->
  <div class="cf-turnstile" data-sitekey="${TURNSTILE_SITE_KEY}" data-theme="${turnstileTheme}"></div>

  <button type="submit">Send</button>
  <p id="formgate-status" role="status" aria-live="polite"></p>
</form>

<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
<script>
  const form = document.getElementById("formgate-form");
  const statusEl = document.getElementById("formgate-status");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const formData = new FormData(form);
    const token = formData.get("cf-turnstile-response") || "";

    if (!token) {
      statusEl.textContent = "Please complete the bot check first.";
      return;
    }

    // Automatically collect all standard & custom fields from your form
    const payload = { site_key: "${site.public_key}", turnstile_token: token };
    for (const [key, value] of formData.entries()) {
      if (key === "cf-turnstile-response") continue;
      if (key in payload) {
        payload[key] = Array.isArray(payload[key])
          ? [...payload[key], value]
          : [payload[key], value];
      } else {
        payload[key] = value;
      }
    }

    statusEl.textContent = "Sending...";

    const res = await fetch("${WORKER_SUBMIT_URL}", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await res.json();
    statusEl.textContent = result.ok ? result.message : (result.error || "Something went wrong.");
    if (result.ok) form.reset();
    if (window.turnstile && (result.ok || result.turnstile_reset)) window.turnstile.reset();
  });
</script>`;
}

/**
 * Interactive Custom Form Field Builder + Live HTML Snippet generator.
 * Used inside both EmbedCodeModal and UserGuide.
 */
export default function FormSnippetBuilder({
  site,
  turnstileTheme = "auto",
  onNotify,
}) {
  const [includeSubject, setIncludeSubject] = useState(true);
  const [includeMessage, setIncludeMessage] = useState(true);
  const [customFields, setCustomFields] = useState([]);

  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState("text");
  const [newOptions, setNewOptions] = useState("Option A, Option B, Option C");
  const [newRequired, setNewRequired] = useState(false);
  const [copied, setCopied] = useState(false);

  function addPreset(preset) {
    if (customFields.some((f) => f.name === preset.name)) return;
    setCustomFields((prev) => [...prev, { ...preset }]);
  }

  function removeField(name) {
    setCustomFields((prev) => prev.filter((f) => f.name !== name));
  }

  function handleAddCustomField(event) {
    event.preventDefault();
    const label = newLabel.trim();
    const name = slugifyFieldName(label);
    if (!label || !name) return;

    const reserved = new Set([
      "site_key",
      "name",
      "email",
      "subject",
      "message",
      "website",
      "turnstile_token",
    ]);
    if (reserved.has(name) || customFields.some((f) => f.name === name)) {
      if (onNotify) onNotify(`Field "${name}" is already in the form`, "error");
      return;
    }

    const field = {
      id: `${name}_${Date.now()}`,
      name,
      label,
      type: newType,
      required: newRequired,
    };

    if (newType === "select") {
      field.options = newOptions
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean);
    }

    setCustomFields((prev) => [...prev, field]);
    setNewLabel("");
    setNewRequired(false);
  }

  const snippet = buildCustomEmbedSnippet(site, {
    turnstileTheme,
    includeSubject,
    includeMessage,
    customFields,
  });

  async function handleCopy() {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    if (onNotify) onNotify("Custom HTML snippet copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="builder-wrapper">
      <div className="builder-panel">
        <div className="builder-row">
          <span className="meta-label">Standard Fields</span>
          <div className="builder-toggles">
            <span className="chip-fixed">Name</span>
            <span className="chip-fixed">Email *</span>
            <label className="chip-toggle">
              <input
                type="checkbox"
                checked={includeSubject}
                onChange={(e) => setIncludeSubject(e.target.checked)}
              />
              <span>Subject</span>
            </label>
            <label className="chip-toggle">
              <input
                type="checkbox"
                checked={includeMessage}
                onChange={(e) => setIncludeMessage(e.target.checked)}
              />
              <span>Message</span>
            </label>
          </div>
        </div>

        <div className="builder-row">
          <span className="meta-label">Quick-Add Custom Fields</span>
          <div className="preset-chips">
            {PRESET_FIELDS.map((preset) => {
              const added = customFields.some((f) => f.name === preset.name);
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`chip-preset ${added ? "added" : ""}`}
                  onClick={() =>
                    added ? removeField(preset.name) : addPreset(preset)
                  }
                >
                  <Icon name={added ? "check" : "plus"} size={12} />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form className="custom-field-adder" onSubmit={handleAddCustomField}>
          <input
            type="text"
            placeholder="Custom field label (e.g., Guest Count)"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            maxLength={50}
          />
          <select
            className="select-input"
            value={newType}
            onChange={(e) => setNewType(e.target.value)}
            aria-label="Field type"
          >
            <option value="text">Text</option>
            <option value="tel">Phone</option>
            <option value="number">Number</option>
            <option value="date">Date</option>
            <option value="url">Website URL</option>
            <option value="select">Dropdown</option>
            <option value="textarea">Long Text</option>
            <option value="checkbox">Checkbox</option>
          </select>
          {newType === "select" && (
            <input
              type="text"
              placeholder="Comma-separated options"
              value={newOptions}
              onChange={(e) => setNewOptions(e.target.value)}
            />
          )}
          <label className="chip-toggle">
            <input
              type="checkbox"
              checked={newRequired}
              onChange={(e) => setNewRequired(e.target.checked)}
            />
            <span>Required</span>
          </label>
          <button type="submit" className="btn-secondary btn-sm">
            <Icon name="plus" size={14} />
            <span>Add Field</span>
          </button>
        </form>

        {customFields.length > 0 && (
          <div className="active-fields-list">
            {customFields.map((field) => (
              <span key={field.name} className="active-field-pill">
                <span>
                  {field.label} <code>{field.name}</code>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${field.label}`}
                  onClick={() => removeField(field.name)}
                >
                  <Icon name="x" size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="guide-code-header">
        <span className="eyebrow">Generated HTML &amp; Auto-Collecting JS</span>
        <button type="button" className="btn-primary btn-sm" onClick={handleCopy}>
          <Icon name={copied ? "check" : "copy"} size={14} />
          <span>{copied ? "Copied" : "Copy HTML Snippet"}</span>
        </button>
      </div>

      <pre className="code-block">
        <code>{snippet}</code>
      </pre>
    </div>
  );
}
