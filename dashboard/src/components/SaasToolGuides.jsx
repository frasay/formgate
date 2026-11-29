import React from "react";
import { Icon } from "./BrandAndIcons.jsx";

const SAAS_TOOLS = [
  {
    id: "cloudflare",
    number: "01",
    name: "Cloudflare",
    tagline: "Backend API (Workers), Admin Dashboard Hosting & Turnstile Bot Protection",
    freeTier: "100,000 Worker requests/day · Unlimited Turnstile standard checks · Free static hosting",
    links: [
      {
        label: "Workers & Pages",
        href: "https://dash.cloudflare.com/?to=/:account/workers-and-pages",
      },
      {
        label: "Turnstile Widgets",
        href: "https://dash.cloudflare.com/?to=/:account/turnstile",
      },
    ],
    role:
      "Runs your private FormGate backend (formgate-worker), hosts this Admin Dashboard (formgate-admin), and stops spam bots with Cloudflare Turnstile.",
    tasks: [
      "Add a new website's domain in Turnstile → FormGate widget → Settings → Add Hostnames.",
      "Deploy backend updates from Terminal: cd worker && npm test && npm run deploy",
      "Deploy dashboard updates from Terminal: cd dashboard && npm run deploy",
      "Sync updated local secrets safely: cd worker && npx wrangler secret bulk .dev.vars",
      "Watch live server logs when troubleshooting: cd worker && npx wrangler tail",
    ],
    watchOuts: [
      "Never paste secret API keys into wrangler.toml — secrets belong only in worker/.dev.vars (local) and Cloudflare Secrets (live).",
      "Always add bare hostnames in Turnstile (e.g., frasay.github.io — no https:// or trailing slash).",
    ],
  },
  {
    id: "supabase",
    number: "02",
    name: "Supabase",
    tagline: "PostgreSQL Database, Monthly Usage Counters & Admin Login",
    freeTier: "500 MB database storage · 50,000 monthly active auth users · Unlimited API requests",
    links: [
      {
        label: "Supabase Dashboard",
        href: "https://supabase.com/dashboard",
      },
    ],
    role:
      "Stores your websites (sites), contact messages (submissions), and monthly quota counts (site_monthly_usage), and powers secure sign-in for this dashboard.",
    tasks: [
      "Inspect raw database rows in Table Editor (public schema → sites, submissions, site_monthly_usage).",
      "Change your admin password or add another admin under Authentication → Users.",
      "Run new schema migrations in SQL Editor whenever we add future features.",
      "Find API keys under Project Settings → API Keys (Publishable key = frontend; Secret key = backend only).",
    ],
    watchOuts: [
      "Free Supabase projects auto-pause after 7 days of zero traffic. If forms return a 500 error after a quiet week, open Supabase and click Restore project.",
      "Keep 'Allow new users to sign up' turned OFF under Authentication → Providers while FormGate is private.",
      "Never disable Row Level Security (RLS) on your tables.",
    ],
  },
  {
    id: "resend",
    number: "03",
    name: "Resend",
    tagline: "Email Notifications & Automated 80% / 100% Limit Warnings",
    freeTier: "3,000 emails/month (up to 100/day) free",
    links: [
      {
        label: "Email Logs",
        href: "https://resend.com/emails",
      },
      {
        label: "API Keys",
        href: "https://resend.com/api-keys",
      },
      {
        label: "Domains",
        href: "https://resend.com/domains",
      },
    ],
    role:
      "Takes verified form submissions from your Cloudflare Worker and delivers HTML-escaped notification emails and monthly quota warnings straight to your Gmail.",
    tasks: [
      "Open Emails to check whether a notification was delivered, bounced, or blocked.",
      "Rotate your API key under API Keys (always choose 'Sending access' only).",
      "Later, add a custom domain under Domains to send from notifications@yourdomain.com and deliver to multiple recipients.",
    ],
    watchOuts: [
      "Without a verified custom domain, Resend's onboarding@resend.dev sender can ONLY deliver to the exact Gmail address you used to sign up for Resend.",
      "If Resend ever has a brief outage, FormGate still saves the submission safely in Supabase (marked 'Not emailed').",
    ],
  },
  {
    id: "github",
    number: "04",
    name: "GitHub & GitHub Desktop",
    tagline: "Source Code Backup & Free Static Website Hosting (GitHub Pages)",
    freeTier: "Unlimited public/private repos · Free GitHub Pages for public repositories",
    links: [
      {
        label: "FormGate Repo",
        href: "https://github.com/frasay/formgate",
      },
      {
        label: "Pages Settings",
        href: "https://github.com/frasay/formgate/settings/pages",
      },
      {
        label: "Live Demo Form",
        href: "https://frasay.github.io/formgate/",
      },
    ],
    role:
      "Backs up all FormGate source code cleanly with version history and hosts your public static websites (including the FormGate demo form from /docs).",
    tasks: [
      "Back up changes in GitHub Desktop: review Changed Files → write a short Summary → Commit to main → Push origin.",
      "Publish a new static website via Settings → Pages → Deploy from a branch.",
      "Note: pushing code to GitHub backs it up, while deploying Worker or Dashboard updates to Cloudflare uses npm run deploy.",
    ],
    watchOuts: [
      "GitHub Pages on the free plan requires a Public repository.",
      "Before committing in GitHub Desktop, do a quick 2-second check that worker/.dev.vars and dashboard/.env.local do NOT appear in the list.",
    ],
  },
];

const QUICK_CHEAT_SHEET = [
  {
    need: "Add a new static website to FormGate",
    where: "Admin Dashboard (Websites → Add Website) + Cloudflare Turnstile (only if new domain)",
  },
  {
    need: "Raise a website's monthly limit",
    where: "Admin Dashboard → Websites → Edit → Monthly Submission Limit",
  },
  {
    need: "Debug a missing Gmail notification",
    where: "Resend Emails log + check 'Not emailed' badge in Dashboard + npx wrangler tail",
  },
  {
    need: "Fix a 500 error after 7+ quiet days",
    where: "Supabase Dashboard → click Restore project to wake the free-tier database",
  },
  {
    need: "Rotate a secret API key",
    where: "Update worker/.dev.vars → run cd worker && npx wrangler secret bulk .dev.vars",
  },
  {
    need: "Back up code or update GitHub Pages demo",
    where: "GitHub Desktop → Commit to main → Push origin",
  },
];

/**
 * Plain-English reference guide for every SaaS tool powering FormGate,
 * with direct dashboard links and one-click Print / Save as PDF support.
 */
export default function SaasToolGuides() {
  return (
    <div className="saas-guides-wrapper">
      <div className="saas-guides-banner no-print">
        <div>
          <strong>Offline Handbook:</strong> Download the styled 3-page PDF
          reference to keep on your iMac, or print this page anytime.
        </div>
        <div className="saas-links">
          <a
            href="/FormGate-SaaS-Reference-Guide.pdf"
            download="FormGate-SaaS-Reference-Guide.pdf"
            className="btn-primary btn-sm"
          >
            <Icon name="book" size={14} />
            <span>Download PDF</span>
          </a>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => window.print()}
          >
            <span>Print Page</span>
          </button>
        </div>
      </div>

      {/* Quick Cheat Sheet Table */}
      <section className="saas-cheatsheet-card">
        <span className="eyebrow">At a Glance</span>
        <h2>Where do I go when…?</h2>
        <div className="cheatsheet-table-wrap">
          <table className="cheatsheet-table">
            <thead>
              <tr>
                <th>What you want to do</th>
                <th>Where to go</th>
              </tr>
            </thead>
            <tbody>
              {QUICK_CHEAT_SHEET.map((row) => (
                <tr key={row.need}>
                  <td>
                    <strong>{row.need}</strong>
                  </td>
                  <td>{row.where}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Individual SaaS Tool Cards */}
      <div className="saas-cards-stack">
        {SAAS_TOOLS.map((tool) => (
          <article key={tool.id} className="saas-card">
            <header className="saas-card-header">
              <div className="saas-title-row">
                <span className="step-num">{tool.number}</span>
                <div>
                  <h2>{tool.name}</h2>
                  <p className="muted">{tool.tagline}</p>
                </div>
              </div>
              <div className="saas-links no-print">
                {tool.links.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary btn-sm"
                  >
                    <span>{link.label}</span>
                    <Icon name="external" size={13} />
                  </a>
                ))}
              </div>
            </header>

            <p className="saas-role">{tool.role}</p>

            <div className="saas-columns">
              <div className="saas-col">
                <span className="eyebrow">What You Do Here</span>
                <ul className="saas-list">
                  {tool.tasks.map((task) => (
                    <li key={task}>{task}</li>
                  ))}
                </ul>
              </div>

              <div className="saas-col saas-col-warn">
                <span className="eyebrow">Watch-Outs &amp; Safety Rules</span>
                <ul className="saas-list">
                  {tool.watchOuts.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <footer className="saas-card-footer">
              <span className="meta-label">Free Tier</span>
              <span>{tool.freeTier}</span>
            </footer>
          </article>
        ))}
      </div>
    </div>
  );
}
