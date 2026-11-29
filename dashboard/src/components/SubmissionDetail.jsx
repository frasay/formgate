import React from "react";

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

/**
 * Detailed view of a single contact submission, with status & delete actions.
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
        <h3>Select a submission</h3>
        <p className="muted">
          Click any message on the left to read the full details, reply, or
          update its status.
        </p>
      </div>
    );
  }

  const replySubject = encodeURIComponent(`Re: ${submission.subject || "Your message"}`);
  const mailtoHref = `mailto:${submission.sender_email}?subject=${replySubject}`;

  return (
    <article className="detail-panel">
      <header className="detail-header">
        <div>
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
              {submission.email_sent ? "Email sent" : "Email not sent"}
            </span>
          </div>
          <h2>{submission.subject || "No subject"}</h2>
          <p className="detail-meta">
            <strong>{submission.sender_name}</strong> &lt;{submission.sender_email}&gt;
            {" · "}
            {formatDateTime(submission.created_at)}
          </p>
        </div>

        <a href={mailtoHref} className="btn-primary">
          Reply via Email
        </a>
      </header>

      <div className="detail-actions">
        {submission.status !== "read" && (
          <button
            type="button"
            className="btn-secondary"
            disabled={updating}
            onClick={() => onStatusChange(submission.id, "read")}
          >
            Mark as Read
          </button>
        )}
        {submission.status !== "new" && (
          <button
            type="button"
            className="btn-secondary"
            disabled={updating}
            onClick={() => onStatusChange(submission.id, "new")}
          >
            Mark Unread
          </button>
        )}
        {submission.status !== "archived" && (
          <button
            type="button"
            className="btn-secondary"
            disabled={updating}
            onClick={() => onStatusChange(submission.id, "archived")}
          >
            Archive
          </button>
        )}
        {submission.status !== "spam" && (
          <button
            type="button"
            className="btn-warning"
            disabled={updating}
            onClick={() => onStatusChange(submission.id, "spam")}
          >
            Mark as Spam
          </button>
        )}
        <button
          type="button"
          className="btn-danger"
          disabled={updating}
          onClick={() => onDelete(submission.id)}
        >
          Delete
        </button>
      </div>

      <section className="detail-message">
        <h3>Message</h3>
        <div className="message-body">{submission.message}</div>
      </section>

      <footer className="detail-footer">
        <div>
          <span className="meta-label">Submission ID:</span>{" "}
          <code>{submission.id}</code>
        </div>
        {submission.origin && (
          <div>
            <span className="meta-label">Origin:</span>{" "}
            <code>{submission.origin}</code>
          </div>
        )}
        <div>
          <span className="meta-label">Hashed IP:</span>{" "}
          <code>{submission.ip_hash?.slice(0, 16)}…</code>
        </div>
      </footer>
    </article>
  );
}
