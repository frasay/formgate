/**
 * Input validation, custom field sanitization, & honeypot spam checks for FormGate.
 *
 * Supports both classic contact forms (name, email, subject, message) AND
 * custom forms with additional fields (phone, company, budget, dates, checkboxes, etc.).
 */

export const LIMITS = {
  SITE_KEY_MAX: 100,
  NAME_MIN: 2,
  NAME_MAX: 100,
  EMAIL_MAX: 254,
  SUBJECT_MAX: 150,
  MESSAGE_MIN: 5,
  MESSAGE_MAX: 5000,
  MAX_EXTRA_FIELDS: 20,
  EXTRA_KEY_MAX: 64,
  EXTRA_VALUE_MAX: 1000,
};

// Practical email check: something@something.tld with no spaces
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Public site keys only allow letters, numbers, hyphens, and underscores
const SITE_KEY_PATTERN = /^[a-zA-Z0-9_-]+$/;

// Safe custom field key names (letters, numbers, spaces, hyphens, underscores)
const EXTRA_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}$/;

// Reserved keys handled separately by FormGate (not stored in extra_fields)
const RESERVED_KEYS = new Set([
  "site_key",
  "name",
  "email",
  "subject",
  "message",
  "website",
  "turnstile_token",
  "cf-turnstile-response",
  "extra_fields",
]);

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Removes line breaks from single-line fields (like name, email, and subject)
 * to prevent "email header injection" attacks when sending emails.
 */
export function cleanSingleLine(value) {
  if (typeof value !== "string") {
    return "";
  }
  return value.replace(/[\r\n]+/g, " ").trim();
}

/**
 * Cleans multi-line text (like the contact message) while preserving normal paragraphs.
 */
export function cleanMultiLine(value) {
  if (typeof value !== "string") {
    return "";
  }
  return value.replace(/\r\n/g, "\n").trim();
}

/**
 * Converts a field key like "project_budget" or "preferredDate" into "Project Budget".
 */
export function formatFieldLabel(key) {
  return String(key || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Checks whether the hidden honeypot field ("website") was filled out.
 */
export function isHoneypotTriggered(payload) {
  if (!payload || typeof payload !== "object") {
    return false;
  }
  const trapValue = payload.website;
  return typeof trapValue === "string" && trapValue.trim().length > 0;
}

/**
 * Normalizes a custom field value (string, number, boolean, or string array).
 */
function normalizeExtraValue(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return "";
  }
  if (typeof rawValue === "boolean") {
    return rawValue ? "Yes" : "No";
  }
  if (typeof rawValue === "number") {
    return Number.isFinite(rawValue) ? String(rawValue) : "";
  }
  if (Array.isArray(rawValue)) {
    return rawValue
      .map((item) => cleanSingleLine(String(item ?? "")))
      .filter(Boolean)
      .join(", ");
  }
  if (typeof rawValue === "string") {
    return cleanMultiLine(rawValue);
  }
  return "";
}

/**
 * Extracts and validates any custom fields sent either inside `payload.extra_fields`
 * or as extra top-level keys on `payload`.
 */
function extractExtraFields(payload, errors) {
  const rawEntries = [];

  if (
    payload.extra_fields &&
    typeof payload.extra_fields === "object" &&
    !Array.isArray(payload.extra_fields)
  ) {
    for (const [k, v] of Object.entries(payload.extra_fields)) {
      rawEntries.push([k, v]);
    }
  }

  for (const [k, v] of Object.entries(payload)) {
    if (!RESERVED_KEYS.has(k)) {
      rawEntries.push([k, v]);
    }
  }

  const cleaned = Object.create(null);
  let fieldCount = 0;

  for (const [rawKey, rawValue] of rawEntries) {
    const key = cleanSingleLine(rawKey);
    if (!key || FORBIDDEN_KEYS.has(key)) {
      continue;
    }

    if (key.length > LIMITS.EXTRA_KEY_MAX || !EXTRA_KEY_PATTERN.test(key)) {
      errors[key] = `Invalid custom field name "${key}".`;
      continue;
    }

    const value = normalizeExtraValue(rawValue);
    if (!value) {
      // Skip blank optional custom fields cleanly
      continue;
    }

    if (value.length > LIMITS.EXTRA_VALUE_MAX) {
      errors[key] = `${formatFieldLabel(key)} must be ${LIMITS.EXTRA_VALUE_MAX} characters or fewer.`;
      continue;
    }

    if (!(key in cleaned)) {
      fieldCount += 1;
      if (fieldCount > LIMITS.MAX_EXTRA_FIELDS) {
        errors.extra_fields = `You can submit at most ${LIMITS.MAX_EXTRA_FIELDS} custom fields per form.`;
        break;
      }
    }

    cleaned[key] = value;
  }

  return { ...cleaned };
}

/**
 * Validates and cleans all fields of a form submission.
 *
 * Returns either:
 *   { valid: true,  data: { site_key, name, email, subject, message, extra_fields } }
 * or:
 *   { valid: false, errors: { fieldName: "Friendly error message" } }
 */
export function validateSubmission(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      valid: false,
      errors: { form: "Request body must be a JSON object." },
    };
  }

  const errors = {};

  // 1. Public Site Key
  const rawSiteKey = cleanSingleLine(payload.site_key || "demo-site");
  if (rawSiteKey.length > LIMITS.SITE_KEY_MAX || !SITE_KEY_PATTERN.test(rawSiteKey)) {
    errors.site_key = "Invalid site_key format.";
  }

  // 2. Collect & validate custom fields first so we know if this is a custom-fields form
  const extraFields = extractExtraFields(payload, errors);
  const hasExtraFields = Object.keys(extraFields).length > 0;

  // 3. Sender Name
  // Required on standard forms; optional ONLY if omitted on a custom-fields form
  // (e.g. a form that collects first_name / last_name or company instead).
  const hasNameKey = Object.prototype.hasOwnProperty.call(payload, "name");
  let name = cleanSingleLine(payload.name);

  if (hasNameKey || !hasExtraFields) {
    if (!name) {
      errors.name = "Please enter your name.";
    } else if (name.length < LIMITS.NAME_MIN) {
      errors.name = `Name must be at least ${LIMITS.NAME_MIN} characters.`;
    } else if (name.length > LIMITS.NAME_MAX) {
      errors.name = `Name must be ${LIMITS.NAME_MAX} characters or fewer.`;
    }
  } else {
    // Derive a friendly display name from common custom fields if available
    const first = extraFields.first_name || extraFields.firstName || "";
    const last = extraFields.last_name || extraFields.lastName || "";
    const combined = cleanSingleLine(`${first} ${last}`);
    name = (combined || extraFields.full_name || extraFields.company || "Website Visitor").slice(
      0,
      LIMITS.NAME_MAX
    );
  }

  // 4. Sender Email (always required so you can reply to the sender)
  const email = cleanSingleLine(payload.email).toLowerCase();
  if (!email) {
    errors.email = "Please enter your email address.";
  } else if (email.length > LIMITS.EMAIL_MAX || !EMAIL_PATTERN.test(email)) {
    errors.email = "Please enter a valid email address.";
  }

  // 5. Subject (optional)
  const subject = cleanSingleLine(payload.subject);
  if (subject.length > LIMITS.SUBJECT_MAX) {
    errors.subject = `Subject must be ${LIMITS.SUBJECT_MAX} characters or fewer.`;
  }

  // 6. Message
  // Required on standard contact forms; optional if omitted on a custom-fields form
  // (for example, an RSVP, booking, or quote form that only uses structured fields).
  const hasMessageKey = Object.prototype.hasOwnProperty.call(payload, "message");
  const message = cleanMultiLine(payload.message);

  if (hasMessageKey || !hasExtraFields) {
    if (!message) {
      errors.message = "Please enter a message.";
    } else if (message.length < LIMITS.MESSAGE_MIN) {
      errors.message = `Message must be at least ${LIMITS.MESSAGE_MIN} characters.`;
    } else if (message.length > LIMITS.MESSAGE_MAX) {
      errors.message = `Message must be ${LIMITS.MESSAGE_MAX} characters or fewer.`;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      site_key: rawSiteKey,
      name,
      email,
      subject: subject || "New form submission",
      message,
      extra_fields: extraFields,
    },
  };
}
