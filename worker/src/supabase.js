/**
 * Lightweight Supabase REST API helper for FormGate.
 *
 * Talks directly to Supabase's PostgREST endpoint (`/rest/v1/...`) using native
 * fetch() — zero extra npm packages needed, fast cold starts on Cloudflare Workers.
 *
 * Supports BOTH Supabase's new Secret keys (`sb_secret_...`) and legacy
 * `service_role` JWT keys automatically.
 */

function getSupabaseConfig(env) {
  const rawUrl = (env?.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  // In case someone accidentally includes "/rest/v1" in SUPABASE_URL, strip it cleanly
  const baseUrl = rawUrl.replace(/\/rest\/v1$/i, "");
  const secretKey = (env?.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!baseUrl || !secretKey) {
    throw new Error(
      "Supabase is not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY)."
    );
  }

  return { baseUrl, secretKey };
}

/**
 * Builds the authentication headers for Supabase REST API calls.
 *
 * - New `sb_secret_...` keys are NOT JWTs, so they go in the `apikey` header only.
 * - Legacy `service_role` keys ARE JWTs, so they go in both `apikey` and `Authorization`.
 */
function buildSupabaseHeaders(secretKey, extraHeaders = {}) {
  const headers = {
    apikey: secretKey,
    "Content-Type": "application/json",
    ...extraHeaders,
  };

  if (!secretKey.startsWith("sb_secret_")) {
    headers.Authorization = `Bearer ${secretKey}`;
  }

  return headers;
}

/**
 * Finds an active registered website by its public_key (e.g. "demo-site").
 * Returns the site object, or null if not found / inactive.
 */
export async function findActiveSite(env, publicKey) {
  const { baseUrl, secretKey } = getSupabaseConfig(env);
  const query = new URLSearchParams({
    public_key: `eq.${publicKey}`,
    is_active: "eq.true",
    select: "id,public_key,name,allowed_origins,notification_email,monthly_limit",
    limit: "1",
  });

  const response = await fetch(`${baseUrl}/rest/v1/sites?${query.toString()}`, {
    method: "GET",
    headers: buildSupabaseHeaders(secretKey),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Supabase site lookup failed (${response.status}): ${details}`
    );
  }

  const rows = await response.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/**
 * Counts how many submissions this hashed IP has made within the last X minutes.
 */
export async function countRecentSubmissions(env, ipHash, windowMinutes) {
  const { baseUrl, secretKey } = getSupabaseConfig(env);
  const sinceIso = new Date(
    Date.now() - windowMinutes * 60 * 1000
  ).toISOString();

  const query = new URLSearchParams({
    ip_hash: `eq.${ipHash}`,
    created_at: `gte.${sinceIso}`,
    select: "id",
  });

  const response = await fetch(
    `${baseUrl}/rest/v1/submissions?${query.toString()}`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(secretKey, {
        Prefer: "count=exact",
        Range: "0-0",
      }),
    }
  );

  // Status 200 or 206 (Partial Content) both return the total count in Content-Range
  if (!response.ok && response.status !== 416) {
    const details = await response.text();
    throw new Error(
      `Supabase rate-limit check failed (${response.status}): ${details}`
    );
  }

  // Content-Range format looks like: "0-0/3" or "*/0"
  const contentRange = response.headers.get("Content-Range") || "";
  const slashIndex = contentRange.lastIndexOf("/");
  if (slashIndex !== -1) {
    const total = Number.parseInt(contentRange.slice(slashIndex + 1), 10);
    if (Number.isFinite(total)) {
      return total;
    }
  }

  const rows = response.status === 416 ? [] : await response.json();
  return Array.isArray(rows) ? rows.length : 0;
}

/**
 * Saves a validated, bot-checked submission into the `submissions` table.
 * Returns the newly created row (including its database-generated `id`).
 */
export async function insertSubmission(env, record) {
  const { baseUrl, secretKey } = getSupabaseConfig(env);

  const response = await fetch(`${baseUrl}/rest/v1/submissions`, {
    method: "POST",
    headers: buildSupabaseHeaders(secretKey, {
      Prefer: "return=representation",
    }),
    body: JSON.stringify(record),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Supabase submission insert failed (${response.status}): ${details}`
    );
  }

  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("Supabase insert succeeded but returned no row.");
  }

  return rows[0];
}

/**
 * Updates `email_sent = true` on a saved submission after Resend confirms delivery.
 */
export async function markSubmissionEmailSent(env, submissionId) {
  const { baseUrl, secretKey } = getSupabaseConfig(env);
  const query = new URLSearchParams({ id: `eq.${submissionId}` });

  const response = await fetch(
    `${baseUrl}/rest/v1/submissions?${query.toString()}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(secretKey),
      body: JSON.stringify({ email_sent: true }),
    }
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Supabase email_sent update failed (${response.status}): ${details}`
    );
  }
}

/**
 * Reads the current monthly submission counter and warning flags for a site.
 * Returns null if the site has had 0 submissions so far this month.
 */
export async function getSiteMonthlyUsage(env, siteId, monthKey) {
  const { baseUrl, secretKey } = getSupabaseConfig(env);
  const query = new URLSearchParams({
    site_id: `eq.${siteId}`,
    month_key: `eq.${monthKey}`,
    select: "submission_count,warned_80_at,warned_100_at",
    limit: "1",
  });

  const response = await fetch(
    `${baseUrl}/rest/v1/site_monthly_usage?${query.toString()}`,
    {
      method: "GET",
      headers: buildSupabaseHeaders(secretKey),
    }
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Supabase monthly usage lookup failed (${response.status}): ${details}`
    );
  }

  const rows = await response.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/**
 * Atomically increments a site's monthly submission count by 1 via PostgreSQL RPC.
 * Returns { submission_count, warned_80_at, warned_100_at }.
 */
export async function incrementSiteMonthlyUsage(env, siteId, monthKey) {
  const { baseUrl, secretKey } = getSupabaseConfig(env);

  const response = await fetch(
    `${baseUrl}/rest/v1/rpc/increment_site_monthly_usage`,
    {
      method: "POST",
      headers: buildSupabaseHeaders(secretKey),
      body: JSON.stringify({
        p_site_id: siteId,
        p_month_key: monthKey,
      }),
    }
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Supabase monthly usage increment failed (${response.status}): ${details}`
    );
  }

  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("Supabase monthly usage increment returned no row.");
  }

  return rows[0];
}

/**
 * Records that an 80% or 100% monthly limit warning email has been sent
 * so the owner is notified at most once per threshold per month.
 */
export async function markMonthlyWarningSent(env, siteId, monthKey, threshold) {
  const { baseUrl, secretKey } = getSupabaseConfig(env);
  const query = new URLSearchParams({
    site_id: `eq.${siteId}`,
    month_key: `eq.${monthKey}`,
  });

  const field = threshold === 100 ? "warned_100_at" : "warned_80_at";

  const response = await fetch(
    `${baseUrl}/rest/v1/site_monthly_usage?${query.toString()}`,
    {
      method: "PATCH",
      headers: buildSupabaseHeaders(secretKey),
      body: JSON.stringify({
        [field]: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    }
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Supabase warning flag update failed (${response.status}): ${details}`
    );
  }
}
