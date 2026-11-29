import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabaseClient.js";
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
 * Main Submissions Inbox view:
 * - Loads your websites & contact submissions from Supabase (protected by RLS).
 * - Provides search, site filter, status filter, status updates, and deletion.
 */
export default function SubmissionsInbox() {
  const [sites, setSites] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const [statusFilter, setStatusFilter] = useState("all");
  const [siteFilter, setSiteFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");

  async function loadData() {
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
            "id, site_id, sender_name, sender_email, subject, message, status, ip_hash, origin, email_sent, created_at"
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

      // Select the newest submission by default if nothing is selected yet
      if (loadedSubmissions.length > 0) {
        setSelectedId((prev) =>
          loadedSubmissions.some((s) => s.id === prev)
            ? prev
            : loadedSubmissions[0].id
        );
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      console.error("[FormGate Dashboard] Failed to load data:", err);
      setError(
        err.message ||
          "Could not load submissions. Make sure you ran supabase/stage2a_admin_rls.sql in Supabase."
      );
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
        const haystack = [
          sub.sender_name,
          sub.sender_email,
          sub.subject,
          sub.message,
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
    } catch (err) {
      console.error("[FormGate Dashboard] Delete failed:", err);
      setError(err.message || "Could not delete submission.");
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="inbox-wrapper">
      {/* Top summary stat cards */}
      <section className="stats-grid" aria-label="Summary metrics">
        <div className="stat-card">
          <span className="stat-label">Total Submissions</span>
          <strong className="stat-value">{counts.total}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">This Month</span>
          <strong className="stat-value">{counts.thisMonth}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">Unread (New)</span>
          <strong className="stat-value stat-accent">{counts.unread}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">Marked Spam</span>
          <strong className="stat-value">{counts.spam}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">Connected Websites</span>
          <strong className="stat-value">{counts.sites}</strong>
        </div>
      </section>

      {error && <div className="alert-error">{error}</div>}

      {/* Filter & search toolbar */}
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

          <input
            type="search"
            aria-label="Search submissions"
            placeholder="Search name, email, message..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="search-input"
          />

          <button
            type="button"
            className="btn-secondary"
            onClick={loadData}
            disabled={loading}
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </section>

      {/* Split master-detail inbox */}
      <section className="inbox-layout">
        <div className="submission-list">
          {loading ? (
            <div className="list-empty">Loading submissions...</div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="list-empty">
              <p>No submissions match your current filters.</p>
              {submissions.length === 0 && (
                <p className="muted">
                  If you expected to see existing messages, make sure you ran{" "}
                  <code>supabase/stage2a_admin_rls.sql</code> in Supabase.
                </p>
              )}
            </div>
          ) : (
            filteredSubmissions.map((sub) => {
              const isSelected = selectedSubmission?.id === sub.id;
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
                    <span className="row-sender">{sub.sender_name}</span>
                    <span className="row-date">
                      {formatShortDate(sub.created_at)}
                    </span>
                  </div>
                  <div className="row-subject">
                    {sub.subject || "No subject"}
                  </div>
                  <div className="row-preview">{sub.message}</div>
                  <div className="row-tags">
                    <span className={`pill pill-${sub.status}`}>
                      {sub.status}
                    </span>
                    <span className="pill pill-site">
                      {siteNameById[sub.site_id] || "Website"}
                    </span>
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
