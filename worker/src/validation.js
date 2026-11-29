/**
 * Input validation & honeypot spam checks for FormGate.
 *
 * Never trust data coming from the internet — always check that fields exist,
 * have sensible lengths, and match expected formats before storing or emailing them.
 */

export const LIMITS = {
  SITE_KEY_MAX: 100,
  NAME_MIN: 2,
  NAME_MAX: 100,
  EMAIL_MAX: 254,
  SUBJECT_MAX: 150,
  MESSAGE_MIN: 5,
  MESSAGE_MAX: 5000,
};

// Practical email check: something@something.tld with no spaces
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Public site keys only allow letters, numbers, hyphens, and underscores
const SITE_KEY_PATTERN = /^[a-zA-Z0-9_-]+$/;

/**
 * Removes line breaks from single-line fields (like name, email, and subject)
 * to prevent "email header injection" attacks when we later send emails.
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
 * Checks whether the hidden honeypot field ("website") was filled out.
 *
 * Real visitors never see this field because CSS hides it off-screen,
 * whereas simple spam bots blindly fill every input field on a page.
 */
export function isHoneypotTriggered(payload) {
  if (!payload || typeof payload !== "object") {
    return false;
  }
  const trapValue = payload.website;
  return typeof trapValue === "string" && trapValue.trim().length > 0;
}

/**
 * Validates and cleans all fields of a contact form submission.
 *
 * Returns either:
 *   { valid: true,  data: { site_key, name, email, subject, message } }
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

  // 1. Public Site Key (identifies which of your websites sent the form)
  const rawSiteKey = cleanSingleLine(payload.site_key || "demo-site");
  if (rawSiteKey.length > LIMITS.SITE_KEY_MAX || !SITE_KEY_PATTERN.test(rawSiteKey)) {
    errors.site_key = "Invalid site_key format.";
  }

  // 2. Sender Name (required)
  const name = cleanSingleLine(payload.name);
  if (!name) {
    errors.name = "Please enter your name.";
  } else if (name.length < LIMITS.NAME_MIN) {
    errors.name = `Name must be at least ${LIMITS.NAME_MIN} characters.`;
  } else if (name.length > LIMITS.NAME_MAX) {
    errors.name = `Name must be ${LIMITS.NAME_MAX} characters or fewer.`;
  }

  // 3. Sender Email (required)
  const email = cleanSingleLine(payload.email).toLowerCase();
  if (!email) {
    errors.email = "Please enter your email address.";
  } else if (email.length > LIMITS.EMAIL_MAX || !EMAIL_PATTERN.test(email)) {
    errors.email = "Please enter a valid email address.";
  }

  // 4. Subject (optional)
  const subject = cleanSingleLine(payload.subject);
  if (subject.length > LIMITS.SUBJECT_MAX) {
    errors.subject = `Subject must be ${LIMITS.SUBJECT_MAX} characters or fewer.`;
  }

  // 5. Message (required)
  const message = cleanMultiLine(payload.message);
  if (!message) {
    errors.message = "Please enter a message.";
  } else if (message.length < LIMITS.MESSAGE_MIN) {
    errors.message = `Message must be at least ${LIMITS.MESSAGE_MIN} characters.`;
  } else if (message.length > LIMITS.MESSAGE_MAX) {
    errors.message = `Message must be ${LIMITS.MESSAGE_MAX} characters or fewer.`;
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
      subject: subject || "New contact form submission",
      message,
    },
  };
}
