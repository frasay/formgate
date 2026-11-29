/**
 * FormGate Demo Contact Form Script
 *
 * Notice there are NO secret keys here! Everything in this file is public and
 * safe to host on GitHub Pages.
 */

const isLocalhost =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";

const FORMGATE_CONFIG = {
  // Automatically uses your local Wrangler server during local testing,
  // and your live Cloudflare Worker when hosted on GitHub Pages.
  endpoint: isLocalhost
    ? "http://127.0.0.1:8787/submit"
    : "https://formgate-worker.formgate-worker.workers.dev/submit",

  // Public identifier for this website (NOT a secret — like a mailbox number).
  siteKey: "demo-site",
};

const form = document.getElementById("contact-form");
const submitBtn = document.getElementById("submit-btn");
const statusBox = document.getElementById("form-status");
const themeToggleBtn = document.getElementById("theme-toggle");
const themeLabel = document.getElementById("theme-label");

function syncThemeButton() {
  if (!themeLabel) return;
  const current = document.documentElement.getAttribute("data-theme") || "light";
  themeLabel.textContent = current === "dark" ? "Light Mode" : "Dark Mode";
}

if (themeToggleBtn) {
  syncThemeButton();
  themeToggleBtn.addEventListener("click", () => {
    const current =
      document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("formgate_demo_theme", next);
    } catch {
      // Ignore storage errors
    }
    syncThemeButton();
  });
}

function clearErrors() {
  document.querySelectorAll(".field-error").forEach((el) => {
    el.textContent = "";
  });
  statusBox.hidden = true;
  statusBox.className = "status";
  statusBox.textContent = "";
}

function showFieldErrors(fields = {}) {
  for (const [fieldName, message] of Object.entries(fields)) {
    const el = document.querySelector(`[data-error-for="${fieldName}"]`);
    if (el) {
      el.textContent = message;
    }
  }
}

function showStatus(type, message) {
  statusBox.hidden = false;
  statusBox.className = `status ${type}`;
  statusBox.textContent = message;
}

function resetTurnstileWidget() {
  if (window.turnstile && typeof window.turnstile.reset === "function") {
    window.turnstile.reset();
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearErrors();

  const formData = new FormData(form);
  const turnstileToken = formData.get("cf-turnstile-response") || "";

  if (!turnstileToken) {
    showFieldErrors({
      turnstile: "Please wait for the bot verification check to finish.",
    });
    showStatus(
      "error",
      "Please complete the bot verification check before sending."
    );
    return;
  }

  // Disable button so the visitor cannot double-submit while waiting
  submitBtn.disabled = true;
  submitBtn.textContent = "Sending...";

  const payload = {
    site_key: FORMGATE_CONFIG.siteKey,
    name: formData.get("name") || "",
    email: formData.get("email") || "",
    subject: formData.get("subject") || "",
    message: formData.get("message") || "",
    website: formData.get("website") || "", // Honeypot trap field
    turnstile_token: turnstileToken,
  };

  try {
    const response = await fetch(FORMGATE_CONFIG.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json();

    if (response.ok && result.ok) {
      showStatus("success", result.message || "Message sent successfully!");
      form.reset();
      resetTurnstileWidget();
    } else {
      if (result.fields) {
        showFieldErrors(result.fields);
      }
      if (result.turnstile_reset) {
        resetTurnstileWidget();
      }
      showStatus(
        "error",
        result.error || "Could not send your message. Please try again."
      );
    }
  } catch (err) {
    console.error("FormGate network error:", err);
    showStatus(
      "error",
      "Could not reach the FormGate server. Make sure the local Worker is running."
    );
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Send Message";
  }
});
