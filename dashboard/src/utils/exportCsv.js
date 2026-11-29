/**
 * Safe CSV export utility for FormGate submissions.
 *
 * - Dynamically adds a column for every custom `extra_fields` key present.
 * - Neutralizes CSV spreadsheet formula injection (=, +, -, @, tab, CR).
 * - Prepends UTF-8 BOM so Excel and Apple Numbers open special characters cleanly.
 */

function formatHeaderLabel(key) {
  return String(key || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function escapeCsvCell(rawValue) {
  let str = rawValue === null || rawValue === undefined ? "" : String(rawValue);

  // Prevent spreadsheet formula injection when opened in Excel / Numbers / Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  // Wrap in double quotes and double any internal quotes if needed
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function slugifyFilename(label) {
  return (
    String(label || "submissions")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "submissions"
  );
}

/**
 * Builds and downloads a CSV file for the given list of submissions.
 */
export function exportSubmissionsToCsv({
  submissions = [],
  siteNameById = {},
  scopeLabel = "all-websites",
}) {
  if (!submissions.length) return 0;

  // Discover all unique custom field keys across the exported rows
  const extraKeySet = new Set();
  for (const sub of submissions) {
    if (sub.extra_fields && typeof sub.extra_fields === "object") {
      for (const key of Object.keys(sub.extra_fields)) {
        extraKeySet.add(key);
      }
    }
  }
  const extraKeys = Array.from(extraKeySet).sort();

  const headers = [
    "Date (ISO)",
    "Website",
    "Status",
    "Name",
    "Email",
    "Subject",
    "Message",
    ...extraKeys.map(formatHeaderLabel),
    "Email Delivered",
    "Origin",
    "Submission ID",
  ];

  const rows = submissions.map((sub) => [
    sub.created_at || "",
    siteNameById[sub.site_id] || "",
    sub.status || "",
    sub.sender_name || "",
    sub.sender_email || "",
    sub.subject || "",
    sub.message || "",
    ...extraKeys.map((key) => sub.extra_fields?.[key] ?? ""),
    sub.email_sent ? "Yes" : "No",
    sub.origin || "",
    sub.id || "",
  ]);

  const csvLines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];

  const csvContent = `\uFEFF${csvLines.join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `formgate-${slugifyFilename(scopeLabel)}-${dateStamp}.csv`;

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return submissions.length;
}
