import React, { useEffect, useState } from "react";
import { supabase } from "../supabaseClient.js";
import { Icon } from "./BrandAndIcons.jsx";
import EmbedCodeModal from "./EmbedCodeModal.jsx";

const PUBLIC_KEY_PATTERN = /^[a-zA-Z0-9_-]{3,100}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function generatePublicKey(siteName = "") {
  const slug = siteName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);

  const randomBytes = new Uint8Array(4);
  crypto.getRandomValues(randomBytes);
  const suffix = Array.from(randomBytes, (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");

  return slug ? `fg_${slug}_${suffix}` : `fg_site_${suffix}`;
}

function parseOriginsInput(text) {
  const lines = text
    .split(/[\n,]+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const normalized = [];
  for (const line of lines) {
    try {
      const parsed = new URL(line);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { error: `Origin must start with http:// or https:// (${line})` };
      }
      if (!normalized.includes(parsed.origin)) {
        normalized.push(parsed.origin);
      }
    } catch {
      return {
        error: `Invalid origin URL: "${line}". Example: https://frasay.github.io`,
      };
    }
  }

  if (normalized.length === 0) {
    return { error: "Please enter at least one allowed origin URL." };
  }

  return { origins: normalized };
}

function parseNotificationEmails(text) {
  const trimmed = text.trim();
  if (!trimmed) {
    return { value: null };
  }

  const emails = trimmed
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  for (const email of emails) {
    if (!EMAIL_PATTERN.test(email)) {
      return { error: `Invalid email address: "${email}"` };
    }
  }

  return { value: emails.join(", ") };
}

const EMPTY_FORM = {
  name: "",
  public_key: "",
  allowed_origins_text: "https://frasay.github.io\nhttp://localhost:3000",
  notification_email: "",
  monthly_limit: "500",
  is_active: true,
};

/**
 * Websites & Public Key Management view with live monthly usage progress bars.
 */
export default function SitesManager({
  userId,
  openCreateSignal = 0,
  onNotify,
}) {
  const [sites, setSites] = useState([]);
  const [usageBySiteId, setUsageBySiteId] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copiedKeyId, setCopiedKeyId] = useState(null);

  const [showForm, setShowForm] = useState(false);
  const [editingSite, setEditingSite] = useState(null);
  const [formState, setFormState] = useState(EMPTY_FORM);
  const [embedSite, setEmbedSite] = useState(null);

  const currentMonthKey = new Date().toISOString().slice(0, 7);

  async function loadSites() {
    setLoading(true);
    setError("");
    try {
      const [sitesRes, usageRes] = await Promise.all([
        supabase
          .from("sites")
          .select(
            "id, public_key, name, allowed_origins, notification_email, monthly_limit, is_active, created_at"
          )
          .order("created_at", { ascending: true }),
        supabase
          .from("site_monthly_usage")
          .select("site_id, submission_count, warned_80_at, warned_100_at")
          .eq("month_key", currentMonthKey),
      ]);

      if (sitesRes.error) throw sitesRes.error;
      setSites(sitesRes.data || []);

      if (!usageRes.error && Array.isArray(usageRes.data)) {
        const map = {};
        for (const row of usageRes.data) {
          map[row.site_id] = row;
        }
        setUsageBySiteId(map);
      } else {
        setUsageBySiteId({});
      }
    } catch (err) {
      console.error("[FormGate Dashboard] Failed to load sites:", err);
      setError(err.message || "Could not load websites.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSites();
  }, []);

  useEffect(() => {
    if (openCreateSignal > 0) {
      openCreateForm();
    }
  }, [openCreateSignal]);

  function openCreateForm() {
    setEditingSite(null);
    setError("");
    setFormState({
      ...EMPTY_FORM,
      public_key: generatePublicKey(""),
    });
    setShowForm(true);
  }

  function openEditForm(site) {
    setEditingSite(site);
    setError("");
    setFormState({
      name: site.name || "",
      public_key: site.public_key || "",
      allowed_origins_text: (site.allowed_origins || []).join("\n"),
      notification_email: site.notification_email || "",
      monthly_limit: String(site.monthly_limit || 500),
      is_active: Boolean(site.is_active),
    });
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingSite(null);
  }

  async function handleSaveSite(event) {
    event.preventDefault();
    setError("");

    const name = formState.name.trim();
    const publicKey = formState.public_key.trim();
    const monthlyLimit = Number.parseInt(formState.monthly_limit, 10);

    if (name.length < 2) {
      setError("Please enter a website name (at least 2 characters).");
      return;
    }

    if (!PUBLIC_KEY_PATTERN.test(publicKey)) {
      setError(
        "Public key must be 3–100 characters using only letters, numbers, hyphens, or underscores."
      );
      return;
    }

    const originCheck = parseOriginsInput(formState.allowed_origins_text);
    if (originCheck.error) {
      setError(originCheck.error);
      return;
    }

    const emailCheck = parseNotificationEmails(formState.notification_email);
    if (emailCheck.error) {
      setError(emailCheck.error);
      return;
    }

    if (!Number.isFinite(monthlyLimit) || monthlyLimit < 1 || monthlyLimit > 1000000) {
      setError("Monthly submission limit must be a positive number.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name,
        public_key: publicKey,
        allowed_origins: originCheck.origins,
        notification_email: emailCheck.value,
        monthly_limit: monthlyLimit,
        is_active: formState.is_active,
      };

      if (editingSite) {
        const { error: updateError } = await supabase
          .from("sites")
          .update(payload)
          .eq("id", editingSite.id);

        if (updateError) throw updateError;
        if (onNotify) onNotify(`Updated "${name}"`);
      } else {
        const { error: insertError } = await supabase.from("sites").insert({
          ...payload,
          owner_id: userId,
        });

        if (insertError) throw insertError;
        if (onNotify) onNotify(`Created "${name}"`);
      }

      closeForm();
      await loadSites();
    } catch (err) {
      console.error("[FormGate Dashboard] Save site failed:", err);
      if (err.code === "23505") {
        setError(
          `The public key "${publicKey}" is already in use. Click "Generate Key" to pick a unique one.`
        );
      } else {
        setError(err.message || "Could not save website.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(site) {
    setError("");
    try {
      const nextActive = !site.is_active;
      const { error: updateError } = await supabase
        .from("sites")
        .update({ is_active: nextActive })
        .eq("id", site.id);

      if (updateError) throw updateError;

      setSites((prev) =>
        prev.map((item) =>
          item.id === site.id ? { ...item, is_active: nextActive } : item
        )
      );
      if (onNotify) {
        onNotify(
          nextActive ? `"${site.name}" activated` : `"${site.name}" paused`
        );
      }
    } catch (err) {
      setError(err.message || "Could not update website status.");
    }
  }

  async function handleDeleteSite(site) {
    const confirmed = window.confirm(
      `Delete "${site.name}" (${site.public_key})?\n\nWARNING: This will also permanently delete all form submissions belonging to this website.`
    );
    if (!confirmed) return;

    setError("");
    try {
      const { error: deleteError } = await supabase
        .from("sites")
        .delete()
        .eq("id", site.id);

      if (deleteError) throw deleteError;

      setSites((prev) => prev.filter((item) => item.id !== site.id));
      if (onNotify) onNotify(`Deleted "${site.name}"`);
    } catch (err) {
      setError(err.message || "Could not delete website.");
    }
  }

  async function handleCopyKey(site) {
    await navigator.clipboard.writeText(site.public_key);
    setCopiedKeyId(site.id);
    if (onNotify) onNotify(`Copied key "${site.public_key}"`);
    setTimeout(() => setCopiedKeyId(null), 1800);
  }

  return (
    <div className="sites-wrapper">
      <header className="page-header">
        <div>
          <span className="eyebrow">Endpoints</span>
          <h1>Websites</h1>
          <p className="page-subtitle">
            Register static websites, manage public keys, origins, and monthly
            submission quotas.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openCreateForm}>
          <Icon name="plus" size={16} />
          <span>Add Website</span>
        </button>
      </header>

      {error && <div className="alert-error">{error}</div>}

      {/* Add / Edit Website Form Card */}
      {showForm && (
        <section className="site-form-card">
          <div className="site-form-header">
            <div>
              <span className="eyebrow">
                {editingSite ? "Edit Website" : "New Website"}
              </span>
              <h2>
                {editingSite ? editingSite.name : "Register a Static Website"}
              </h2>
            </div>
            <button
              type="button"
              className="btn-icon-only"
              aria-label="Close form"
              onClick={closeForm}
            >
              <Icon name="x" size={18} />
            </button>
          </div>

          <form onSubmit={handleSaveSite} className="site-form-grid">
            <label className="form-label">
              Website Name *
              <input
                type="text"
                value={formState.name}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g., Portfolio Website"
                required
              />
            </label>

            <div className="form-label">
              <span>Public Site Key *</span>
              <div className="key-input-row">
                <input
                  type="text"
                  value={formState.public_key}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      public_key: e.target.value,
                    }))
                  }
                  placeholder="fg_portfolio_1234abcd"
                  required
                />
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    setFormState((prev) => ({
                      ...prev,
                      public_key: generatePublicKey(prev.name),
                    }))
                  }
                >
                  <Icon name="sparkles" size={14} />
                  <span>Generate</span>
                </button>
              </div>
              <small className="field-hint">
                Safe to place in HTML — identifies which website sent the form.
              </small>
            </div>

            <label className="form-label span-full">
              Allowed Origins (one URL per line) *
              <textarea
                rows="3"
                value={formState.allowed_origins_text}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    allowed_origins_text: e.target.value,
                  }))
                }
                placeholder={"https://frasay.github.io\nhttp://localhost:3000"}
                required
              />
              <small className="field-hint">
                Scheme + domain only (no path or trailing slash), e.g.{" "}
                <code>https://frasay.github.io</code>.
              </small>
            </label>

            <label className="form-label">
              Notification Email(s) (optional)
              <input
                type="text"
                value={formState.notification_email}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    notification_email: e.target.value,
                  }))
                }
                placeholder="Leave blank to use default Gmail"
              />
              <small className="field-hint">
                Separate multiple addresses with commas. Extra emails require a
                verified custom domain in Resend.
              </small>
            </label>

            <label className="form-label">
              Monthly Submission Limit *
              <input
                type="number"
                min="1"
                max="1000000"
                value={formState.monthly_limit}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    monthly_limit: e.target.value,
                  }))
                }
                required
              />
              <small className="field-hint">
                Sends automated warnings at 80% and 100%, and pauses at 100%.
              </small>
            </label>

            <label className="checkbox-label span-full">
              <input
                type="checkbox"
                checked={formState.is_active}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    is_active: e.target.checked,
                  }))
                }
              />
              <span>Website is active (accepting new form submissions)</span>
            </label>

            <div className="form-actions span-full">
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving
                  ? "Saving..."
                  : editingSite
                  ? "Save Changes"
                  : "Create Website"}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={closeForm}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Registered Websites Grid */}
      {loading ? (
        <section className="sites-grid">
          {[1, 2].map((n) => (
            <div key={n} className="site-card">
              <div className="skeleton-line w-40" />
              <div className="skeleton-line w-75" />
              <div className="skeleton-line w-90" />
            </div>
          ))}
        </section>
      ) : sites.length === 0 ? (
        <div className="detail-empty">
          <div className="empty-icon-circle">
            <Icon name="globe" size={22} />
          </div>
          <h3>No websites registered yet</h3>
          <p className="muted">
            Click <strong>Add Website</strong> above to generate your first
            public site key and embed snippet.
          </p>
        </div>
      ) : (
        <section className="sites-grid">
          {sites.map((site) => {
            const usage = usageBySiteId[site.id];
            const used = usage?.submission_count || 0;
            const limit = site.monthly_limit || 500;
            const pct = Math.min(100, Math.round((used / limit) * 100));
            const barClass =
              used >= limit
                ? "usage-full"
                : used / limit >= 0.8
                ? "usage-warn"
                : "usage-ok";

            return (
              <article key={site.id} className="site-card">
                <header className="site-card-header">
                  <div>
                    <h3>{site.name}</h3>
                    <div className="site-key-row">
                      <code>{site.public_key}</code>
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => handleCopyKey(site)}
                      >
                        <Icon
                          name={copiedKeyId === site.id ? "check" : "copy"}
                          size={12}
                        />
                        <span>{copiedKeyId === site.id ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>
                  <span
                    className={`pill ${
                      site.is_active ? "pill-email-ok" : "pill-archived"
                    }`}
                  >
                    {site.is_active ? "Active" : "Paused"}
                  </span>
                </header>

                <div className="site-meta-list">
                  <div>
                    <span className="meta-label">Allowed Origins</span>
                    <div className="origins-list">
                      {(site.allowed_origins || []).map((origin) => (
                        <code key={origin}>{origin}</code>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="meta-label">Notification Email</span>
                    <div className="site-meta-value">
                      {site.notification_email || "Default Worker Email"}
                    </div>
                  </div>

                  <div>
                    <span className="meta-label">
                      Monthly Quota ({currentMonthKey})
                    </span>
                    <div className="usage-block">
                      <div className="usage-numbers">
                        <span className="tabular">
                          <strong>{used}</strong> / {limit} ({pct}%)
                        </span>
                        <div className="usage-badges">
                          {usage?.warned_100_at && (
                            <span className="pill pill-spam">100% alert</span>
                          )}
                          {!usage?.warned_100_at && usage?.warned_80_at && (
                            <span className="pill pill-email-pending">
                              80% warning
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="usage-bar-track">
                        <div
                          className={`usage-bar-fill ${barClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <footer className="site-card-actions">
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => setEmbedSite(site)}
                  >
                    <Icon name="code" size={14} />
                    <span>Embed Code</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => openEditForm(site)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => handleToggleActive(site)}
                  >
                    {site.is_active ? "Pause" : "Activate"}
                  </button>
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    onClick={() => handleDeleteSite(site)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </footer>
              </article>
            );
          })}
        </section>
      )}

      <EmbedCodeModal
        site={embedSite}
        onClose={() => setEmbedSite(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
