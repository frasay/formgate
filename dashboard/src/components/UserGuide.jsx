import React, { useEffect, useState } from "react";
import { supabase } from "../supabaseClient.js";
import { Icon } from "./BrandAndIcons.jsx";
import FormSnippetBuilder from "./FormSnippetBuilder.jsx";
import SaasToolGuides from "./SaasToolGuides.jsx";

const SAMPLE_CSS_SNIPPET = `/* Example: Match FormGate to your website's own fonts & colors */
#formgate-form {
  max-width: 520px;
  display: grid;
  gap: 1rem;
  font-family: inherit; /* Automatically uses your website's font */
}

#formgate-form input,
#formgate-form textarea {
  width: 100%;
  padding: 0.75rem 0.9rem;
  border: 1px solid #d4d4d8;
  border-radius: 8px;
  font: inherit;
}

#formgate-form button[type="submit"] {
  background: #f6b500;
  color: #111110;
  font-weight: 600;
  border: none;
  border-radius: 8px;
  padding: 0.85rem 1.25rem;
  cursor: pointer;
}`;

/**
 * Interactive User Guide explaining how to create a new form and embed it
 * on any static website, complete with a live snippet generator for your sites.
 */
export default function UserGuide({ onCreateWebsite, onNotify }) {
  const [guideSection, setGuideSection] = useState("forms");
  const [sites, setSites] = useState([]);
  const [selectedSiteId, setSelectedSiteId] = useState("");
  const [turnstileTheme, setTurnstileTheme] = useState("auto");
  const [copiedId, setCopiedId] = useState("");

  useEffect(() => {
    supabase
      .from("sites")
      .select("id, public_key, name, allowed_origins")
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        const list = data || [];
        setSites(list);
        if (list.length > 0) {
          setSelectedSiteId(list[0].id);
        }
      });
  }, []);

  const selectedSite =
    sites.find((s) => s.id === selectedSiteId) || {
      name: "My New Website",
      public_key: "fg_my_website_key",
    };

  async function copyText(text, id, label) {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    if (onNotify) onNotify(`${label} copied to clipboard`);
    setTimeout(() => setCopiedId(""), 2000);
  }

  return (
    <div className="guide-wrapper">
      <header className="page-header">
        <div>
          <span className="eyebrow">Documentation</span>
          <h1>User Guide</h1>
          <p className="page-subtitle">
            Build custom forms for your websites and quickly reference how
            Cloudflare, Supabase, Resend, and GitHub work together.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary no-print"
          onClick={onCreateWebsite}
        >
          <Icon name="plus" size={16} />
          <span>Create New Website</span>
        </button>
      </header>

      <div className="guide-subnav no-print" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={guideSection === "forms"}
          className={`tab-btn ${guideSection === "forms" ? "active" : ""}`}
          onClick={() => setGuideSection("forms")}
        >
          Create &amp; Embed Forms
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={guideSection === "saas"}
          className={`tab-btn ${guideSection === "saas" ? "active" : ""}`}
          onClick={() => setGuideSection("saas")}
        >
          SaaS Tool Guides (Cloudflare · Supabase · Resend · GitHub)
        </button>
      </div>

      {guideSection === "saas" ? (
        <SaasToolGuides />
      ) : (
        <>
          {/* Step 1 */}
      <section className="guide-step">
        <div className="step-num">01</div>
        <div className="step-body">
          <h2>Register your website &amp; generate a Public Site Key</h2>
          <p>
            Every website that uses FormGate gets its own{" "}
            <strong>Public Site Key</strong> (think of it like a public mailbox
            number — it is safe to put in HTML, while your real database and
            email secrets stay locked on your Cloudflare Worker).
          </p>
          <ol className="guide-list">
            <li>
              Open the <strong>Websites</strong> tab in the left sidebar and
              click <strong>Add Website</strong>.
            </li>
            <li>
              Give your site a clear name (for example,{" "}
              <code>Portfolio Site</code>) and click{" "}
              <strong>Generate Key</strong>.
            </li>
            <li>
              Enter your website&apos;s <strong>Allowed Origins</strong> — use
              only the protocol and domain, with no path or trailing slash:
              <div className="origin-examples">
                <span className="example-good">
                  <Icon name="check" size={14} />{" "}
                  <code>https://frasay.github.io</code>
                </span>
                <span className="example-bad">
                  <Icon name="x" size={14} />{" "}
                  <code>https://frasay.github.io/my-site/</code>
                </span>
              </div>
            </li>
            <li>
              Set a <strong>Monthly Submission Limit</strong> (FormGate emails
              you automatically at 80% and 100%) and click{" "}
              <strong>Create Website</strong>.
            </li>
          </ol>
        </div>
      </section>

      {/* Step 2 */}
      <section className="guide-step">
        <div className="step-num">02</div>
        <div className="step-body">
          <h2>Check your domain in Cloudflare Turnstile</h2>
          <p>
            Cloudflare Turnstile only issues bot-check tokens for domains you
            have approved. If your new site lives on{" "}
            <code>frasay.github.io</code> or <code>localhost</code>, you are
            already set! If you launch on a brand-new custom domain:
          </p>
          <ol className="guide-list">
            <li>
              Open{" "}
              <a
                href="https://dash.cloudflare.com/?to=/:account/turnstile"
                target="_blank"
                rel="noreferrer"
                className="inline-link"
              >
                Cloudflare Turnstile Settings <Icon name="external" size={13} />
              </a>
              .
            </li>
            <li>
              Click your <strong>FormGate</strong> widget →{" "}
              <strong>Settings</strong> → <strong>Add Hostnames</strong>.
            </li>
            <li>
              Add your new domain (e.g., <code>yourdomain.com</code>) and save.
            </li>
          </ol>
        </div>
      </section>

      {/* Step 3: Interactive Live Code & Custom Field Builder */}
      <section className="guide-step">
        <div className="step-num">03</div>
        <div className="step-body">
          <h2>Build your custom fields &amp; copy the HTML snippet</h2>
          <p>
            Pick one of your websites, add any custom inputs you want (phone,
            company, budget dropdown, date picker, checkboxes), and copy the
            ready-to-paste HTML. The JavaScript automatically collects every
            field in your form — even fields you add manually later!
          </p>

          <div className="guide-controls">
            <label className="form-label form-label-inline">
              <span>Website</span>
              <select
                className="select-input"
                value={selectedSiteId}
                onChange={(e) => setSelectedSiteId(e.target.value)}
              >
                {sites.length === 0 ? (
                  <option value="">Sample Website (fg_my_website_key)</option>
                ) : (
                  sites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name} ({site.public_key})
                    </option>
                  ))
                )}
              </select>
            </label>

            <label className="form-label form-label-inline">
              <span>Turnstile Theme</span>
              <select
                className="select-input"
                value={turnstileTheme}
                onChange={(e) => setTurnstileTheme(e.target.value)}
              >
                <option value="auto">Auto (matches visitor)</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
          </div>

          <FormSnippetBuilder
            site={selectedSite}
            turnstileTheme={turnstileTheme}
            onNotify={onNotify}
          />
        </div>
      </section>

      {/* Step 4: Custom Styling */}
      <section className="guide-step">
        <div className="step-num">04</div>
        <div className="step-body">
          <h2>Style the form to match your website</h2>
          <p>
            FormGate never forces a theme onto your public sites. You can freely
            change fonts, colors, borders, layout, or use Tailwind/Bootstrap —
            just keep the input <code>name</code> attributes (
            <code>name</code>, <code>email</code>, <code>subject</code>,{" "}
            <code>message</code>, and the hidden <code>website</code> honeypot).
          </p>

          <div className="guide-code-header">
            <span className="eyebrow">Optional CSS Starter</span>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => copyText(SAMPLE_CSS_SNIPPET, "css", "CSS starter")}
            >
              <Icon name={copiedId === "css" ? "check" : "copy"} size={14} />
              <span>{copiedId === "css" ? "Copied" : "Copy CSS"}</span>
            </button>
          </div>
          <pre className="code-block">
            <code>{SAMPLE_CSS_SNIPPET}</code>
          </pre>
        </div>
      </section>

      {/* Step 5: Troubleshooting Reference */}
      <section className="guide-step">
        <div className="step-num">05</div>
        <div className="step-body">
          <h2>Quick troubleshooting checklist</h2>
          <div className="troubleshoot-grid">
            <div className="tip-card">
              <h3>&ldquo;Origin not allowed&rdquo; (403)</h3>
              <p>
                Check <strong>Websites → Edit</strong> and verify your exact
                origin (e.g. <code>https://frasay.github.io</code>) is listed
                without a trailing slash.
              </p>
            </div>
            <div className="tip-card">
              <h3>Turnstile check fails</h3>
              <p>
                Make sure the website&apos;s hostname is added in Cloudflare
                Turnstile and you are testing over <code>http://</code> or{" "}
                <code>https://</code> (never <code>file://</code>).
              </p>
            </div>
            <div className="tip-card">
              <h3>No Gmail notification arrived</h3>
              <p>
                On Resend&apos;s free tier without a custom domain, emails can
                only be delivered to the exact Gmail address on your Resend
                account. Check Spam on the very first message.
              </p>
            </div>
            <div className="tip-card">
              <h3>Error after 7+ quiet days</h3>
              <p>
                Supabase free-tier databases pause after 7 days with zero
                traffic. Open your Supabase dashboard and click{" "}
                <strong>Restore project</strong> to wake it up immediately.
              </p>
            </div>
          </div>
        </div>
      </section>
        </>
      )}
    </div>
  );
}
