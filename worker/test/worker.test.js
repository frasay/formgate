/**
 * Automated tests for the FormGate Cloudflare Worker.
 *
 * Run with: npm test (inside the worker/ folder)
 */

import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const TEST_ENV = {
  ALLOWED_ORIGINS: "http://localhost:3000,https://frasay.github.io",
  TURNSTILE_SECRET_KEY: "test-only-placeholder-not-a-real-secret",
  SUPABASE_URL: "https://example-project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test_placeholder_only",
  IP_HASH_SALT: "test-only-ip-salt",
  RESEND_API_KEY: "re_test_placeholder_only",
  NOTIFICATION_EMAIL: "owner@example.com",
  RATE_LIMIT_MAX_REQUESTS: "5",
  RATE_LIMIT_WINDOW_MINUTES: "10",
};

const DEMO_SITE = {
  id: "11111111-1111-4111-8111-111111111111",
  public_key: "demo-site",
  name: "FormGate Demo Site",
  allowed_origins: ["http://localhost:3000", "https://frasay.github.io"],
  notification_email: null,
  monthly_limit: 500,
};

function makeRequest(path, { method = "GET", headers = {}, body } = {}) {
  return new Request(`http://localhost:8787${path}`, {
    method,
    headers,
    body,
  });
}

/**
 * Helper to temporarily mock globalThis.fetch for Supabase, Turnstile, & Resend
 * so unit tests stay fast, offline, and never need real secrets.
 */
async function withMockedFetch(mockHandler, fn) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockHandler;
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

/**
 * Builds a configurable mock fetch handler covering Supabase, Turnstile, & Resend.
 */
function createDefaultMockFetch({
  site = DEMO_SITE,
  recentCount = 0,
  monthlyUsage = null,
  turnstileSuccess = true,
  resendSuccess = true,
  onInsert,
  onEmail,
  onMarkEmailSent,
  onMarkWarningSent,
} = {}) {
  const usageState = monthlyUsage
    ? { ...monthlyUsage }
    : { submission_count: 0, warned_80_at: null, warned_100_at: null };

  return async (url, init = {}) => {
    const href = String(url);

    // 1. Supabase site lookup
    if (href.includes("/rest/v1/sites")) {
      assert.equal(init.headers.Authorization, undefined);
      assert.equal(init.headers.apikey, TEST_ENV.SUPABASE_SERVICE_ROLE_KEY);
      return new Response(JSON.stringify(site ? [site] : []), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 1b. Supabase monthly usage lookup (GET /rest/v1/site_monthly_usage)
    if (href.includes("/rest/v1/site_monthly_usage") && init.method === "GET") {
      return new Response(
        JSON.stringify(monthlyUsage ? [usageState] : []),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // 1c. Supabase monthly usage warning patch (PATCH /rest/v1/site_monthly_usage)
    if (href.includes("/rest/v1/site_monthly_usage") && init.method === "PATCH") {
      const patch = JSON.parse(init.body);
      if (onMarkWarningSent) {
        onMarkWarningSent(patch);
      }
      return new Response(null, { status: 204 });
    }

    // 1d. Supabase atomic counter increment RPC
    if (href.includes("/rest/v1/rpc/increment_site_monthly_usage")) {
      usageState.submission_count += 1;
      return new Response(JSON.stringify([usageState]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 2. Supabase rate-limit count (GET /rest/v1/submissions)
    if (href.includes("/rest/v1/submissions") && init.method === "GET") {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Content-Range": `0-0/${recentCount}`,
        },
      });
    }

    // 3. Supabase insert submission (POST /rest/v1/submissions)
    if (href.includes("/rest/v1/submissions") && init.method === "POST") {
      const record = JSON.parse(init.body);
      if (onInsert) {
        onInsert(record);
      }
      return new Response(
        JSON.stringify([
          {
            id: "22222222-2222-4222-8222-222222222222",
            ...record,
            created_at: new Date().toISOString(),
          },
        ]),
        {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // 4. Supabase mark email_sent=true (PATCH /rest/v1/submissions)
    if (href.includes("/rest/v1/submissions") && init.method === "PATCH") {
      const patch = JSON.parse(init.body);
      if (onMarkEmailSent) {
        onMarkEmailSent(patch);
      }
      return new Response(null, { status: 204 });
    }

    // 5. Cloudflare Turnstile siteverify
    if (href === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
      return new Response(
        JSON.stringify(
          turnstileSuccess
            ? { success: true }
            : { success: false, "error-codes": ["invalid-input-response"] }
        ),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // 6. Resend email API
    if (href === "https://api.resend.com/emails") {
      assert.equal(
        init.headers.Authorization,
        `Bearer ${TEST_ENV.RESEND_API_KEY}`
      );
      const emailPayload = JSON.parse(init.body);
      if (onEmail) {
        onEmail(emailPayload);
      }
      if (!resendSuccess) {
        return new Response(
          JSON.stringify({ message: "Temporary Resend outage" }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ id: "email_test_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error(`Unexpected fetch URL in test: ${href}`);
  };
}

test("GET /health returns 200 healthy status", async () => {
  const res = await worker.fetch(makeRequest("/health"), TEST_ENV);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.status, "healthy");
});

test("GET /formgate.js serves the drop-in client helper script", async () => {
  const res = await worker.fetch(makeRequest("/formgate.js"), TEST_ENV);
  assert.equal(res.status, 200);
  assert.ok(
    (res.headers.get("Content-Type") || "").includes("application/javascript")
  );
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  const script = await res.text();
  assert.ok(script.includes("form[data-formgate]"));
  assert.ok(script.includes("window.FormGate"));
  // Verify the served JS parses cleanly without syntax errors
  assert.doesNotThrow(() => new Function(script));
});

test("OPTIONS /submit returns 204 with CORS preflight headers", async () => {
  const res = await worker.fetch(
    makeRequest("/submit", {
      method: "OPTIONS",
      headers: { Origin: "https://frasay.github.io" },
    }),
    TEST_ENV
  );
  assert.equal(res.status, 204);
  assert.equal(
    res.headers.get("Access-Control-Allow-Origin"),
    "https://frasay.github.io"
  );
});

test("GET /submit returns 405 Method Not Allowed", async () => {
  const res = await worker.fetch(makeRequest("/submit"), TEST_ENV);
  assert.equal(res.status, 405);
});

test("POST /submit rejects malformed JSON with 400", async () => {
  const res = await worker.fetch(
    makeRequest("/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not valid json",
    }),
    TEST_ENV
  );
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.ok, false);
});

test("POST /submit silently catches bots via honeypot without calling external APIs", async () => {
  let fetchCalled = false;
  await withMockedFetch(
    async () => {
      fetchCalled = true;
      return new Response("{}", { status: 200 });
    },
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Spam Bot",
            email: "bot@spam.example",
            message: "Buy cheap crypto now!",
            website: "https://spam-link.example",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.ok, true);
      assert.equal(data.submission_id, undefined);
      assert.equal(fetchCalled, false);
    }
  );
});

test("POST /submit rejects unknown site_key with 404", async () => {
  await withMockedFetch(createDefaultMockFetch({ site: null }), async () => {
    const res = await worker.fetch(
      makeRequest("/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          site_key: "nonexistent-site",
          name: "Guy",
          email: "guy@example.com",
          message: "Hello there!",
        }),
      }),
      TEST_ENV
    );
    assert.equal(res.status, 404);
    const data = await res.json();
    assert.equal(data.ok, false);
  });
});

test("POST /submit rejects unapproved website origins for the site with 403", async () => {
  await withMockedFetch(createDefaultMockFetch(), async () => {
    const res = await worker.fetch(
      makeRequest("/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil-site.example",
        },
        body: JSON.stringify({
          site_key: "demo-site",
          name: "Alex",
          email: "alex@example.com",
          message: "Hello from an unauthorized site!",
        }),
      }),
      TEST_ENV
    );
    assert.equal(res.status, 403);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
    const data = await res.json();
    assert.equal(data.ok, false);
  });
});

test("POST /submit returns 400 with field errors when data is invalid", async () => {
  await withMockedFetch(createDefaultMockFetch(), async () => {
    const res = await worker.fetch(
      makeRequest("/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          site_key: "demo-site",
          name: "A",
          email: "not-an-email",
          message: "Hi",
        }),
      }),
      TEST_ENV
    );
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.ok, false);
    assert.ok(data.fields.name);
    assert.ok(data.fields.email);
    assert.ok(data.fields.message);
  });
});

test("POST /submit blocks requests with 429 when rate limit is reached", async () => {
  await withMockedFetch(
    createDefaultMockFetch({ recentCount: 5 }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
            "CF-Connecting-IP": "203.0.113.42",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy Fraser",
            email: "guy@example.com",
            message: "Sending too many messages too quickly!",
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 429);
      assert.equal(res.headers.get("Retry-After"), "600");
      const data = await res.json();
      assert.equal(data.ok, false);
    }
  );
});

test("POST /submit rejects invalid Turnstile token with 403", async () => {
  await withMockedFetch(
    createDefaultMockFetch({ turnstileSuccess: false }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy Fraser",
            email: "guy@example.com",
            message: "Valid message with fake Turnstile token.",
            turnstile_token: "fake-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.equal(data.ok, false);
      assert.equal(data.turnstile_reset, true);
    }
  );
});

test("POST /submit saves submission, escapes HTML in Resend email, and marks email_sent=true", async () => {
  let insertedRecord = null;
  let sentEmail = null;
  let emailSentPatch = null;

  await withMockedFetch(
    createDefaultMockFetch({
      onInsert: (record) => {
        insertedRecord = record;
      },
      onEmail: (email) => {
        sentEmail = email;
      },
      onMarkEmailSent: (patch) => {
        emailSentPatch = patch;
      },
    }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
            "CF-Connecting-IP": "203.0.113.42",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy <Admin>",
            email: "guy@example.com",
            subject: "Testing Resend",
            message: "Hello! <script>alert('xss')</script>",
            website: "",
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.ok, true);
      assert.equal(data.submission_id, "22222222-2222-4222-8222-222222222222");

      // Verify hashed IP stored in Supabase
      assert.equal(insertedRecord.ip_hash.length, 64);
      assert.notEqual(insertedRecord.ip_hash, "203.0.113.42");

      // Verify Resend payload escapes dangerous HTML tags and sets reply_to
      assert.ok(sentEmail);
      assert.deepEqual(sentEmail.to, ["owner@example.com"]);
      assert.equal(sentEmail.reply_to, "guy@example.com");
      assert.ok(sentEmail.html.includes("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;"));
      assert.ok(!sentEmail.html.includes("<script>"));

      // Verify Supabase was updated with email_sent = true
      assert.deepEqual(emailSentPatch, { email_sent: true });
    }
  );
});

test("POST /submit still returns 200 if Resend fails (submission remains safely saved)", async () => {
  let emailSentPatched = false;

  await withMockedFetch(
    createDefaultMockFetch({
      resendSuccess: false,
      onMarkEmailSent: () => {
        emailSentPatched = true;
      },
    }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy Fraser",
            email: "guy@example.com",
            message: "Testing graceful Resend failure handling.",
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.ok, true);
      assert.equal(emailSentPatched, false);
    }
  );
});

test("POST /submit supports multiple comma-separated notification emails per site", async () => {
  let sentEmail = null;

  await withMockedFetch(
    createDefaultMockFetch({
      site: {
        ...DEMO_SITE,
        notification_email: "first@example.com, second@example.com",
      },
      onEmail: (email) => {
        sentEmail = email;
      },
    }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy Fraser",
            email: "guy@example.com",
            message: "Testing multiple notification recipients.",
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 200);
      assert.deepEqual(sentEmail.to, ["first@example.com", "second@example.com"]);
    }
  );
});

test("POST /submit sends 80% warning email once when site crosses 80% of monthly limit", async () => {
  const emailsSent = [];
  let warningPatch = null;

  await withMockedFetch(
    createDefaultMockFetch({
      site: { ...DEMO_SITE, monthly_limit: 5 },
      monthlyUsage: { submission_count: 3, warned_80_at: null, warned_100_at: null },
      onEmail: (email) => emailsSent.push(email),
      onMarkWarningSent: (patch) => {
        warningPatch = patch;
      },
    }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy Fraser",
            email: "guy@example.com",
            message: "This is submission 4 of 5 (80%)!",
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 200);
      assert.equal(emailsSent.length, 2); // 1 normal notification + 1 80% warning
      assert.ok(emailsSent[1].subject.includes("80%"));
      assert.ok(warningPatch?.warned_80_at);
    }
  );
});

test("POST /submit sends 100% alert email once when site hits 100% of monthly limit", async () => {
  const emailsSent = [];
  let warningPatch = null;

  await withMockedFetch(
    createDefaultMockFetch({
      site: { ...DEMO_SITE, monthly_limit: 5 },
      monthlyUsage: {
        submission_count: 4,
        warned_80_at: "2026-11-29T00:00:00Z",
        warned_100_at: null,
      },
      onEmail: (email) => emailsSent.push(email),
      onMarkWarningSent: (patch) => {
        warningPatch = patch;
      },
    }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy Fraser",
            email: "guy@example.com",
            message: "This is submission 5 of 5 (100%)!",
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 200);
      assert.equal(emailsSent.length, 2); // 1 normal notification + 1 100% alert
      assert.ok(emailsSent[1].subject.includes("100%"));
      assert.ok(warningPatch?.warned_100_at);
    }
  );
});

test("POST /submit rejects with 429 when monthly limit is already reached (no duplicate alert)", async () => {
  const emailsSent = [];

  await withMockedFetch(
    createDefaultMockFetch({
      site: { ...DEMO_SITE, monthly_limit: 5 },
      monthlyUsage: {
        submission_count: 5,
        warned_80_at: "2026-11-29T00:00:00Z",
        warned_100_at: "2026-11-29T01:00:00Z",
      },
      onEmail: (email) => emailsSent.push(email),
    }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy Fraser",
            email: "guy@example.com",
            message: "This is submission 6 of 5 (should be blocked)!",
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 429);
      const data = await res.json();
      assert.equal(data.ok, false);
      assert.ok(data.error.toLowerCase().includes("monthly"));
      assert.equal(emailsSent.length, 0);
    }
  );
});

test("POST /submit captures custom extra_fields, saves to Supabase, and escapes them in email", async () => {
  let insertedRecord = null;
  let sentEmail = null;

  await withMockedFetch(
    createDefaultMockFetch({
      onInsert: (record) => {
        insertedRecord = record;
      },
      onEmail: (email) => {
        sentEmail = email;
      },
    }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            name: "Guy Fraser",
            email: "guy@example.com",
            subject: "Quote Request",
            message: "Looking for a redesign.",
            phone: "+64 21 555 0199",
            company: "Studio <North>",
            services: ["Web Design", "SEO"],
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 200);
      assert.deepEqual(insertedRecord.extra_fields, {
        phone: "+64 21 555 0199",
        company: "Studio <North>",
        services: "Web Design, SEO",
      });
      assert.ok(sentEmail.html.includes("Additional Details"));
      assert.ok(sentEmail.html.includes("Studio &lt;North&gt;"));
      assert.ok(sentEmail.html.includes("Web Design, SEO"));
      assert.ok(sentEmail.text.includes("- Phone: +64 21 555 0199"));
    }
  );
});

test("POST /submit accepts custom-fields-only forms without a message box", async () => {
  let insertedRecord = null;

  await withMockedFetch(
    createDefaultMockFetch({
      onInsert: (record) => {
        insertedRecord = record;
      },
    }),
    async () => {
      const res = await worker.fetch(
        makeRequest("/submit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            site_key: "demo-site",
            email: "guest@example.com",
            first_name: "Alex",
            last_name: "Taylor",
            preferred_date: "2026-12-15",
            guests: 3,
            turnstile_token: "valid-token",
          }),
        }),
        TEST_ENV
      );
      assert.equal(res.status, 200);
      assert.equal(insertedRecord.sender_name, "Alex Taylor");
      assert.equal(insertedRecord.message, "");
      assert.deepEqual(insertedRecord.extra_fields, {
        first_name: "Alex",
        last_name: "Taylor",
        preferred_date: "2026-12-15",
        guests: "3",
      });
    }
  );
});

test("POST /submit rejects submissions with more than 20 custom fields", async () => {
  const tooManyFields = {};
  for (let i = 1; i <= 21; i += 1) {
    tooManyFields[`field_${i}`] = `value_${i}`;
  }

  await withMockedFetch(createDefaultMockFetch(), async () => {
    const res = await worker.fetch(
      makeRequest("/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          site_key: "demo-site",
          name: "Guy Fraser",
          email: "guy@example.com",
          message: "Testing max custom field limit.",
          ...tooManyFields,
          turnstile_token: "valid-token",
        }),
      }),
      TEST_ENV
    );
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.ok, false);
    assert.ok(data.fields.extra_fields);
  });
});
