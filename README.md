# FormGate — Personal Contact Form Service & Admin Dashboard

FormGate is a lightweight, secure, self-hosted alternative to Web3Forms built for static websites (such as GitHub Pages).

## Live Services

- **Backend API (Cloudflare Worker):** `https://formgate-worker.formgate-worker.workers.dev`
  - Health check: `GET /health`
  - Form endpoint: `POST /submit`
- **Admin Dashboard (Cloudflare Workers / Pages):** `https://formgate-admin.formgate-worker.workers.dev`
- **Demo Contact Form (GitHub Pages):** `https://frasay.github.io/formgate/` *(served from `/docs`)*
- **Database & Admin Auth:** Supabase (PostgreSQL with Row Level Security)
- **Bot & Abuse Protection:** Cloudflare Turnstile + hidden honeypot + salted IP-hash rate limiting + per-site monthly limits (with 80% / 100% email alerts)
- **Email Delivery:** Resend

## Project Structure

```text
formgate/
├── worker/                   # Cloudflare Worker API backend
│   ├── src/
│   │   ├── index.js          # Main router & submission pipeline
│   │   ├── http.js           # CORS & JSON response helpers
│   │   ├── validation.js     # Input validation & honeypot check
│   │   ├── turnstile.js      # Cloudflare Turnstile verification
│   │   ├── security.js       # Privacy-safe IP hashing & rate-limit config
│   │   ├── supabase.js       # Supabase REST API client & monthly counters
│   │   └── email.js          # HTML-escaped Resend notifications & limit alerts
│   ├── test/worker.test.js   # Automated unit tests (`npm test`)
│   ├── wrangler.toml         # Non-secret Worker configuration
│   └── .dev.vars.example     # Template for local secrets (copy to `.dev.vars`)
├── dashboard/                # React + Vite Admin Dashboard
│   ├── src/
│   │   ├── App.jsx           # Auth session shell & navigation
│   │   ├── supabaseClient.js # Public Supabase client (protected by RLS)
│   │   └── components/       # LoginForm, SubmissionsInbox, SitesManager, EmbedCodeModal
│   ├── wrangler.jsonc        # Cloudflare Workers static assets config (`formgate-admin`)
│   └── .env.example          # Template for public dashboard env vars (copy to `.env.local`)
├── supabase/
│   ├── schema.sql                # Base tables (`sites`, `submissions`) & starter demo site
│   ├── stage2a_admin_rls.sql     # Admin ownership & Row Level Security policies
│   └── stage2c_monthly_usage.sql # Monthly counters, atomic RPC & backfill
├── examples/contact-form/    # Reusable static HTML/CSS/JS contact form
└── docs/                     # Published to GitHub Pages (`main` -> `/docs`)
```

## Local Development

### Backend Worker (`worker/`)
1. Copy `worker/.dev.vars.example` to `worker/.dev.vars` and fill in your real secrets (never commit `.dev.vars`).
2. Run tests and local dev server:
   ```bash
   cd worker
   npm test
   npm run dev
   ```

### Admin Dashboard (`dashboard/`)
1. Copy `dashboard/.env.example` to `dashboard/.env.local` and fill in your public Supabase URL and Publishable key.
2. Start local dev server:
   ```bash
   cd dashboard
   npm run dev
   ```
   Open http://localhost:5173.

## Deploying Updates

- **Deploy Backend Worker:**
  ```bash
  cd worker
  npm test
  npm run deploy
  ```
- **Sync updated secrets to Cloudflare (if `.dev.vars` changes):**
  ```bash
  cd worker
  npx wrangler secret bulk .dev.vars
  ```
- **Deploy Admin Dashboard:**
  ```bash
  cd dashboard
  npm run deploy
  ```

## Adding Another Website to FormGate

1. Open your **Admin Dashboard** (`https://formgate-admin.formgate-worker.workers.dev`) → **Websites** → **+ Add Website**.
2. Enter the website name, click **Generate Key**, add its allowed origins (e.g., `https://frasay.github.io`), set its monthly limit, and click **Create Website**.
3. If the website uses a brand-new domain, add that hostname in your **Cloudflare Turnstile** widget settings.
4. Click **Embed Code** on the website card in your dashboard and paste the snippet into your site's HTML — then style it freely with your own CSS, fonts, and colors!

## Troubleshooting

- **View live production Worker logs:**
  ```bash
  cd worker
  npx wrangler tail
  ```
- **`403 This website origin is not allowed`:** Make sure the exact origin (scheme + domain, no trailing slash) is listed under **Allowed Origins** for that website in your Admin Dashboard.
- **`403 Bot verification failed`:** Confirm the website's hostname is added to your Cloudflare Turnstile widget.
- **`429 monthly submission limit`:** Open your Admin Dashboard → **Websites** → **Edit** to raise that website's monthly limit.
- **No email received in Gmail:**
  - Check Spam/Promotions on the first email from `onboarding@resend.dev`.
  - Without a verified custom domain in Resend, only the exact email address on your Resend account can receive notifications.
- **500 error after 7+ days of zero traffic:** Supabase free-tier projects automatically pause after 7 days of inactivity — open your Supabase dashboard and click **Restore / Unpause project**.
