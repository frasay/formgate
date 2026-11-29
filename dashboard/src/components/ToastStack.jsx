import React from "react";
import { Icon } from "./BrandAndIcons.jsx";

/**
 * Non-intrusive toast notification stack pinned cleanly to bottom-right.
 */
export default function ToastStack({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast-item toast-${toast.type || "default"}`}
        >
          <span className="toast-icon">
            <Icon name={toast.type === "error" ? "shield" : "check"} size={14} />
          </span>
          <span className="toast-text">{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Dismiss notification"
            onClick={() => onDismiss(toast.id)}
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
