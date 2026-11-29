import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabaseClient.js";
import { exportSubmissionsToCsv } from "../utils/exportCsv.js";
import { Icon } from "./BrandAndIcons.jsx";
import SubmissionsChart from "./SubmissionsChart.jsx";
import SubmissionDetail from "./SubmissionDetail.jsx";

const STATUS_TABS = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "read", label: "Read" },
  { id: "archived", label: "Archived" },
  { id: "spam", label: "Spam" },
];

function formatShortDate(isoString) {
  if (!isoString) return "";
  return new Date(isoString).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

/**
 * Refined Studio Submissions Inbox with live KPI strip, skeleton loading,
 * status/site filters, search, and master-detail reading pane.
 */
export default function SubmissionsInbox({ onUnreadCountChange, onNotify }) {
  const [sites, setSites] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const [statusFilter, setStatusFilter] = useState("all");
  const [siteFilter, setSiteFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");

  async function loadData(showToast = false) {
    setLoading(true);
    setError("");

    try {
      const [sitesRes, submissionsRes] = await Promise.all([
        supabase
          .from("sites")
          .select("id, public_key, name, is_active, monthly_limit")
          .order("created_at", { ascending: true }),
        supabase
          .from("submissions")
          .select(
            "id, site_id, sender_name, sender_email, subject, message, extra_fields, status, ip_hash, origin, email_sent, created_at"
          )
          .order("created_at", { ascending: false })
          .limit(200),
      ]);

      if (sitesRes.error) throw sitesRes.error;
      if (submissionsRes.error) throw submissionsRes.error;

      const loadedSites = sitesRes.data || [];
      const loadedSubmissions = submissionsRes.data || [];

      setSites(loadedSites);
      setSubmissions(loadedSubmissions);

      if (loadedSubmissions.length > 0) {
        setSelectedId((prev) =>
          loadedSubmissions.some((s) => s.id === prev)
            ? prev
            : loadedSubmissions[0].id
        );
      } else {
        setSelectedId(null);
      }

      if (showToast && onNotify) {
        onNotify("Inbox refreshed");
      }
    } catch (err) {
      console.error("[FormGate Dashboard] Failed to load data:", err);
      setError(err.message || "Could not load submissions.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const siteNameById = useMemo(() => {
    const map = {};
    for (const site of sites) {
      map[site.id] = site.name || site.public_key;
    }
    return map;
  }, [sites]);

  const counts = useMemo(() => {
    const currentMonthKey = new Date().toISOString().slice(0, 7);
    let unread = 0;
    let spam = 0;
    let thisMonth = 0;
    for (const sub of submissions) {
      if (sub.status === "new") unread += 1;
      if (sub.status === "spam") spam += 1;
      if ((sub.created_at || "").startsWith(currentMonthKey)) thisMonth += 1;
    }
    return {
      total: submissions.length,
      thisMonth,
      unread,
      spam,
      sites: sites.length,
    };
  }, [submissions, sites]);

  useEffect(() => {
    if (onUnreadCountChange) {
      onUnreadCountChange(counts.unread);
    }
  }, [counts.unread, onUnreadCountChange]);

  const chartSubmissions = useMemo(() => {
    if (siteFilter === "all") return submissions;
    return submissions.filter((sub) => sub.site_id === siteFilter);
  }, [submissions, siteFilter]);

  const activeSiteLabel =
    siteFilter === "all"
      ? "All Websites"
      : siteNameById[siteFilter] || "Selected Website";

  const filteredSubmissions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return submissions.filter((sub) => {
      if (statusFilter !== "all" && sub.status !== statusFilter) {
        return false;
      }
      if (siteFilter !== "all" && sub.site_id !== siteFilter) {
        return false;
      }
      if (query) {
        const extraValues = Object.entries(sub.extra_fields || {})
          .map(([k, v]) => `${k} ${v}`)
          .join(" ");
        const haystack = [
          sub.sender_name,
          sub.sender_email,
          sub.subject,
          sub.message,
          extraValues,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });
  }, [submissions, statusFilter, siteFilter, searchQuery]);

  const selectedSubmission = useMemo(
    () =>
      filteredSubmissions.find((s) => s.id === selectedId) ||
      filteredSubmissions[0] ||
      null,
    [filteredSubmissions, selectedId]
  );

  async function handleStatusChange(submissionId, nextStatus) {
    setUpdating(true);
    setError("");

    try {
      const { error: updateError } = await supabase
        .from("submissions")
        .update({ status: nextStatus })
        .eq("id", submissionId);

      if (updateError) throw updateError;

      setSubmissions((prev) =>
        prev.map((item) =>
          item.id === submissionId ? { ...item, status: nextStatus } : item
        )
      );

      if (onNotify) {
        const labels = {
          read: "Marked as read",
          new: "Marked as unread",
          archived: "Moved to archive",
          spam: "Marked as spam",
        };
        onNotify(labels[nextStatus] || "Status updated");
      }
    } catch (err) {
      console.error("[FormGate Dashboard] Status update failed:", err);
      setError(err.message || "Could not update submission status.");
    } finally {
      setUpdating(false);
    }
  }

  async function handleDelete(submissionId) {
    const confirmed = window.confirm(
      "Permanently delete this submission? This cannot be undone."
    );
    if (!confirmed) return;

    setUpdating(true);
    setError("");

    try {
      const { error: deleteError } = await supabase
        .from("submissions")
        .delete()
        .eq("id", submissionId);

      if (deleteError) throw deleteError;

      setSubmissions((prev) => prev.filter((item) => item.id !== submissionId));
      if (onNotify) onNotify("Submission deleted");
    } catch (err) {
      console.error("[FormGate Dashboard] Delete failed:", err);
      setError(err.message || "Could not delete submission.");
    } finally {
      setUpdating(false);
    }
  }

  function handleExportCsv() {
    if (filteredSubmissions.length === 0) return;
    const count = exportSubmissionsToCsv({
      submissions: filteredSubmissions,
      siteNameById,
      scopeLabel:
        statusFilter === "all"
          ? activeSiteLabel
          : `${activeSiteLabel}-${statusFilter}`,
    });
    if (onNotify) {
      onNotify(
        `Exported ${count} submission${count === 1 ? "" : "s"} to CSV`
      );
    }
  }

  return (
    <div className="inbox-wrapper">
      <header className="page-header">
        <div>
          <span className="eyebrow">Inbox</span>
          <h1>Submissions</h1>
          <p className="page-subtitle">
            Review verified messages delivered across all connected websites.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={handleExportCsv}
            disabled={loading || filteredSubmissions.length === 0}
            title="Export the currently filtered submissions as a CSV spreadsheet"
          >
            <Icon name="download" size={15} />
            <span>
              Export CSV
              {filteredSubmissions.length > 0
                ? ` (${filteredSubmissions.length})`
                : ""}
            </span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadData(true)}
            disabled={loading}
          >
            <Icon name="refresh" size={15} />
            <span>{loading ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </header>

      {/* Architectural KPI Strip */}
      <section className="stats-grid" aria-label="Summary metrics">
        <div className="stat-card">
          <span className="stat-label">Total Received</span>
          <strong className="stat-value tabular">{counts.total}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">This Month</span>
          <strong className="stat-value tabular">{counts.thisMonth}</strong>
        </div>
        <div className="stat-card stat-card-highlight">
          <span className="stat-label">Unread</span>
          <strong className="stat-value tabular">{counts.unread}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">Marked Spam</span>
          <strong className="stat-value tabular">{counts.spam}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">Websites</span>
          <strong className="stat-value tabular">{counts.sites}</strong>
        </div>
      </section>

      {error && <div className="alert-error">{error}</div>}

      {/* Last 30 Days: Inbox vs Spam Line Chart */}
      <SubmissionsChart
        submissions={chartSubmissions}
        siteLabel={activeSiteLabel}
        loading={loading}
      />

      {/* Filter & Search Bar */}
      <section className="toolbar">
        <div className="status-tabs" role="tablist">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.id}
              className={`tab-btn ${statusFilter === tab.id ? "active" : ""}`}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="toolbar-controls">
          <select
            aria-label="Filter by website"
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="select-input"
          >
            <option value="all">All websites</option>
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name} ({site.public_key})
              </option>
            ))}
          </select>

          <div className="search-field">
            <Icon name="search" size={15} className="search-icon" />
            <input
              type="search"
              aria-label="Search submissions"
              placeholder="Search messages..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
          </div>
        </div>
      </section>

      {/* Split Master-Detail Inbox */}
      <section className="inbox-layout">
        <div className="submission-list">
          {loading ? (
            <div className="skeleton-list" aria-label="Loading submissions">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="skeleton-row">
                  <div className="skeleton-line w-40" />
                  <div className="skeleton-line w-75" />
                  <div className="skeleton-line w-90" />
                </div>
              ))}
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="list-empty">
              <p>No submissions match your filters.</p>
              <p className="muted">
                Try switching status tabs or clearing your search query.
              </p>
            </div>
          ) : (
            filteredSubmissions.map((sub) => {
              const isSelected = selectedSubmission?.id === sub.id;
              const extraEntries = Object.entries(sub.extra_fields || {});
              const previewText =
                sub.message ||
                extraEntries
                  .slice(0, 2)
                  .map(([k, v]) => `${k.replace(/[_-]+/g, " ")}: ${v}`)
                  .join(" · ");
              return (
                <button
                  key={sub.id}
                  type="button"
                  className={`submission-row ${isSelected ? "selected" : ""} ${
                    sub.status === "new" ? "is-unread" : ""
                  }`}
                  onClick={() => setSelectedId(sub.id)}
                >
                  <div className="row-top">
                    <span className="row-sender">
                      {sub.status === "new" && <span className="unread-dot" />}
                      {sub.sender_name}
                    </span>
                    <span className="row-date tabular">
                      {formatShortDate(sub.created_at)}
                    </span>
                  </div>
                  <div className="row-subject">
                    {sub.subject || "No subject"}
                  </div>
                  {previewText && (
                    <div className="row-preview">{previewText}</div>
                  )}
                  <div className="row-tags">
                    <span className={`pill pill-${sub.status}`}>
                      {sub.status}
                    </span>
                    <span className="pill pill-site">
                      {siteNameById[sub.site_id] || "Website"}
                    </span>
                    {extraEntries.length > 0 && (
                      <span className="pill pill-extra">
                        +{extraEntries.length} custom
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <SubmissionDetail
          submission={selectedSubmission}
          siteName={
            selectedSubmission
              ? siteNameById[selectedSubmission.site_id] || "Website"
              : ""
          }
          updating={updating}
          onStatusChange={handleStatusChange}
          onDelete={handleDelete}
        />
      </section>
    </div>
  );
}
