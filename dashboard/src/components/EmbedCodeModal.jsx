import React from "react";
import { Icon } from "./BrandAndIcons.jsx";
import FormSnippetBuilder from "./FormSnippetBuilder.jsx";

/**
 * Modal showing an interactive custom form builder + ready-to-paste HTML/JS
 * snippet for a registered website.
 */
export default function EmbedCodeModal({ site, onClose, onNotify }) {
  if (!site) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modal-wide">
        <header className="modal-header">
          <div>
            <span className="eyebrow">Custom Form Builder</span>
            <h2>Embed Code — {site.name}</h2>
            <p className="muted">
              Add any extra fields you need below, then paste the snippet into
              your static HTML page.
            </p>
          </div>
          <button
            type="button"
            className="btn-icon-only"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="x" size={18} />
          </button>
        </header>

        <div className="embed-tip">
          <strong>Auto-collecting script:</strong> Any extra{" "}
          <code>&lt;input&gt;</code>, <code>&lt;select&gt;</code>, or{" "}
          <code>&lt;textarea&gt;</code> you add to your HTML is automatically
          saved into Supabase and displayed in your Gmail notifications &amp;
          Inbox.
        </div>

        <FormSnippetBuilder site={site} onNotify={onNotify} />

        <footer className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
