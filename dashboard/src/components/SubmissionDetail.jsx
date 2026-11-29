import React from "react";
import { Icon } from "./BrandAndIcons.jsx";

const STATUS_LABELS = {
  new: "New",
  read: "Read",
  archived: "Archived",
  spam: "Spam",
};

function formatDateTime(isoString) {
  if (!isoString) return "";
  return new Date(isoString).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatFieldLabel(key) {
  return String(key || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Refined Studio reading pane for a single contact submission.
 */
export default function SubmissionDetail({
  submission,
  siteName,
  updating,
  onStatusChange,
  onDelete,
}) {
  if (!submission) {
    return (
      <div className="detail-empty">
        <div className="empty-icon-circle">
          <Icon name="inbox" size={22} />
        </div>
        <h3>Select a submission</h3>
        <p className="muted">
          Choose any message from the inbox list to inspect details, reply via
          email, or update its status.
        </p>
      </div>
    );
  }

  const replySubject = encodeURIComponent(
    `Re: ${submission.subject || "Your message"}`
  );
  const mailtoHref = `mailto:${submission.sender_email}?subject=${replySubject}`;

  return (
    <article className="detail-panel">
      <header className="detail-header">
        <div className="detail-heading-group">
          <div className="detail-badges">
            <span className={`pill pill-${submission.status}`}>
              {STATUS_LABELS[submission.status] || submission.status}
            </span>
            <span className="pill pill-site">{siteName}</span>
            <span
              className={`pill ${
                submission.email_sent ? "pill-email-ok" : "pill-email-pending"
              }`}
            >
              {submission.email_sent ? "Email delivered" : "Not emailed"}
            </span>
          </div>
          <h2>{submission.subject || "No subject"}</h2>
          <p className="detail-meta">
            <strong>{submission.sender_name}</strong>{" "}
            <span className="mono-email">&lt;{submission.sender_email}&gt;</span>
            {" · "}
            <span className="tabular">{formatDateTime(submission.created_at)}</span>
          </p>
        </div>

        <a href={mailtoHref} className="btn-primary">
          <Icon name="reply" size={15} />
          <span>Reply</span>
        </a>
      </header>

      <div className="detail-actions">
        {submission.status !== "read" && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={updating}
            onClick={() => onStatusChange(submission.id, "read")}
          >
            <Icon name="check" size={14} />
            <span>Mark Read</span>
          </button>
        )}
        {submission.status !== "new" && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={updating}
            onClick={() => onStatusChange(submission.id, "new")}
          >
            <span>Mark Unread</span>
          </button>
        )}
        {submission.status !== "archived" && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={updating}
            onClick={() => onStatusChange(submission.id, "archived")}
          >
            <Icon name="archive" size={14} />
            <span>Archive</span>
          </button>
        )}
        {submission.status !== "spam" && (
          <button
            type="button"
            className="btn-warning btn-sm"
            disabled={updating}
            onClick={() => onStatusChange(submission.id, "spam")}
          >
            <Icon name="shield" size={14} />
            <span>Spam</span>
          </button>
        )}
        <button
          type="button"
          className="btn-danger btn-sm"
          disabled={updating}
          onClick={() => onDelete(submission.id)}
        >
          <Icon name="trash" size={14} />
          <span>Delete</span>
        </button>
      </div>

      {Object.keys(submission.extra_fields || {}).length > 0 && (
        <section className="detail-extra-fields">
          <span className="eyebrow">Additional Fields</span>
          <dl className="extra-fields-grid">
            {Object.entries(submission.extra_fields).map(([key, value]) => (
              <div key={key} className="extra-field-item">
                <dt>{formatFieldLabel(key)}</dt>
                <dd>{String(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {submission.message && (
        <section className="detail-message">
          <span className="eyebrow">Message</span>
          <div className="message-body">{submission.message}</div>
        </section>
      )}

      <footer className="detail-footer">
        <div className="meta-row">
          <span className="meta-label">Submission ID</span>
          <code>{submission.id}</code>
        </div>
        {submission.origin && (
          <div className="meta-row">
            <span className="meta-label">Origin</span>
            <code>{submission.origin}</code>
          </div>
        )}
        <div className="meta-row">
          <span className="meta-label">Hashed IP</span>
          <code>{submission.ip_hash?.slice(0, 16)}…</code>
        </div>
      </footer>
    </article>
  );
}
