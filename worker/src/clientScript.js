/**
 * Drop-in browser helper script served at GET /formgate.js
 *
 * Lets any static website connect a form with zero custom JavaScript:
 *
 *   <form data-formgate="fg_your_site_key">
 *     <input type="text" name="name" required />
 *     <input type="email" name="email" required />
 *     <textarea name="message" required></textarea>
 *     <div class="cf-turnstile" data-sitekey="0x4AAAAAAGXxYi45DsrmvA7Y"></div>
 *     <button type="submit">Send</button>
 *     <p data-formgate-status role="status" aria-live="polite"></p>
 *   </form>
 *   <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
 *   <script src="https://formgate-worker.formgate-worker.workers.dev/formgate.js" defer></script>
 *
 * Optional attributes on <form>:
 *   - data-formgate-success="Custom thank-you message"
 *   - data-formgate-sending="Subscribing..."
 *   - data-formgate-subject="Default email subject"
 *   - data-formgate-endpoint="http://127.0.0.1:8787/submit" (for local testing)
 */

export const FORMGATE_CLIENT_JS = `(function () {
  "use strict";

  var scriptEl = document.currentScript;
  var defaultEndpoint = "https://formgate-worker.formgate-worker.workers.dev/submit";
  if (scriptEl && scriptEl.src) {
    try {
      defaultEndpoint = new URL(scriptEl.src).origin + "/submit";
    } catch (e) {}
  }

  function ensureHoneypot(form) {
    if (form.querySelector('input[name="website"]')) return;
    var wrap = document.createElement("div");
    wrap.setAttribute("aria-hidden", "true");
    wrap.style.cssText =
      "position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden;";
    var input = document.createElement("input");
    input.type = "text";
    input.name = "website";
    input.tabIndex = -1;
    input.autocomplete = "off";
    wrap.appendChild(input);
    form.insertBefore(wrap, form.firstChild);
  }

  function getOrCreateStatusEl(form) {
    var existing = form.querySelector("[data-formgate-status]");
    if (existing) return existing;
    var p = document.createElement("p");
    p.setAttribute("data-formgate-status", "");
    p.setAttribute("role", "status");
    p.setAttribute("aria-live", "polite");
    p.style.marginTop = "0.75rem";
    form.appendChild(p);
    return p;
  }

  function setStatus(statusEl, state, message) {
    statusEl.hidden = false;
    statusEl.classList.remove("hidden");
    statusEl.setAttribute("data-state", state);
    statusEl.textContent = message;
  }

  function resetFormTurnstile(form) {
    if (!window.turnstile || typeof window.turnstile.reset !== "function") return;
    var widget = form.querySelector(".cf-turnstile");
    try {
      if (widget) {
        window.turnstile.reset(widget);
      } else {
        window.turnstile.reset();
      }
    } catch (e) {}
  }

  function wireForm(form) {
    if (form.dataset.formgateReady === "true") return;
    form.dataset.formgateReady = "true";

    var siteKey = (form.getAttribute("data-formgate") || "").trim();
    if (!siteKey) return;

    ensureHoneypot(form);

    form.addEventListener("submit", async function (event) {
      event.preventDefault();

      var statusEl = getOrCreateStatusEl(form);
      var submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
      var originalLabel = submitBtn
        ? submitBtn.tagName === "INPUT"
          ? submitBtn.value
          : submitBtn.textContent
        : "";
      var sendingLabel = form.getAttribute("data-formgate-sending") || "Sending...";
      var customSuccess = form.getAttribute("data-formgate-success") || "";
      var defaultSubject = form.getAttribute("data-formgate-subject") || "";
      var endpoint = form.getAttribute("data-formgate-endpoint") || defaultEndpoint;

      var formData = new FormData(form);
      var token = formData.get("cf-turnstile-response") || "";

      if (!token) {
        setStatus(
          statusEl,
          "error",
          "Please complete the bot verification check before sending."
        );
        return;
      }

      var payload = {
        site_key: siteKey,
        turnstile_token: token,
      };

      if (defaultSubject && !formData.get("subject")) {
        payload.subject = defaultSubject;
      }

      formData.forEach(function (value, key) {
        if (key === "cf-turnstile-response") return;
        if (Object.prototype.hasOwnProperty.call(payload, key)) {
          payload[key] = Array.isArray(payload[key])
            ? payload[key].concat([value])
            : [payload[key], value];
        } else {
          payload[key] = value;
        }
      });

      if (submitBtn) {
        submitBtn.disabled = true;
        if (submitBtn.tagName === "INPUT") submitBtn.value = sendingLabel;
        else submitBtn.textContent = sendingLabel;
      }
      setStatus(statusEl, "sending", sendingLabel);

      try {
        var response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        var result = await response.json();

        if (response.ok && result.ok) {
          setStatus(
            statusEl,
            "success",
            customSuccess || result.message || "Thank you! Your message has been received."
          );
          form.reset();
          resetFormTurnstile(form);
          form.dispatchEvent(
            new CustomEvent("formgate:success", { detail: result, bubbles: true })
          );
        } else {
          var fieldMsg = result.fields
            ? Object.values(result.fields).join(" ")
            : "";
          setStatus(
            statusEl,
            "error",
            fieldMsg || result.error || "Could not send your submission. Please try again."
          );
          if (result.turnstile_reset) {
            resetFormTurnstile(form);
          }
          form.dispatchEvent(
            new CustomEvent("formgate:error", { detail: result, bubbles: true })
          );
        }
      } catch (err) {
        setStatus(
          statusEl,
          "error",
          "Could not reach the server. Please check your connection and try again."
        );
        form.dispatchEvent(
          new CustomEvent("formgate:error", { detail: { error: err }, bubbles: true })
        );
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          if (submitBtn.tagName === "INPUT") submitBtn.value = originalLabel;
          else submitBtn.textContent = originalLabel;
        }
      }
    });
  }

  function initAll() {
    var forms = document.querySelectorAll("form[data-formgate]");
    for (var i = 0; i < forms.length; i += 1) {
      wireForm(forms[i]);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }

  window.FormGate = { init: initAll, attach: wireForm };
})();
`;
