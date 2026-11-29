# FormGate — Personal Contact Form Backend

FormGate is a lightweight, secure, self-hosted alternative to Web3Forms built for static websites (such as GitHub Pages).

## Live Services

- **Backend API (Cloudflare Worker):** `https://formgate-worker.formgate-worker.workers.dev`
  - Health check: `GET /health`
  - Form endpoint: `POST /submit`
- **Demo Contact Form (GitHub Pages):** `https://frasay.github.io/formgate/` *(served from `/docs`)*
- **Database:** Supabase (PostgreSQL with Row Level Security)
- **Bot Protection:** Cloudflare Turnstile + hidden honeypot field + IP-hash rate limiting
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
│   │   ├── supabase.js       # Supabase REST API client
│   │   └── email.js          # HTML-escaped Resend email notifications
│   ├── test/worker.test.js   # Automated unit tests (`npm test`)
│   ├── wrangler.toml         # Non-secret Worker configuration
│   └── .dev.vars.example     # Template for local secrets (copy to `.dev.vars`)
├── supabase/
│   └── schema.sql            # PostgreSQL tables, indexes, RLS & starter site
├── examples/contact-form/    # Reusable static HTML/CSS/JS contact form
└── docs/                     # Published to GitHub Pages (`main` -> `/docs`)
```

## Local Development

1. **Secrets setup (first time on a new machine):**
   Copy `worker/.dev.vars.example` to `worker/.dev.vars` and fill in your real keys. Never commit `.dev.vars` to Git.
2. **Run automated tests:**
   ```bash
   cd worker
   npm test
   ```
3. **Start the local Worker backend (Terminal 1):**
   ```bash
   cd worker
   npm run dev
   ```
4. **Serve the demo form locally (Terminal 2):**
   ```bash
   cd examples/contact-form
   python3 -m http.server 3000
   ```
   Open http://localhost:3000 in your browser.

## Deploying Backend Updates

Whenever you change files inside `worker/`:

```bash
cd worker
npm test          # Always verify tests pass first
npm run deploy    # Publish updated code to Cloudflare Workers
```

If you ever add or rotate secrets in `worker/.dev.vars`, sync them securely to Cloudflare:

```bash
cd worker
npx wrangler secret bulk .dev.vars
```

## Adding Another Website to FormGate

1. **Add the website's hostname in Cloudflare Turnstile** (e.g., `my-other-site.github.io` or `mycustomdomain.com`).
2. **Register the site in Supabase** (SQL Editor):
   ```sql
   insert into public.sites (public_key, name, allowed_origins, notification_email)
   values (
     'my-portfolio',
     'My Portfolio Website',
     array['https://frasay.github.io'],
     null -- Leave null to use your default NOTIFICATION_EMAIL secret
   );
   ```
3. **Copy `examples/contact-form/`** into your new static site and update `siteKey: "my-portfolio"` in `app.js`.

## Troubleshooting

- **View live production Worker logs:**
  ```bash
  cd worker
  npx wrangler tail
  ```
  Submit a form while `wrangler tail` is running to see real-time requests and any server errors.
- **`403 This website origin is not allowed`:** Make sure the exact origin (e.g., `https://frasay.github.io` — no trailing slash or path) is listed in your site's `allowed_origins` array in Supabase's `sites` table.
- **`403 Bot verification failed`:** Confirm the website's hostname is added to your Cloudflare Turnstile widget.
- **No email received in Gmail:**
  - Check Spam/Promotions on the first email from `onboarding@resend.dev`.
  - On Resend's free tier without a custom domain, `NOTIFICATION_EMAIL` must match the exact email address on your Resend account.
  - Check the `email_sent` column in Supabase's `submissions` table and run `npx wrangler tail` to see any Resend API error.
- **500 error after 7+ days of zero traffic:** Supabase free-tier projects automatically pause after 7 days of inactivity. Open your Supabase dashboard and click **Restore / Unpause project**.
